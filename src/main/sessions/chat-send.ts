/**
 * 聊天发送编排
 *
 * 把 agent:send / agent:abort 的业务流程从 IPC 处理器中抽离：
 * - 会话 / 员工校验与运行时准备；
 * - 用户消息计数与标题落库、后台标题总结；
 * - 发言者前缀拼装与 AgentService.run 调用；
 * - 运行结果（完成 / 中断 / 失败）的事件推送；
 * - 同一会话的发送占位与准备阶段取消协调。
 */

import type { Emit, SendAgentResult } from "../../shared/contracts/ipc";
import type {
  AgentEvent,
  DigitalEmployee,
  DisplayReference,
  GroupHandoffMeta,
  GroupHandoffParty,
  GroupMemberSnapshot,
  GroupMemberSummary,
  InputImage,
  MessageMeta,
} from "../../shared/types";
import { appendEvent } from "../../shared/agent-events";
import { errorMessage } from "../../shared/error";
import { lastAssistantText } from "../agents/agent-service/utils";
import {
  condenseSessionTitle,
  SESSION_TITLE_MAX_CHARS,
} from "../../shared/session-title";
import type { AgentService, RunOutcome } from "../agents/agent-service";
import { BASE_CHAT_NAME, GROUP_ASSISTANT_NAME } from "../agents/chat-identity";
import type { DbContext } from "../db/context";
import { getDigitalEmployee } from "../db/repositories/employees";
import {
  deleteMessagesAfter,
  getSession,
  recountSessionMessages,
  setSessionConfigDir,
  touchSession,
} from "../db/repositories/sessions";
import { getSetting } from "../db/repositories/settings";
import {
  getGroup,
  isGroupMember,
  listGroupMembers,
} from "../db/repositories/groups";
import {
  buildCoordinatorReviewPrompt,
  buildOrgCompletePrompt,
  buildSubordinateReportPrompt,
  MAX_GROUP_DISPATCHES,
  ORG_MAX_DISPATCHES,
  parseMentionTargets,
} from "../groups/protocol";
import { listOrgEmployees } from "../db/repositories/org";
import { HEADLESS_PERMISSION_MODE } from "../../shared/permission";
import { t } from "../i18n";
import {
  flushEvents as defaultFlushEvents,
  push as defaultPush,
} from "../ipc/push";
import { prepareSessionChatRun as defaultPrepareSessionChatRun } from "./runtime";
import {
  clearSessionPreparing,
  markSessionPreparing,
} from "./active-sends";
import { generateSessionTitle as defaultGenerateSessionTitle } from "./title";

/** 单条消息的图片上限：与渲染层输入区保持一致 */
const MAX_IMAGES = 8;
/** base64 总量上限，约 20MB 原始字节 */
const MAX_IMAGE_TOTAL_BASE64 = 28 * 1024 * 1024;

/** 群聊成员展示快照：写入分派结论 / 员工回复时固化展示所需的最小信息 */
function memberSnapshotOf(employee: DigitalEmployee): GroupMemberSnapshot {
  return {
    employeeId: employee.id,
    name: employee.name,
    role: employee.role,
  };
}

/** 智能组织流转双方快照：employee 为 null 表示通用助手（协调者） */
function handoffPartyOf(employee: DigitalEmployee | null): GroupHandoffParty {
  return employee
    ? { employeeId: employee.id, name: employee.name, role: employee.role }
    : {
        employeeId: null,
        name: GROUP_ASSISTANT_NAME,
        role: t("groups.members.fixedRole"),
      };
}

/** 可注入的宿主依赖（测试用假实现替换，生产默认走真实模块） */
interface ChatSenderDeps {
  prepareRun?: typeof defaultPrepareSessionChatRun;
  push?: Emit;
  flushEvents?: () => void;
  generateTitle?: typeof defaultGenerateSessionTitle;
}

/** agent:send 入参 */
interface ChatSendInput {
  sessionId: string;
  prompt: string;
  /** 聊天里展示的正文；缺省为 prompt */
  display?: string;
  images?: InputImage[];
  /** 引用标签的展示信息：只落库，不送给 Agent */
  references?: DisplayReference[];
  /**
   * 群聊本轮 @ 目标（按出现顺序）：不传或空数组 = 自动路由；
   * 元素 null = 通用助手，员工 id = @ 指定成员；多位成员按顺序串行安排。
   * 普通会话忽略该字段，固定由默认回答者处理。
   */
  employeeIds?: Array<string | null>;
  /** 重试已有轮次：原用户消息已落库，本轮不再重复记录与计数 */
  skipUserRecord?: boolean;
  /** 渲染层乐观用户消息 id；落库时沿用，保证前后端 id 一致 */
  userMessageId?: string;
}

