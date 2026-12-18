/**
 * 工具调用卡片
 *
 * 实时对话（AssistantMessageList）与历史回放（MessageList）共用：
 * 同一份工具调用在聊天页、任务详情、工作流运行记录里长得完全一致。
 *
 * 结构：
 * - 头部：工具图标 + 工具名 + 目标 + 状态胶囊 + 折叠箭头
 * - 有文件改动时，头部下方补一行 +N / -N / 文件数摘要
 * - 展开后：diff 优先；没有 diff 时展示输入，以及失败时的错误输出
 *
 * 状态色沿用全站语义：执行中=蓝，完成=绿，失败=红。
 */

import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, Bot, Check, ChevronRight, Copy, FileText, PenLine, Search, Terminal, Wrench } from "lucide-react";
import type { ToolKind, ToolResultImage } from "@shared/types";
import type { FileChange } from "../../lib/tool-diff";
import { formatJson, truncateText } from "../../lib/utils";
import { imageSrc } from "../../lib/attachment";
import { copyText } from "../../lib/clipboard";
import { toast } from "../../stores/toast";
import { ToolDiffView } from "./ToolDiffView";
import { Collapsible } from "../ui/Collapsible";
import { Spinner } from "../ui/Spinner";
import { useT } from "../../i18n";

/**
 * 可展开 / 可复制的长文本块。
 * 默认只显示前 500 字；排查报错最关键的信息常在截断之后，因此提供
 * 「展开全部」与「复制完整内容」两个出口。
 */
function ExpandablePre({
  text,
  className,
}: {
  text: string;
  className: string;
}) {
   const t = useT();
  const [expanded, setExpanded] = useState(false);
  const preview = truncateText(text, 500);
  const clipped = preview !== text;
  const shown = expanded ? text : preview;
  return (
    <div>
      <pre className={className}>{shown}</pre>
      {(clipped || text.length > 0) && (
        <div className="mt-1 flex items-center gap-1">
          {clipped && (
            <button
              type="button"
              onClick={() => setExpanded((value) => !value)}
              className="rounded px-1.5 py-0.5 ui-type-sub text-accent transition-colors hover:bg-surface-hover"
            >
              {expanded ? t("chat.tool.collapse") : t("chat.tool.expandAll")}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              void copyText(text).then((ok) => {
                if (ok) toast.success(t("chat.tool.copiedFull"));
                else toast.error(t("chat.messages.copyFailedManual"));
              });
            }}
            className="flex items-center gap-1 rounded px-1.5 py-0.5 ui-type-sub text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
          >
            <Copy className="h-3 w-3" />
            {t("chat.tool.copyFull")}
          </button>
        </div>
      )}
    </div>
  );
}

const TOOL_ICONS: Record<ToolKind, typeof FileText> = {
  read: FileText,
  write: PenLine,
  exec: Terminal,
  search: Search,
  subagent: Bot,
  other: Wrench,
};

interface ToolCallCardProps {
  toolName: string;
  /** 展示对象：文件路径 / 命令 / 检索词 */
  target: string;
  kind: ToolKind;
  args: unknown;
  /** 已格式化好的参数文本；不传时按 args 序列化 */
  argsText?: string;
  /** 工具输出；undefined 表示尚无结果 */
  result?: string;
  /** 工具返回的图片（截图等） */
  resultImages?: ToolResultImage[];
  isError?: boolean;
  /** 是否正在执行（无结果时用于区分「进行中」和「未完成」） */
  running?: boolean;
  /** 初始强制折叠（过程分析面板内使用），忽略按 diff 行数自动展开的默认策略 */
  defaultCollapsed?: boolean;
  changes: FileChange[];
}

/**
 * memo：流式期间父组件每个刷新周期都会重建整条消息的 part，但已完成
 * 工具卡片的 props 引用是稳定的。没有 memo 时，一次回复里几十张卡片
 * （含上千行 diff）会跟着每个 token 一起做 DOM diff。
 */
