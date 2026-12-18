import { useEffect, useRef, useState } from "react";
import { useAuiState } from "@assistant-ui/react";
import { Check, Copy, RotateCcw } from "lucide-react";
import { selectCurrentStreaming, useChatStore } from "../../../stores/chat";
import { copyText } from "../../../lib/clipboard";
import { toast } from "../../../stores/toast";
import { toMessage } from "../../../lib/utils";
import { useT } from "../../../i18n";

/**
 * 「复制消息」按钮，助手回复与用户消息共用。
 *
 * 只聚合正文 part：思考过程与工具输出不属于用户想带走的那段文案，
 * 混进剪贴板反而要再手工删一遍。多段正文之间用空行连接，保持段落分隔。
 *
 * 按钮常驻占一行高度（只做透明度过渡），否则悬停时出现会把下面的消息
 * 整体推下去，阅读时视线跟着跳。
 */
/**
 * 消息操作按钮的统一样式与显隐约定：
 * 所有操作（编辑 / 复制 / 重新生成）共用同一套按钮外观，
 * 常驻占位、仅在悬浮消息或键盘聚焦时浮现，避免显隐不一致或撑动布局。
 */
export const MESSAGE_ACTION_CLASS =
  "flex items-center gap-1.5 rounded-md border border-transparent px-2 py-1 ui-type-sub text-text-muted transition-colors hover:border-border/70 hover:bg-surface-hover hover:text-text disabled:cursor-not-allowed disabled:opacity-30";
export const MESSAGE_ACTION_REVEAL =
  "flex h-6 items-center opacity-0 transition-opacity focus-within:opacity-100 group-hover/message:opacity-100";

/** 重新生成这条回答：复用该轮用户消息（含图片 / 引用），替换掉当前回复 */
export function RegenerateButton({ messageId }: { messageId: string }) {
  const t = useT();
  const streaming = useChatStore(selectCurrentStreaming);
  const [busy, setBusy] = useState(false);
  const disabled = streaming || busy;
  return (
    <div className={MESSAGE_ACTION_REVEAL}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (busy) return;
          setBusy(true);
          void useChatStore
            .getState()
            .retryTurn(messageId)
            .catch((err) => {
              toast.error(toMessage(err), 5000);
            })
            .finally(() => setBusy(false));
        }}
        title={
          streaming
            ? t("chat.messages.regenerateRunning")
            : t("chat.messages.regenerateTitle")
        }
        aria-label={t("chat.messages.regenerateTitle")}
        className={MESSAGE_ACTION_CLASS}
      >
        <RotateCcw className="h-3.5 w-3.5" />
        <span>{t("chat.messages.regenerate")}</span>
      </button>
    </div>
  );
}

export function CopyMessageButton({ title }: { title: string }) {
  const t = useT();
  const text = useAuiState((s) =>
    s.message.content
      .map((part) => (part.type === "text" ? part.text : ""))
      .filter(Boolean)
      .join("\n\n"),
  );
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
    },
    [],
  );

  if (!text) return null;

  const copy = () => {
    void copyText(text).then((ok) => {
      if (!ok) {
        toast.error(t("chat.messages.copyFailedManual"));
        return;
      }
      setCopied(true);
      if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(false), 1600);
    });
  };

  return (
    <div className={MESSAGE_ACTION_REVEAL}>
      <button
        type="button"
        onClick={copy}
        title={copied ? t("chat.messages.copied") : title}
        aria-label={copied ? t("chat.messages.copied") : title}
        className={MESSAGE_ACTION_CLASS}
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-success" />
        ) : (
          <Copy className="h-3.5 w-3.5" />
        )}
        <span>
          {copied ? t("chat.messages.copied") : t("chat.messages.copy")}
        </span>
      </button>
    </div>
  );
}

/**
 * 「正在运行」——回复进行中的常驻状态。
 *
 * 文案 + 三柱脉冲 + 已用时间：脉冲与侧栏会话行的运行态保持同一套视觉语言。
 * 计时器放在叶子节点里，父组件不跟着每秒重渲染。
 */
export function WorkingIndicator() {
  const t = useT();
  /*
   * 起始时间取自这条回复的 createdAt，而不是组件挂载时刻。
   *
   * 切换会话会卸载消息列表，切回来时组件重新挂载；若以挂载时刻起算，
   * 计时就会从 0 重新开始。createdAt 跟着消息存在 store 里（流式更新
   * 只换 content，保留 timestamp），因此切走再回来能接着上次的数字走。
   */
  const startedAt = useAuiState((s) => s.message.createdAt.getTime());
  const [seconds, setSeconds] = useState(() =>
    Math.max(0, Math.floor((Date.now() - startedAt) / 1000)),
  );

  useEffect(() => {
    const tick = () =>
      setSeconds(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    // 挂载时先对齐一次，避免切回会话后的首帧显示旧的 0
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  return (
    <div
      className="flex items-center gap-2 ui-type-sub text-text-muted"
      role="status"
    >
      <span
        className="ui-running-pulse flex h-2.5 shrink-0 items-end gap-[2px]"
        aria-hidden
      >
        <i />
        <i />
        <i />
      </span>
      <span>{t("chat.messages.running")}</span>
      <span className="tabular-nums">{seconds}s</span>
    </div>
  );
}
