/**
 * 工具授权条 — 展示在输入框上方，不阻塞其它交互。
 *
 * 只显示「当前会话」的待处理请求；其它会话的请求仍由会话列表的
 * 「等待授权」标记提示，切过去后再处理。
 *
 * 请求是带外的（不落库、不进消息流），回答后由主进程写回 CLI stdin。
 */

import { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { Button } from "../ui/Button";
import { useChatStore } from "../../stores/chat";
import { usePermissionPromptStore } from "../../stores/permissionPrompt";
import { useT, type TFunction } from "../../i18n";

/** 入参预览上限：足够判断命令/路径，又不会把整份文件内容铺满输入区 */
const INPUT_PREVIEW_LIMIT = 3000;

function formatInput(input: unknown, t: TFunction): string {
  try {
    const text =
      typeof input === "string" ? input : JSON.stringify(input, null, 2);
    if (!text) return "";
    return text.length > INPUT_PREVIEW_LIMIT
      ? `${text.slice(0, INPUT_PREVIEW_LIMIT)}\n${t(
          "chat.permissionPrompt.inputTruncated",
        )}`
      : text;
  } catch {
    return String(input);
  }
}

export function PermissionPromptBanner() {
  const t = useT();
  const sessionId = useChatStore((s) => s.currentSessionId);

  // 当前会话最早的一条待处理请求
  const requestId = usePermissionPromptStore((s) => {
    if (!sessionId) return null;
    return s.order.find((id) => s.byId[id]?.sessionId === sessionId) ?? null;
  });
  const view = usePermissionPromptStore((s) =>
    requestId ? s.byId[requestId] : null,
  );
  const pendingForSession = usePermissionPromptStore(
    (s) => (sessionId ? (s.countBySession[sessionId] ?? 0) : 0),
  );
  const submitting = usePermissionPromptStore((s) => s.submitting);
  const answer = usePermissionPromptStore((s) => s.answer);
  const error = usePermissionPromptStore((s) =>
    requestId ? s.errors[requestId] ?? null : null,
  );

  const [showInput, setShowInput] = useState(false);
  // 切换到下一条请求时收起入参
  useEffect(() => {
    setShowInput(false);
  }, [requestId]);

  /*
   * 键盘快捷回答：Ctrl/Cmd+Enter 允许、Ctrl/Cmd+Backspace 拒绝。
   * 有弹窗打开时不抢按键，避免和弹窗自身的 Enter 语义冲突。
   */
  useEffect(() => {
    if (!view || !requestId) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.altKey || event.shiftKey) return;
      if (event.key !== "Enter" && event.key !== "Backspace") return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable) return;
      event.preventDefault();
      if (submitting) return;
      void answer(requestId, event.key === "Enter" ? "allow" : "deny");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, requestId, submitting, answer]);

  if (!view) return null;

  const inputText = formatInput(view.input, t);

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="mb-2 rounded-md border border-error/30 bg-error-bg/25 px-2.5 py-2"
    >
      <div className="flex items-center gap-2">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-error" />
        <span className="shrink-0 ui-type-sub font-medium text-error">
          {t("chat.permissionPrompt.title")}
        </span>
        <span className="shrink-0 ui-type-note font-medium text-text">
          {view.displayName}
        </span>
        {view.description && (
          <code
            title={view.description}
            className="min-w-0 flex-1 truncate ui-type-code-sm text-text-muted"
          >
            {view.description}
          </code>
        )}
        {pendingForSession > 1 && (
          <span className="shrink-0 ui-type-sub text-text-muted">
            {t("chat.permissionPrompt.morePending", {
              count: pendingForSession - 1,
            })}
          </span>
        )}

        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {inputText && (
            <button
              type="button"
              onClick={() => setShowInput((value) => !value)}
              aria-expanded={showInput}
              className="rounded px-1.5 py-0.5 ui-type-sub text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
            >
              {showInput
                ? t("chat.permissionPrompt.hideInput")
                : t("chat.permissionPrompt.showInput")}
            </button>
          )}
          <Button
            variant="dangerSoft"
            size="xs"
            onClick={() => void answer(view.requestId, "deny")}
            loading={submitting}
            title={t("chat.permissionPrompt.denyTitle")}
          >
            {t("chat.permissionPrompt.deny")}
          </Button>
          <Button
            variant="primary"
            size="xs"
            onClick={() => void answer(view.requestId, "allow")}
            disabled={submitting}
            title={t("chat.permissionPrompt.allowTitle")}
          >
            {error
              ? t("chat.permissionPrompt.retryAllow")
              : t("chat.permissionPrompt.allow")}
          </Button>
        </div>
      </div>

      {error && (
        <p className="mt-1.5 pl-5 ui-type-sub text-error">
          {t("chat.permissionPrompt.deliveryError", { error })}
        </p>
      )}

      {(view.decisionReason || showInput) && (
        <div className="mt-1.5 pl-5">
          {view.decisionReason && (
            <p className="ui-type-sub text-text-muted">
              {view.decisionReason}
            </p>
          )}
          {showInput && inputText && (
            <pre className="mt-1.5 max-h-40 overflow-auto rounded-md border border-border/70 bg-input-bg p-2 ui-type-code-sm text-text-secondary">
              {inputText}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