interface ChatSender {
  /** 校验入参、占用会话发送位并执行本轮发送 */
  send(input: ChatSendInput): Promise<SendAgentResult>;
  /** 中断会话；准备阶段尚未启动时登记取消标记 */
  abort(sessionId: string): boolean;
  /** 该会话是否正在准备发送（测试 / 调试辅助） */
  isPreparing(sessionId: string): boolean;
}

/**
 * IPC 边界校验：渲染层不可信，超限或缺字段直接拒绝，
 * 避免一次消息把内存 / DB / CLI stdin 同时撑爆。
 */
export function validateImages(images?: InputImage[]): string | null {
  if (!images || images.length === 0) return null;
  if (images.length > MAX_IMAGES) {
    return t("agents.error.tooManyImages", { max: MAX_IMAGES });
  }
  let total = 0;
  for (const image of images) {
    if (
      !image ||
      typeof image.mediaType !== "string" ||
      !image.mediaType.startsWith("image/") ||
      typeof image.data !== "string" ||
      !image.data
    ) {
      return t("agents.error.invalidImage");
    }
    total += image.data.length;
  }
  if (total > MAX_IMAGE_TOTAL_BASE64) {
    return t("agents.error.imagesTooLarge");
  }
  return null;
}

/**
 * 创建某个 AgentService 对应的聊天发送控制器。
 *
 * pendingSends / canceling 保持在控制器闭包内，语义与原模块级集合一致：
 * 同一会话的发送占位阻止并发准备，准备阶段点停止则登记取消并在准备结束后刹车。
 */
