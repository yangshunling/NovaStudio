/**
 * 思考过程卡片
 *
 * 与工具调用卡（ToolCallCard）共用同一套外形：
 * 图标块 + 标题 + 状态胶囊 + 折叠箭头，展开后是同款描边内容区。
 * 这样「思考」和「工具」在消息流里属于同一类可折叠过程节点，视觉不跳。
 *
 * 实时对话与历史回放共用本组件；实时流式输出时内容区会自动跟随底部。
 */

import { memo, useEffect, useRef, useState } from "react";
import { Brain, Check, ChevronRight } from "lucide-react";
import { StreamingMarkdown } from "../ui/MarkdownRenderer";
import { Collapsible } from "../ui/Collapsible";
import { Spinner } from "../ui/Spinner";
import { useT } from "../../i18n";

/** memo：已完成的思考块不应跟着正文的每个 token 重渲染 */
export const ThinkingCard = memo(function ThinkingCard({
  text,
  running,
}: {
  text: string;
  /** 思考仍在流式输出：显示「进行中」并自动跟随底部 */
  running: boolean;
}) {
  const t = useT();
  const [collapsed, setCollapsed] = useState(true);
  const bodyRef = useRef<HTMLDivElement>(null);
  /** 贴近底部才跟随：用户主动往上翻阅时不被拉回 */
  const stickToBottom = useRef(true);

  useEffect(() => {
    if (!running) return;
    const element = bodyRef.current;
    if (!element || !stickToBottom.current) return;
    element.scrollTop = element.scrollHeight;
  }, [text, running, collapsed]);

  const handleBodyScroll = () => {
    const element = bodyRef.current;
    if (!element) return;
    stickToBottom.current =
      element.scrollHeight - element.scrollTop - element.clientHeight < 24;
  };

  return (
    <div className="w-full overflow-hidden rounded-xl border border-border bg-surface-2/40">
      <button
        type="button"
        onClick={() => setCollapsed((value) => !value)}
        aria-expanded={!collapsed}
        className="ui-hover-surface flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-surface-hover/60"
      >
        <Brain
          className={`h-4 w-4 shrink-0 ${
            running ? "text-accent" : "text-text-muted"
          }`}
        />

        <span className="min-w-0 flex-1 ui-type-label text-text">
          {t("chat.thinking.title")}
        </span>

        <span className="flex shrink-0 items-center gap-2">
          <span
            className={`flex items-center gap-1.5 ui-type-sub ${
              running ? "text-accent" : "text-text-muted"
            }`}
          >
            {running ? (
              <Spinner className="h-3 w-3" />
            ) : (
              <Check className="h-3 w-3" />
            )}
            {running ? t("chat.thinking.running") : t("chat.tool.status.done")}
          </span>
          <ChevronRight
            className={`h-3 w-3 shrink-0 text-text-muted transition-transform ${
              collapsed ? "" : "rotate-90"
            }`}
          />
        </span>
      </button>

      <Collapsible open={!collapsed}>
        <div
          ref={bodyRef}
          onScroll={handleBodyScroll}
          className="ui-well max-h-60 overflow-auto border-t border-border p-3 ui-type-note text-text-secondary"
        >
          <StreamingMarkdown content={text} streaming={running} />
        </div>
      </Collapsible>
    </div>
  );
});
