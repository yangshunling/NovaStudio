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
  DigitalEmployee,
  DisplayReference,
  InputImage,
} from "../../shared/types";
import { errorMessage } from "../../shared/error";
import {
  condenseSessionTitle,
  SESSION_TITLE_MAX_CHARS,
} from "../../shared/session-title";
import type { AgentService } from "../agents/agent-service";
import { BASE_CHAT_NAME } from "../agents/chat-identity";
import type { DbContext } from "../db/context";
import { getDigitalEmployee } from "../db/repositories/employees";
import {
  getSession,
  setSessionConfigDir,
  setSessionEmployee,
  touchSession,
} from "../db/repositories/sessions";
import { getSetting } from "../db/repositories/settings";
import { t } from "../i18n";
import {
  flushEvents as defaultFlushEvents,
  push as defaultPush,
} from "../ipc/push";
import { prepareSessionChatRun as defaultPrepareSessionChatRun } from "./runtime";
import { generateSessionTitle as defaultGenerateSessionTitle } from "./title";

/** 单条消息的图片上限：与渲染层输入区保持一致 */
const MAX_IMAGES = 8;
/** base64 总量上限，约 20MB 原始字节 */
const MAX_IMAGE_TOTAL_BASE64 = 28 * 1024 * 1024;

/** 可注入的宿主依赖（测试用假实现替换，生产默认走真实模块） */
export interface ChatSenderDeps {
  prepareRun?: typeof defaultPrepareSessionChatRun;
  push?: Emit;
  flushEvents?: () => void;
  generateTitle?: typeof defaultGenerateSessionTitle;
}

/** agent:send 入参 */
export interface ChatSendInput {
  sessionId: string;
  prompt: string;
  /** 聊天里展示的正文；缺省为 prompt */
  display?: string;
  images?: InputImage[];
  /** 引用标签的展示信息：只落库，不送给 Agent */
  references?: DisplayReference[];
  employeeId?: string | null;
  /** 重试已有轮次：原用户消息已落库，本轮不再重复记录与计数 */
  skipUserRecord?: boolean;
  /** 渲染层乐观用户消息 id；落库时沿用，保证前后端 id 一致 */
  userMessageId?: string;
}

export interface ChatSender {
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
      employeeId,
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

    const cwd = service.resolveCwd(session.cwd, getSetting(ctx, "defaultCwd"));

    /*
     * 本轮回答者：显式传入优先，否则沿用会话当前的员工。
     * null 表示不指定员工，使用会话的 base-home。
     */
    const requestedEmployeeId =
      employeeId !== undefined ? employeeId : (session.employeeId ?? null);

    let employee: DigitalEmployee | null = null;
    if (requestedEmployeeId) {
      const found = getDigitalEmployee(ctx, requestedEmployeeId);
      if (!found) {
        return {
          ok: false,
          error: t("agents.error.employeeNotFound"),
        };
      }
      if (!found.enabled) {
        return {
          ok: false,
          error: t("agents.error.employeeDisabled", { name: found.name }),
        };
      }
      employee = found;
    }

    // 显式选择在运行前落库，保证本轮与界面选择一致
    if (
      employeeId !== undefined &&
      requestedEmployeeId !== session.employeeId
    ) {
      setSessionEmployee(ctx, sessionId, requestedEmployeeId);
    }

