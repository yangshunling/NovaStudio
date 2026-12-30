import type {
  PermissionPromptDecision,
  PermissionPromptResolved,
  PermissionPromptView,
  PermissionResolvedReason,
  PermissionRespondResult,
} from "../../../shared/permission-prompt";
import type { AgentControlMessage, RunSession } from "../types";
import { t } from "../../i18n";
import type { AgentServiceContext } from "./context";
import type { PendingPermission } from "./types";

/** 授权询问等待上限：超过后自动拒绝，让模型继续收尾 */
const PERMISSION_PROMPT_TIMEOUT_MS = 5 * 60_000;

const permissionKey = (sessionId: string, requestId: string) =>
  `${sessionId}\u0000${requestId}`;

const permissionView = (pending: PendingPermission): PermissionPromptView => ({
  ...pending.request,
  sessionId: pending.sessionId,
  createdAt: pending.expiresAt - PERMISSION_PROMPT_TIMEOUT_MS,
  expiresAt: pending.expiresAt,
});

const emitResolved = (
  context: AgentServiceContext,
  sessionId: string,
  requestId: string,
  reason: PermissionResolvedReason,
  behavior?: "allow" | "deny",
): void => {
  const payload: PermissionPromptResolved = {
    sessionId,
    requestId,
    reason,
    ...(behavior ? { behavior } : {}),
  };
  const { emit } = context;
  emit("agent:permission:resolved", payload);
  // 宿主动作（关闭系统通知等）：失败不能阻塞授权状态同步
  try {
    context.options.onPermissionSettled?.({ sessionId, requestId });
  } catch (err) {
    console.warn("[agent] 授权结束通知回调失败：", err);
  }
};

/**
 * 移除一条待处理询问。
 * decision 为 null 表示不写回（CLI 已取消 / 进程已结束）。
 */
const settlePermission = (
  context: AgentServiceContext,
  sessionId: string,
  requestId: string,
  decision: PermissionPromptDecision | null,
  reason: PermissionResolvedReason,
): boolean => {
  const key = permissionKey(sessionId, requestId);
  const pending = context.pendingPermissions.get(key);
  if (!pending) return false;
  context.pendingPermissions.delete(key);
  clearTimeout(pending.timer);
  if (decision) {
    context.running.get(sessionId)?.respondPermission?.(requestId, decision);
  }
  emitResolved(context, sessionId, requestId, reason, decision?.behavior);
  return true;
};

/** 清掉某会话的全部待处理询问（中断 / 删除 / 运行收尾） */
export function clearSessionPermissions(
  context: AgentServiceContext,
  sessionId: string,
  reason: PermissionResolvedReason,
  message = t("agents.permission.runEnded"),
): void {
  for (const [key, pending] of [...context.pendingPermissions]) {
    if (pending.sessionId !== sessionId) continue;
    context.pendingPermissions.delete(key);
    clearTimeout(pending.timer);
    context.running.get(sessionId)?.respondPermission?.(pending.request.requestId, {
      behavior: "deny",
      message,
      interrupt: false,
    });
    emitResolved(context, sessionId, pending.request.requestId, reason, "deny");
  }
}

/** 处理 provider 控制通道送来的权限询问 / 取消 */
export function handlePermissionControl(
  context: AgentServiceContext,
  sessionId: string,
  interactivePermissions: boolean | undefined,
  control: AgentControlMessage,
  getRunSession: () => RunSession | null,
): void {
  const { pendingPermissions, options, emit } = context;
  if (control.type === "permission_cancel") {
    // CLI 已取消该询问：不写回，只清掉界面上的待处理项
    settlePermission(context, sessionId, control.requestId, null, "canceled");
    return;
  }
  if (control.type !== "permission_request") return;

  const request = control.request;
  const key = permissionKey(sessionId, request.requestId);
  // 同一 requestId 只挂一次，避免重复计时 / 重复弹窗
  if (pendingPermissions.has(key)) return;

  const canAsk =
    interactivePermissions === true &&
    (options.canAskUser?.() ?? true);
  if (!canAsk) {
    const message = interactivePermissions
      ? t("agents.permission.noUiAutoDeny")
      : t("agents.permission.unattendedAutoDeny");
    getRunSession()?.respondPermission?.(request.requestId, {
      behavior: "deny",
      message,
      interrupt: false,
    });
    emitResolved(context, sessionId, request.requestId, "unavailable", "deny");
    return;
  }

  const expiresAt = Date.now() + PERMISSION_PROMPT_TIMEOUT_MS;
  const timer = setTimeout(() => {
    settlePermission(
      context,
      sessionId,
      request.requestId,
      {
        behavior: "deny",
        message: t("agents.permission.timeoutAutoDeny"),
        interrupt: false,
      },
      "timeout",
    );
  }, PERMISSION_PROMPT_TIMEOUT_MS);
  timer.unref?.();

  pendingPermissions.set(key, {
    sessionId,
    request,
    timer,
    expiresAt,
  });
  const view: PermissionPromptView = {
    ...request,
    sessionId,
    createdAt: Date.now(),
    expiresAt,
  };
  emit("agent:permission:request", view);
  // 桌面通知等宿主动作：失败不能阻塞授权流程
  try {
    options.onPermissionPrompt?.(view);
  } catch (err) {
    console.warn("[agent] 授权通知回调失败：", err);
  }
}

