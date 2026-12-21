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
  buildPendingMentionsHint,
  MAX_GROUP_DISPATCHES,
  parseCoordinatorDispatch,
} from "../groups/protocol";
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
    /** 本轮回答者：普通会话恒为 null（默认回答者），只有群聊会指派给成员 */
    let employee: DigitalEmployee | null = null;
    /** 群聊：本轮指派结论，随用户消息一起落库 */
    let groupAssignment: MessageMeta["groupAssignment"] | undefined;
    /** 群聊全部成员（含停用，用于拼提示词与过滤分派目标） */
    let groupMembers: GroupMemberSummary[] = [];
    /** 用户一条消息里 @ 了多位成员时，尚未安排的其余成员（按原顺序交给协调者判断） */
    let pendingMentions: DigitalEmployee[] = [];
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
        groupAssignment = { targetEmployeeId: null, routedBy: "fallback" };
      } else {
        /*
         * 显式 @：逐个校验目标（发送前全量校验，避免跑到一半才发现无效成员）。
         * 第一位直接开始执行（@通用助手则先由通用助手承接），其余成员作为
         * 待办提示交给协调者在每次交接时决定是否继续安排。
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
        employee = first.employee;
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
        };
        // 通用助手本身就是每次交接的接手人，不进入待办；其余成员按原顺序保留
        pendingMentions = resolved
          .slice(1)
          .map((item) => item.employee)
          .filter((item): item is DigitalEmployee => item !== null);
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
      ...pendingMentions.map((item) => item.id),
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
    let contextPrompt = prompt;
    if (isGroup) {
      const speaker = employee?.name ?? GROUP_ASSISTANT_NAME;
      // 用户在正文手写岗位名 @通用助手 时也视作已标注回答者，避免重复加前缀
      const prefixed =
        prompt.startsWith(`@${speaker}`) ||
        (!employee && prompt.startsWith(`@${BASE_CHAT_NAME}`));
      // 纯图片提问没有正文：只留发言者标记，避免尾部多余空格进入上下文
      contextPrompt = prefixed
        ? prompt
        : prompt.trim()
          ? `@${speaker} ${prompt}`
          : `@${speaker}`;
    }

    /*
     * 团队群聊的多轮协作循环：
     * - 通用助手（协调者）先分析并在回复开头 @成员 分派；
     * - 被 @ 到的员工在共享上下文里接手执行；
     * - 员工交付后通用助手自动接手，继续 @下一位 或向用户总结。
     * 普通会话只跑一轮，与原有行为一致。
     */
    let isFirstTurn = true;
    let actor: DigitalEmployee | null = employee;
    /*
     * 第一棒由通用助手承接（未 @、@通用助手 或首个目标是通用助手）且还有
     * 待安排成员时，把待办提示附在本轮上下文里，方便它首轮就统筹安排。
     */
    const pendingHint = buildPendingMentionsHint(
      pendingMentions.map((item) => item.name),
    );
    let turnPrompt =
      isGroup && actor === null && pendingHint
        ? `${contextPrompt}\n\n${pendingHint}`
        : contextPrompt;
    let turnPrepared = run;
    let dispatchCount = 0;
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
        // 群聊员工回复：把发言者快照随 assistant 消息落库，历史展示不依赖目录
        ...(actor
          ? { assistantMessageMeta: { groupActor: memberSnapshotOf(actor) } }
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
      isFirstTurn = false;

      if (finishedActor) {
        // 员工交付完成：通用助手自动接手分析并决定下一步（含尚未安排的 @ 待办）
        actor = null;
        turnPrompt = buildCoordinatorReviewPrompt({
          memberName: finishedActor.name,
          emptyOutput: !turnText,
          hop: dispatchCount,
          maxDispatches: MAX_GROUP_DISPATCHES,
          pendingMembers: pendingMentions.map((item) => item.name),
        });
        continue;
      }

      // 通用助手发言：首行以 @成员 开头才视为分派，否则作为最终答复结束本轮
      const dispatch = parseCoordinatorDispatch(turnText, groupMembers);
      if (!dispatch || dispatchCount >= MAX_GROUP_DISPATCHES) break;
      const next = getDigitalEmployee(ctx, dispatch.employeeId);
      if (!next || !next.enabled) break;
      dispatchCount += 1;
      // 协调者安排了某位用户最初 @ 的成员（或改派了别人）：从待办里划掉本次安排的成员
      pendingMentions = pendingMentions.filter((item) => item.id !== next.id);
      actor = next;
      // 协调者的 @消息原文即分派指令，直接交给被唤醒的员工执行
      turnPrompt = turnText.trim() || `@${next.name} 请开始处理上述任务。`;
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