    /*
     * 一个会话一份 projects：base-home / 员工 home 只切配置目录。
     * 必须先落库 active home 再启动，历史回放与 --resume 都按 config_dir
     * 定位 projects 下的 CLI 会话文件。
     */
    let run: Awaited<ReturnType<typeof prepareRun>>;
    try {
      run = await prepareRun(session, employee);
    } catch (err) {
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
     */
    const fallbackTitle = isFirstMessage
      ? condenseSessionTitle(titleSource) ||
        titleSource.slice(0, SESSION_TITLE_MAX_CHARS)
      : undefined;
    if (recordUser) {
      touchSession(ctx, sessionId, {
        title: fallbackTitle,
        countDelta: 1,
      });
    }

    /*
     * 后台总结标题：不 await，标题生成不能拖慢本轮对话。
     * 结果通过 session:title 推送让会话列表就地更新；
     * 用户手动改名后由 generateSessionTitle 内部的现状校验放弃覆盖。
     */
    if (recordUser && isFirstMessage && fallbackTitle && firstUserText) {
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
     * 发言者前缀只加在送入 CLI 的上下文里。
     *
     * 同一会话的 projects 由员工与通用助手共用，历史消息本身不带身份；
     * 切换员工后，上一位的「你是谁」自述仍留在上下文中。每轮用户消息前
     * 标注 @回答者，模型才能从上下文区分哪句话由谁说出，避免串台。
     * 落库与界面展示仍使用原始 prompt。
     */
    const speaker = employee?.name ?? BASE_CHAT_NAME;
    // 纯图片提问没有正文：只留发言者标记，避免尾部多余空格进入上下文
    const contextPrompt = prompt.startsWith(`@${speaker}`)
      ? prompt
      : prompt.trim()
        ? `@${speaker} ${prompt}`
        : `@${speaker}`;

    const outcome = await service.run({
      sessionId,
      prompt,
      displayPrompt: display,
      displayReferences: references,
      images,
      contextPrompt,
      cwd,
      // 聊天是唯一有用户在场的入口：允许把工具授权询问弹给用户
      interactivePermissions: true,
      // 落库时记到本轮消息上：历史回复按当时的回答者显示头像
      employeeId: requestedEmployeeId,
      // 重试已有轮次：原用户消息已落库，不要重复写一条
      recordUserMessage: recordUser,
      // 沿用渲染层的乐观消息 id（重试轮次不落用户消息，无需传入）
      ...(userMessageId ? { userMessageId } : {}),
      ...(run.env ? { env: run.env } : {}),
      ...(run.envRemove ? { envRemove: run.envRemove } : {}),
      extraArgs: run.extraArgs,
      ...(run.systemPrompt
        ? { opts: { systemPrompt: run.systemPrompt } }
        : {}),
      // 覆盖历史导入 await 期间到达的停止请求
      shouldCancel: () => canceling.has(sessionId),
    });
    if (outcome.canceled) {
      // 取消发生在 touchSession 之后、用户消息落库之前：撤回计数
      if (recordUser) touchSession(ctx, sessionId, { countDelta: -1 });
      flushEvents();
      push("agent:aborted", { sessionId });
      return { ok: true, exitCode: -1, duration: 0, canceled: true };
    }
    if (!outcome.ok) {
      /*
       * 运行没起来：只有用户消息确实没有落库时才撤回计数。
       * provider.start 失败时服务层已先写入用户消息，此时减计数会让
       * message_count 与真实消息数长期不一致。
       */
      if (recordUser && !outcome.userMessagePersisted) {
        touchSession(ctx, sessionId, { countDelta: -1 });
      }
      return { ok: false, error: outcome.error ?? t("agents.error.runFailed") };
    }

    flushEvents();

    // 被用户中断的会话不记为完成：推送独立的 aborted 终态
    if (!outcome.aborted) {
      if (recordUser) touchSession(ctx, sessionId, { countDelta: 1 });
      push("agent:done", {
        sessionId,
        exitCode: outcome.exitCode,
        duration: outcome.duration,
      });
    } else {
      push("agent:aborted", { sessionId });
    }

    return {
      ok: true,
      exitCode: outcome.exitCode,
      duration: outcome.duration,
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
      try {
        return await sendAgent(input);
      } finally {
        pendingSends.delete(input.sessionId);
        canceling.delete(input.sessionId);
      }
    },
    abort(sessionId) {
      const aborted = service.abort(sessionId);
      // 还在准备阶段（尚未 provider.start）：登记取消，准备完成后直接刹车
      if (!aborted && pendingSends.has(sessionId)) canceling.add(sessionId);
      flushEvents();
      return aborted || (canceling.has(sessionId) && pendingSends.has(sessionId));
    },
    isPreparing(sessionId) {
      return pendingSends.has(sessionId);
    },
  };
}