export function respondPermission(
  context: AgentServiceContext,
  sessionId: string,
  requestId: string,
  decision: PermissionPromptDecision,
): PermissionRespondResult {
  const { pendingPermissions, running } = context;
  const key = permissionKey(sessionId, requestId);
  const pending = pendingPermissions.get(key);
  if (!pending) {
    return {
      ok: false,
      error: t("agents.error.permissionExpired"),
      expired: true,
    };
  }
  pendingPermissions.delete(key);
  clearTimeout(pending.timer);

  /*
   * allow 必须回传工具入参：CLI 用 updatedInput 执行本次调用。
   * 界面上没有改写入口时原样回传，避免出现空入参。
   *
   * AskUserQuestion 的答案同样走 updatedInput：CLI 读取
   * `updatedInput.answers`（question → label / 自定义文本）作为问卷结果。
   * 空 answers 表示用户跳过。这里把 answers 合并进原始 input。
   */
  let finalDecision: PermissionPromptDecision = decision;
  if (decision.behavior === "allow") {
    const baseInput =
      pending.request.input && typeof pending.request.input === "object"
        ? (pending.request.input as Record<string, unknown>)
        : {};
    /*
     * 只有 AskUserQuestion 请求携带 questions；普通授权即使误带
     * answers 也不能写进 updatedInput，否则 CLI 会因 schema 不匹配拒绝。
     */
    const isQuestionRequest = (pending.request.questions?.length ?? 0) > 0;
    if (decision.answers && isQuestionRequest) {
      /*
       * answers 只留在 updatedInput 里：control_response 的 response
       * 对象按 CLI 协议只认 behavior / updatedInput（多余的 answers
       * 顶层字段不能透传，避免被当作非法字段拒绝）。
       */
      finalDecision = {
        behavior: "allow",
        updatedInput: {
          ...baseInput,
          ...(decision.updatedInput ?? {}),
          answers: decision.answers,
        },
      };
    } else if (!decision.updatedInput) {
      finalDecision = { behavior: "allow", updatedInput: baseInput };
    } else {
      finalDecision = { behavior: "allow", updatedInput: decision.updatedInput };
    }
  }

  const written =
    running
      .get(sessionId)
      ?.respondPermission?.(requestId, finalDecision) ?? false;
  emitResolved(context, sessionId, requestId, "answered", finalDecision.behavior);
  return written
    ? { ok: true }
    : { ok: false, error: t("agents.error.permissionNotDelivered") };
}

export function listPendingPermissions(
  context: AgentServiceContext,
): PermissionPromptView[] {
  return [...context.pendingPermissions.values()].map(permissionView);
}

export function denyAllPending(
  context: AgentServiceContext,
  message: string,
  reason: PermissionResolvedReason,
): void {
  for (const [key, pending] of [...context.pendingPermissions]) {
    context.pendingPermissions.delete(key);
    clearTimeout(pending.timer);
    context.running.get(pending.sessionId)?.respondPermission?.(
      pending.request.requestId,
      { behavior: "deny", message, interrupt: false },
    );
    emitResolved(
      context,
      pending.sessionId,
      pending.request.requestId,
      reason,
      "deny",
    );
  }
}