export const ToolCallCard = memo(function ToolCallCard({
  toolName,
  target,
  kind,
  args,
  argsText,
  result,
  resultImages,
  isError = false,
  running = false,
  defaultCollapsed = false,
  changes,
}: ToolCallCardProps) {
  const t = useT();
  const done = result !== undefined;
  const failed = isError;
  /*
   * 默认折叠策略：
   * - 只有小改动（少量 diff 行）自动展开，快速确认；
   * - 整文件写入 / 大段 diff / 历史编辑卡片默认折叠，避免一屏打开几十张
   *   400 行 diff 卡片把 DOM 和布局撑爆；
   * - 带图片的结果仍默认展开（截图本身就是最值得看的内容）。
   */
  const DIFF_AUTO_EXPAND_LINES = 24;
  const [collapsed, setCollapsed] = useState(() => {
    if (defaultCollapsed) return true;
    if (changes.length === 0) return !resultImages?.length;
    const totalLines = changes.reduce(
      (sum, change) => sum + change.lines.length,
      0,
    );
    return totalLines > DIFF_AUTO_EXPAND_LINES;
  });
  /** 用户手动点过折叠按钮后，不再因为图片结果晚到而自动展开 */
  const userToggledRef = useRef(false);
  useEffect(() => {
    if (defaultCollapsed) return;
    if (!userToggledRef.current && resultImages && resultImages.length > 0) {
      setCollapsed(false);
    }
  }, [resultImages, defaultCollapsed]);

  const status = failed ? "error" : done ? "done" : running ? "running" : "pending";
  const statusText =
    status === "error"
      ? t("chat.tool.status.failed")
      : status === "done"
        ? t("chat.tool.status.done")
        : status === "running"
          ? t("chat.tool.status.running")
          : t("chat.tool.status.pending");

  const Icon = TOOL_ICONS[kind];
  // 一次遍历得到增删行数；changes 引用稳定，不必每次渲染重算
  const { adds, dels } = useMemo(() => {
    let added = 0;
    let deleted = 0;
    for (const change of changes) {
      for (const line of change.lines) {
        if (line.type === "add") added += 1;
        else if (line.type === "del") deleted += 1;
      }
    }
    return { adds: added, dels: deleted };
  }, [changes]);

  const iconTone =
    status === "error"
      ? "text-error"
      : status === "running"
        ? "text-accent"
        : "text-text-muted";

  const statusTone =
    status === "error"
      ? "text-error"
      : status === "running"
        ? "text-accent"
        : "text-text-muted";

  return (
    <div
      className={`w-full overflow-hidden rounded-xl border transition-colors ${
        status === "error"
          ? "border-error/30 bg-error-bg/25"
          : "border-border bg-surface-2/40"
      }`}
    >
      <button
        type="button"
        onClick={() => {
          userToggledRef.current = true;
          setCollapsed((value) => !value);
        }}
        aria-expanded={!collapsed}
        className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-surface-hover/60"
      >
        <Icon className={`h-4 w-4 shrink-0 ${iconTone}`} />

        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            {/* 工具名是界面标签，跟随全局字体；命令 / 参数仍走等宽 */}
            <span className="shrink-0 ui-type-label text-text">
              {toolName}
            </span>
            {target && (
              <span
                className="min-w-0 truncate ui-type-code-sm text-text-muted"
                title={target}
              >
                {target}
              </span>
            )}
          </span>
          {changes.length > 0 && (
            <span className="mt-0.5 flex items-center gap-2 ui-type-sub tabular-nums">
              {adds > 0 && <span className="text-diff-add">+{adds}</span>}
              {dels > 0 && <span className="text-diff-del">-{dels}</span>}
              <span className="text-text-muted">
                {t("chat.tool.fileCount", { count: changes.length })}
              </span>
            </span>
          )}
        </span>

        <span className="flex shrink-0 items-center gap-2">
          <span
            className={`flex items-center gap-1.5 ui-type-sub ${statusTone}`}
          >
            {status === "done" && <Check className="h-3 w-3" />}
            {status === "running" && <Spinner className="h-3 w-3" />}
            {status === "error" && <AlertTriangle className="h-3 w-3" />}
            {status === "pending" && (
              <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
            )}
            {statusText}
          </span>
          <ChevronRight
            className={`h-3 w-3 shrink-0 text-text-muted transition-transform ${
              collapsed ? "" : "rotate-90"
            }`}
          />
        </span>
      </button>

      <Collapsible open={!collapsed}>
        {/* 有 diff 时去掉内边距：让增删底色与行号铺满卡片宽度，
            不再在四周留一圈「纸边」。其他输出仍保留常规内边距。 */}
        <div
          className={`ui-well border-t border-border ${
            changes.length > 0 ? "" : "space-y-2 p-3"
          }`}
        >
          {changes.length > 0 ? (
            <ToolDiffView changes={changes} />
          ) : (
            <div>
              <div className="mb-1 ui-type-sub font-medium text-text-muted">
                {t("chat.tool.input")}
              </div>
              <ExpandablePre
                text={argsText ?? formatJson(args)}
                className="max-h-40 overflow-auto rounded-lg border border-border bg-surface-2/50 px-3 py-2 ui-type-code-sm text-text-secondary"
              />
            </div>
          )}

          {/* 有 diff 且成功时回执没有信息量；失败时错误信息必须保留 */}
          {done && result && (changes.length === 0 || failed) && (
            <div className={changes.length > 0 ? "border-t border-border p-3" : ""}>
              <div className="mb-1 ui-type-sub font-medium text-text-muted">
                {failed ? t("chat.tool.error") : t("chat.tool.output")}
              </div>
              <ExpandablePre
                text={result}
                className={`max-h-48 overflow-auto rounded-lg border px-3 py-2 ui-type-code-sm ${
                  failed
                    ? "border-error/30 bg-error-bg text-error"
                    : "border-border bg-surface-2/50 text-text-muted"
                }`}
              />
            </div>
          )}

          {/* 截图 / 图片类工具输出：base64 直接内联展示，避免再落文件 */}
          {resultImages && resultImages.length > 0 && (
            <div className={changes.length > 0 ? "border-t border-border p-3" : ""}>
              <div className="mb-1 ui-type-sub font-medium text-text-muted">
                {t("chat.tool.images")}
              </div>
              <div className="flex flex-wrap gap-2">
                {resultImages.map((image, index) => {
                  const src = imageSrc(image);
                  if (!src) return null;
                  return (
                    <img
                      key={index}
                      src={src}
                      alt={t("chat.tool.imageAlt", { index: index + 1 })}
                      className="max-h-80 max-w-full rounded-lg border border-border/60 object-contain"
                    />
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </Collapsible>
    </div>
  );
});