export function createChatSender({
  ctx,
  service,
  deps = {},
}: {
  ctx: DbContext;
  service: AgentService;
  deps?: ChatSenderDeps;
}): ChatSender {
  const prepareRun = deps.prepareRun ?? defaultPrepareSessionChatRun;
  const push = deps.push ?? defaultPush;
  const flushEvents = deps.flushEvents ?? defaultFlushEvents;
  const generateTitle = deps.generateTitle ?? defaultGenerateSessionTitle;
  /**
   * 同一会话的发送占位。
   *
   * agent:send 在 service.run 之前还有 prepareSessionChatRun / touchSession 等
   * 副作用，而 service.run 的运行锁要到 provider.start 之后才生效。没有这层
   * 占位时，双击发送 / 刷新后重发会让两次准备并发改写同一份运行时目录。
   */
  const pendingSends = new Set<string>();
  /** 发送尚在准备阶段时用户点了停止：准备完成后不再启动本轮 */
  const canceling = new Set<string>();

  const sendAgent = async (input: ChatSendInput): Promise<SendAgentResult> => {
    const {
      sessionId,
      prompt,
      display,
      images,
      references,
      employeeIds,
      skipUserRecord,
      userMessageId,
    } = input;
    const session = getSession(ctx, sessionId);
    if (!session)
      return {
        ok: false,
        error: t("agents.error.sessionNotFound", { sessionId }),
      };
    const recordUser = !skipUserRecord;

    /*
     * 重试已有轮次：渲染层已把内存消息截断到原用户消息，数据库里该用户消息
     * 之后的旧失败回复（及更早重试产生的后续内容）也必须一并清掉，否则刷新
     * 或重新进入会话后旧回复会重新冒出来。
     */
    if (skipUserRecord && userMessageId) {
      ctx.transaction(() => {
        deleteMessagesAfter(ctx, sessionId, userMessageId);
      });
      recountSessionMessages(ctx, sessionId);
    }

    const cwd = service.resolveCwd(session.cwd, getSetting(ctx, "defaultCwd"));

    const isGroup = session.source === "group" && Boolean(session.groupId);
    /** 智能组织会话（公司全员群）：启用层级委派与逐级汇报 */
    let isOrgGroup = false;
    /** 组织成员档案（按 id）：用于汇报线校验（直接下属）与上级回传 */
    const orgById = new Map<string, DigitalEmployee>();
    /** 本轮回答者：普通会话恒为 null（默认回答者），只有群聊会指派给成员 */
    let employee: DigitalEmployee | null = null;
    /** 群聊：本轮指派结论，随用户消息一起落库 */
    let groupAssignment: MessageMeta["groupAssignment"] | undefined;
    /** 群聊全部成员（含停用，用于拼提示词与过滤分派目标） */
    let groupMembers: GroupMemberSummary[] = [];
    /**
     * 群聊初始目标（按顺序）：来自用户显式 @ 的成员（null = 通用助手），
     * 未 @ 任何人时为 [null]，由通用助手先承接自动协调。
     * 后续每一轮的下一棒由发言者回复里的 @ 统一决定。
     */
    let initialGroupTargets: Array<DigitalEmployee | null> = [];
    /** 仅写入用户消息 meta，记录本轮最初的路由来源 */
    let routeMode: "direct" | "coordinate" = "coordinate";
    /** 自动路由：待推送 routing end 的用户消息 id（确定发言者后再推） */
    let routingEndUserMessageId: string | null = null;
    /** 推一次 routing end（已推过或不是自动路由时为 no-op） */
    const pushRoutingEnd = (): void => {
      if (!routingEndUserMessageId) return;
      push("group:routing", {
        sessionId,
        userMessageId: routingEndUserMessageId,
        phase: "end",
        ...(groupAssignment ? { assignment: groupAssignment } : {}),
      });
      routingEndUserMessageId = null;
    };

    if (isGroup) {
      // 团队必须绑定工作区；历史遗留的未绑定群先到群设置里选择工作区
      if (!session.projectId) {
        return { ok: false, error: t("groups.error.projectRequired") };
      }
      const groupId = session.groupId as string;
      const group = getGroup(ctx, groupId);
      if (!group) {
        return { ok: false, error: t("agents.error.groupNotFound") };
      }

      groupMembers = listGroupMembers(ctx, groupId);
      if (group.orgId) {
        isOrgGroup = true;
        for (const member of listOrgEmployees(ctx)) {
          orgById.set(member.id, member);
        }
      }

      if (!employeeIds || employeeIds.length === 0) {
        /*
         * 未 @ 人：由通用助手（协调者）先承接，第一时间把用户需求与成员
         * 匹配并在回复中用 @成员 分派；只有没有合适成员时才由它直接回答。
         */
        const userMsgId = input.userMessageId ?? "";
        routingEndUserMessageId = userMsgId || null;
        if (userMsgId) {
          push("group:routing", { sessionId, userMessageId: userMsgId, phase: "start" });
        }
        routeMode = "coordinate";
        initialGroupTargets = [null];
        groupAssignment = {
          targetEmployeeId: null,
          routedBy: "fallback",
          mode: "coordinate",
        };
      } else {
        /*
         * 显式 @：逐个校验目标（发送前全量校验，避免跑到一半才发现无效成员）。
         * 全部被 @ 的人按顺序直接作答，不再把后面的成员交给协调者“看着安排”。
         */
        const resolved: Array<{
          id: string | null;
          employee: DigitalEmployee | null;
        }> = [];
        for (const id of employeeIds) {
          if (id === null) {
            resolved.push({ id: null, employee: null });
            continue;
          }
          if (!isGroupMember(ctx, groupId, id)) {
            return { ok: false, error: t("agents.error.employeeNotInGroup") };
          }
          const found = getDigitalEmployee(ctx, id);
          if (!found) {
            return { ok: false, error: t("agents.error.employeeNotFound") };
          }
          if (!found.enabled) {
            return {
              ok: false,
              error: t("agents.error.employeeDisabled", { name: found.name }),
            };
          }
          resolved.push({ id, employee: found });
        }
        const first = resolved[0];
        routeMode = resolved.some((item) => item.id === null)
          ? "coordinate"
          : "direct";
        employee = first.employee;
        initialGroupTargets = resolved.map((item) => item.employee);
        // 身份快照随指派结论一起固化：渲染层不再强依赖员工目录即可显示 @成员
        groupAssignment = {
          targetEmployeeId: first.id,
          ...(first.employee
            ? { targetSnapshot: memberSnapshotOf(first.employee) }
            : {}),
          ...(resolved.length > 1
            ? { targetEmployeeIds: resolved.map((item) => item.id) }
            : {}),
          routedBy: "mention",
          mode: routeMode,
        };
      }
      // 未 @ 消息的「正在分析…」状态保留到通用助手首轮结束，期间由真实流式回复接管
    } else {
      /*
       * 普通会话固定由默认回答者（通用助手）处理，
       * 不再接受渲染层传入的员工，旧会话记录的 employee_id 也忽略。
       */
      employee = null;
    }

    /*
     * 准备阶段就登记本轮涉及的回答者，避免准备期间员工被删除
     * （此时还未进入 service.run，isEmployeeInUse 看不到）。
     */
    markSessionPreparing(sessionId, [
      employee?.id,
      ...initialGroupTargets
        .filter((item): item is DigitalEmployee => item !== null)
        .map((item) => item.id),
    ]);

    /*
     * 一个会话一份 projects：base-home / 员工 home 只切配置目录。
     * 必须先落库 active home 再启动，历史回放与 --resume 都按 config_dir
     * 定位 projects 下的 CLI 会话文件。
     */
    let run: Awaited<ReturnType<typeof prepareRun>>;
    try {
      run = await prepareRun(session, employee);
    } catch (err) {
      pushRoutingEnd();
      return {
        ok: false,
        error: t("agents.error.prepareRunFailed", { error: errorMessage(err) }),
      };
    }
    if (run.configDir) setSessionConfigDir(ctx, sessionId, run.configDir);
    if (run.warnings.length > 0) {
      console.warn(
        `[agent:send] 会话运行时警告：\n${run.warnings.join("\n")}`,
      );
    }

    /*
     * 用户在准备运行时点过停止：此时还没有 RunSession，service.abort 找不到
     * 句柄，只能由 canceling 标记在这里刹车。尚未 touchSession、也未落用户
     * 消息，因此取消是干净的无副作用退出。
     */
    if (canceling.has(sessionId)) {
      canceling.delete(sessionId);
      pushRoutingEnd();
      flushEvents();
      push("agent:aborted", { sessionId });
      return { ok: true, exitCode: -1, duration: 0, canceled: true };
    }

    /*
     * 记录用户消息：刷新索引（首条消息写标题），正文不入库。
     * 标题取聊天里展示的正文，而不是含引用说明的完整 prompt，
     * 否则首条消息带引用时标题会变成「请读取另一个会话的原始记录…」。
     */
    const firstUserText = (display ?? prompt).trim();
    const titleSource =
      firstUserText ||
      references?.[0]?.name ||
      t("agents.title.imageFallback");
    const isFirstMessage = (session.messageCount ?? 0) === 0;
    /*
     * 首条消息先写一个本地压缩的临时标题，避免侧栏直接显示整段原始问题；
     * 真正的短标题由模型在后台总结（见下方 generateSessionTitle），
     * 期间用户已经能看到一个可读的标题，模型失败也还有兜底。
     * 群聊标题就是群名，不参与自动总结。
     */
    const fallbackTitle =
      isFirstMessage && !isGroup
        ? condenseSessionTitle(titleSource) ||
          titleSource.slice(0, SESSION_TITLE_MAX_CHARS)
        : undefined;
    if (recordUser) {
      // 计数由消息落库后的 recountSessionMessages 统一维护，这里只刷新索引
      touchSession(ctx, sessionId, {
        ...(fallbackTitle ? { title: fallbackTitle } : {}),
      });
    }

    /*
     * 后台总结标题：不 await，标题生成不能拖慢本轮对话。
     * 结果通过 session:title 推送让会话列表就地更新；
     * 用户手动改名后由 generateSessionTitle 内部的现状校验放弃覆盖。
     */
    if (!isGroup && recordUser && isFirstMessage && fallbackTitle && firstUserText) {
      void generateTitle({
        sessionId,
        question: firstUserText,
        cwd,
        fallbackTitle,
      }).then((title) => {
        if (title) push("session:title", { sessionId, title });
      });
    }

    /*
     * 发言者前缀只用于团队群聊：同一会话的 projects 由群成员与通用助手共用，
     * 历史里留着其他成员的回复，每轮用户消息前标注 @回答者，模型才能区分
     * 哪句话由谁说出。普通会话只有默认回答者，原样送入 prompt 即可。
     * 落库与界面展示始终使用原始 prompt。
     */
    /** 给某位回答者拼本轮上下文提示：用户消息前标注 @回答者 */
    const speakerPromptFor = (speaker: DigitalEmployee | null): string => {
      if (!isGroup) return prompt;
      const speakerName = speaker?.name ?? GROUP_ASSISTANT_NAME;
      // 用户在正文手写岗位名 @通用助手 时也视作已标注回答者，避免重复加前缀
      const prefixed =
        prompt.startsWith(`@${speakerName}`) ||
        (!speaker && prompt.startsWith(`@${BASE_CHAT_NAME}`));
      // 纯图片提问没有正文：只留发言者标记，避免尾部多余空格进入上下文
      return prefixed
        ? prompt
        : prompt.trim()
          ? `@${speakerName} ${prompt}`
          : `@${speakerName}`;
    };
    const contextPrompt = speakerPromptFor(employee);

    /*
     * 团队群聊的多轮协作循环（统一 @ 触发状态机）：
     * - 任何发言者的回复里出现 @启用成员 / @协调者 → 被 @ 的人直接接话；
     * - 成员回复里没有任何 @ → 请协调者（通用助手）接手分析下一步或总结；
     * - 协调者回复里没有任何 @ → 作为最终答复结束本轮。
     * 普通会话只跑一轮，与原有行为一致。
     */
    interface GroupTurnEntry {
      actor: DigitalEmployee | null;
      prompt: string;
      /** 本轮由谁触发：user=用户 @；coordinator=协调者分派；employee=直接上级委派 */
      origin: "user" | "coordinator" | "employee";
      delegatorId?: string | null;
      handoff?: GroupHandoffMeta | null;
    }
    let isFirstTurn = true;
    let actor: DigitalEmployee | null = null;
    let turnPrompt = "";
    let currentOrigin: GroupTurnEntry["origin"] = "user";
    let currentDelegatorId: string | null = null;
    let currentHandoff: GroupHandoffMeta | null = null;
    /** 已排队但尚未执行的后续发言者（用户多 @ 的剩余目标 / 回复里 @ 出的接力目标） */
    let groupQueue: GroupTurnEntry[] = [];
    /** 员工本轮任务的来源：下属汇报回来时用来还原该员工自己的汇报线 */
    const turnContextByEmployee = new Map<
      string,
      { origin: GroupTurnEntry["origin"]; delegatorId: string | null }
    >();
    const rememberContext = (
      employeeId: string,
      origin: GroupTurnEntry["origin"],
      delegatorId: string | null,
    ): void => {
      if (!turnContextByEmployee.has(employeeId)) {
        turnContextByEmployee.set(employeeId, { origin, delegatorId });
      }
    };
    const applyEntry = (entry: GroupTurnEntry): void => {
      actor = entry.actor;
      turnPrompt = entry.prompt;
      currentOrigin = entry.origin;
      currentDelegatorId = entry.delegatorId ?? null;
      currentHandoff = entry.handoff ?? null;
      if (entry.actor) {
        rememberContext(entry.actor.id, entry.origin, entry.delegatorId ?? null);
      }
    };
    const initialEntries: GroupTurnEntry[] =
      isGroup && initialGroupTargets.length > 0
        ? initialGroupTargets.map((target) => ({
            actor: target,
            prompt: speakerPromptFor(target),
            origin: "user" as const,
          }))
        : [
            {
              actor: isGroup ? null : employee,
              prompt: isGroup ? speakerPromptFor(null) : contextPrompt,
              origin: "user" as const,
            },
          ];
    if (initialEntries.length > 0) {
      applyEntry(initialEntries[0]);
      groupQueue = initialEntries.slice(1);
    }
    /** 同一领导委派给多名下属时的待回报计数：全部回报后再唤醒领导汇总 */
    const pendingReports = new Map<string, number>();
    let turnPrepared = run;
    /** 已发生的连续 @ 接球 / 派活次数（用于防止成员之间无限 ping-pong） */
    let hopCount = 0;
    let totalDuration = 0;
    let finalOutcome: RunOutcome | null = null;

    while (true) {
      if (!isFirstTurn) {
        // 换人运行：重新读取会话（含上一轮落库的 CLI 会话引用）并准备对应 home
        const freshSession = getSession(ctx, sessionId) ?? session;
        markSessionPreparing(sessionId, [actor?.id]);
        try {
          const prepared = await prepareRun(freshSession, actor);
          if (prepared.configDir) setSessionConfigDir(ctx, sessionId, prepared.configDir);
          if (prepared.warnings.length > 0) {
            console.warn(
              `[agent:send] 会话运行时警告：\n${prepared.warnings.join("\n")}`,
            );
          }
          turnPrepared = prepared;
        } catch (err) {
          return {
            ok: false,
            error: t("agents.error.prepareRunFailed", { error: errorMessage(err) }),
          };
        }
        // 轮次之间点过停止：不再启动下一位
        if (canceling.has(sessionId)) {
          canceling.delete(sessionId);
          flushEvents();
          push("agent:aborted", { sessionId });
          return { ok: true, exitCode: -1, duration: 0, canceled: true };
        }
      }

      if (isGroup) {
        // 先冲掉上一轮的尾事件，再通知渲染层「换人发言」，界面据此切出新消息
        flushEvents();
        push("group:turn", {
          sessionId,
          employeeId: actor?.id ?? null,
          snapshot: actor ? memberSnapshotOf(actor) : null,
          ...(isOrgGroup && currentHandoff ? { handoff: currentHandoff } : {}),
        });
      }

      let collected: AgentEvent[] = [];
      let outcome: RunOutcome;
      try {
        outcome = await service.run({
        sessionId,
        prompt,
        ...(isFirstTurn
          ? { displayPrompt: display, displayReferences: references, images }
          : {}),
        contextPrompt: turnPrompt,
        cwd,
        // 聊天是唯一有用户在场的入口：允许把工具授权询问弹给用户
        interactivePermissions: true,
        // 落库时记到本轮消息上：历史回复按当时的回答者显示头像
        employeeId: actor?.id ?? null,
        // 团队群聊：回答者都是数字员工，固定最高权限，不跟随会话/全局的降级配置
        ...(isGroup ? { permissionMode: HEADLESS_PERMISSION_MODE } : {}),
        // 群聊指派结论：随用户消息写入 meta_json（不参与普通会话）
        ...(isFirstTurn && groupAssignment
          ? { userMessageMeta: { groupAssignment } }
          : {}),
        // 群聊员工回复：把发言者快照 / 层级流转标签随 assistant 消息落库，历史展示不依赖目录
        ...(actor || (isOrgGroup && currentHandoff)
          ? {
              assistantMessageMeta: {
                ...(actor ? { groupActor: memberSnapshotOf(actor) } : {}),
                ...(isOrgGroup && currentHandoff
                  ? { groupHandoff: currentHandoff }
                  : {}),
              },
            }
          : {}),
        // 重试已有轮次 / 协作后续轮次：原用户消息已落库，不要重复写一条
        recordUserMessage: isFirstTurn ? recordUser : false,
        // 沿用渲染层的乐观消息 id（重试轮次不落用户消息，无需传入）
        ...(isFirstTurn && userMessageId ? { userMessageId } : {}),
        ...(turnPrepared.env ? { env: turnPrepared.env } : {}),
        ...(turnPrepared.envRemove ? { envRemove: turnPrepared.envRemove } : {}),
        extraArgs: turnPrepared.extraArgs,
        ...(turnPrepared.systemPrompt
          ? { opts: { systemPrompt: turnPrepared.systemPrompt } }
          : {}),
        // 覆盖历史导入 await 期间到达的停止请求
        shouldCancel: () => canceling.has(sessionId),
        onEvent: (event) => {
          collected = appendEvent(collected, event);
        },
      });
      } catch (err) {
        // service.run 意外失败也要返回失败结果，不让异常逃逸到 IPC
        recountSessionMessages(ctx, sessionId);
        pushRoutingEnd();
        flushEvents();
        return { ok: false, error: errorMessage(err) };
      }
      // 每轮结束按实际落库消息数重算计数：多轮 / 中断 / 失败都不会漂移
      recountSessionMessages(ctx, sessionId);

      if (outcome.canceled) {
        pushRoutingEnd();
        flushEvents();
        push("agent:aborted", { sessionId });
        return { ok: true, exitCode: -1, duration: 0, canceled: true };
      }
      if (!outcome.ok) {
        pushRoutingEnd();
        /*
         * 失败轮次若已经产出 assistant 消息（如 result 行 fatal 错误），
         * 错误事件已随事件流推送并落库：这里按普通结束收尾即可，
         * 返回 ok:false 会让渲染层再补一条重复的错误气泡。
         */
        if (outcome.assistantMessageId) {
          flushEvents();
          push("agent:done", {
            sessionId,
            exitCode: outcome.exitCode,
            duration: outcome.duration,
          });
          return { ok: true, exitCode: outcome.exitCode, duration: outcome.duration };
        }
        flushEvents();
        return { ok: false, error: outcome.error ?? t("agents.error.runFailed") };
      }

      // 首轮已跑起来：收掉「正在分析…」占位，并附带用户消息上的指派结论
      if (isFirstTurn) pushRoutingEnd();

      totalDuration += outcome.duration;
      finalOutcome = outcome;
      if (outcome.aborted) break;

      const turnText = (outcome.assistantText ?? "").trim() || lastAssistantText(collected);

      if (!isGroup) break;

      const finishedActor = actor;
      const finishedOrigin = currentOrigin;
      const finishedDelegatorId = currentDelegatorId;
      isFirstTurn = false;

      const maxDispatches = isOrgGroup ? ORG_MAX_DISPATCHES : MAX_GROUP_DISPATCHES;
      /*
       * 统一 @ 触发：解析当前发言者回复里明确的 @ 目标，按出现顺序接力。
       * 已被用户排进队列的目标不重复入队；总接力次数受步数上限约束。
       *
       * 智能组织：数字员工只能 @ 直接下属（委派）或通用助手；平级 / 上级 /
       * 越级下属不进候选集，不会被解析为接力目标。用户与协调者可 @ 任意成员。
       */
      const mentionCandidates =
        isOrgGroup && finishedActor
          ? groupMembers.filter((member) => {
              const orgEmp = orgById.get(member.id);
              return Boolean(
                orgEmp &&
                  orgEmp.managerId === finishedActor.id &&
                  member.id !== finishedActor.id,
              );
            })
          : groupMembers;
      const mentions = parseMentionTargets(turnText, mentionCandidates, {
        excludeEmployeeId: finishedActor ? finishedActor.id : null,
      });
      const queuedIds = new Set<string | null>(
        groupQueue.map((entry) => entry.actor?.id ?? null),
      );
      const nextEntries: GroupTurnEntry[] = [];
      const fromParty = handoffPartyOf(finishedActor);
      for (const target of mentions) {
        if (queuedIds.has(target.employeeId)) continue;
        if (target.employeeId === null) {
          queuedIds.add(null);
          nextEntries.push({
            actor: null,
            prompt: turnText.trim() || `@${GROUP_ASSISTANT_NAME} 请接手。`,
            origin: finishedActor ? "employee" : "coordinator",
            delegatorId: finishedActor?.id ?? null,
          });
        } else {
          const next = getDigitalEmployee(ctx, target.employeeId);
          if (!next || !next.enabled) continue;
          queuedIds.add(next.id);
          nextEntries.push({
            actor: next,
            prompt: turnText.trim() || `@${next.name} 请回应。`,
            origin: finishedActor ? "employee" : "coordinator",
            delegatorId: finishedActor?.id ?? null,
            ...(isOrgGroup
              ? {
                  handoff: {
                    kind: "assign" as const,
                    from: fromParty,
                    to: handoffPartyOf(next),
                  },
                }
              : {}),
          });
        }
      }
      if (nextEntries.length > 0) {
        if (hopCount + nextEntries.length <= maxDispatches) {
          hopCount += nextEntries.length;
          if (isOrgGroup && finishedActor) {
            const childCount = nextEntries.filter((entry) => entry.actor).length;
            if (childCount > 0) {
              pendingReports.set(
                finishedActor.id,
                (pendingReports.get(finishedActor.id) ?? 0) + childCount,
              );
            }
          }
          groupQueue.unshift(...nextEntries);
        }
        // 超出上限的 @ 不再接力，交给下面的收尾逻辑（成员 → 协调者总结；协调者 → 结束）
      }

      if (groupQueue.length > 0) {
        const nextTurn = groupQueue.shift() as GroupTurnEntry;
        applyEntry(nextTurn);
        continue;
      }

      if (finishedActor) {
        if (isOrgGroup) {
          /*
           * 智能组织：下属完成后沿委派关系向直接上级汇报；
           * 由用户 / 协调者直接指派或顶层领导完成时，回协调者收尾。
           */
          if (finishedOrigin === "employee" && finishedDelegatorId) {
            const remaining = (pendingReports.get(finishedDelegatorId) ?? 1) - 1;
            if (remaining > 0) {
              pendingReports.set(finishedDelegatorId, remaining);
              if (groupQueue.length > 0) {
                applyEntry(groupQueue.shift() as GroupTurnEntry);
                continue;
              }
            } else {
              pendingReports.delete(finishedDelegatorId);
            }
            const manager = getDigitalEmployee(ctx, finishedDelegatorId);
            if (manager && manager.enabled) {
              const managerCtx = turnContextByEmployee.get(manager.id);
              actor = manager;
              turnPrompt = buildSubordinateReportPrompt({
                subordinateName: finishedActor.name,
                managerName: manager.name,
                emptyOutput: !turnText,
              });
              currentOrigin = managerCtx?.origin ?? "coordinator";
              currentDelegatorId = managerCtx?.delegatorId ?? null;
              currentHandoff = {
                kind: "report",
                from: handoffPartyOf(finishedActor),
                to: handoffPartyOf(manager),
              };
              continue;
            }
          }
          const hasReports = [...orgById.values()].some(
            (candidate) =>
              candidate.id !== finishedActor.id &&
              candidate.managerId === finishedActor.id,
          );
          actor = null;
          turnPrompt = hasReports
            ? buildOrgCompletePrompt({
                memberName: finishedActor.name,
                emptyOutput: !turnText,
              })
            : buildCoordinatorReviewPrompt({
                memberName: finishedActor.name,
                emptyOutput: !turnText,
                hop: hopCount,
                maxDispatches,
              });
          currentOrigin = "coordinator";
          currentDelegatorId = null;
          currentHandoff = hasReports
            ? {
                kind: "complete",
                from: handoffPartyOf(finishedActor),
                to: handoffPartyOf(null),
              }
            : null;
          continue;
        }
        /*
         * 成员回复里没有任何 @，且没有排队的后续目标：请通用助手接手，
         * 分析产出并决定继续安排下一步还是向用户总结。
         */
        actor = null;
        turnPrompt = buildCoordinatorReviewPrompt({
          memberName: finishedActor.name,
          emptyOutput: !turnText,
          hop: hopCount,
          maxDispatches: MAX_GROUP_DISPATCHES,
        });
        currentOrigin = "coordinator";
        currentDelegatorId = null;
        currentHandoff = null;
        continue;
      }

      // 通用助手发言且没有 @ 任何人、也没有排队目标：作为最终答复结束本轮
      break;
    }

    const outcome = finalOutcome;
    if (!outcome) return { ok: false, error: t("agents.error.runFailed") };

    flushEvents();

    // 被用户中断的会话不记为完成：推送独立的 aborted 终态
    if (!outcome.aborted) {
      push("agent:done", {
        sessionId,
        exitCode: outcome.exitCode,
        duration: totalDuration,
      });
    } else {
      push("agent:aborted", { sessionId });
    }

    return {
      ok: true,
      exitCode: outcome.exitCode,
      duration: totalDuration,
    };
  };

  return {
    async send(input) {
      const imageError = validateImages(input.images);
      if (imageError) return { ok: false, error: imageError };
      if (pendingSends.has(input.sessionId)) {
        return { ok: false, error: t("agents.error.sessionBusy") };
      }
      pendingSends.add(input.sessionId);
      markSessionPreparing(input.sessionId);
      try {
        return await sendAgent(input);
      } finally {
        pendingSends.delete(input.sessionId);
        clearSessionPreparing(input.sessionId);
        canceling.delete(input.sessionId);
      }
    },
    abort(sessionId) {
      const aborted = service.abort(sessionId);
      // 还在准备阶段（尚未 provider.start）：登记取消，准备完成后直接刹车
      if (!aborted && pendingSends.has(sessionId)) canceling.add(sessionId);
      flushEvents();
      return (
        aborted || (canceling.has(sessionId) && pendingSends.has(sessionId))
      );
    },
    isPreparing(sessionId) {
      return pendingSends.has(sessionId);
    },
  };
}
