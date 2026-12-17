/**
 * 待办列表行 — 卡片内的条目
 *
 * 三层层级：标题（带优先级色点）、备注摘要、标签 / 完成时间。
 * 截止日期收成右侧的小胶囊，用软色底表达紧迫程度；
 * 静止时几乎没有装饰，hover 才出现拖拽手柄与操作按钮。
 */

import { useState } from "react";
import { Check, Clock, GripVertical, Pencil } from "lucide-react";
import type { TodoItem, TodoPriority } from "@shared/types";
import { ConfirmDeleteButton } from "../ui/ConfirmDeleteButton";
import { IconButton } from "../ui/IconButton";
import { Tooltip } from "../ui/Tooltip";
import {
  dueBucket,
  formatCompletedAt,
  formatDueLabel,
  isOverdue,
  priorityLabel,
} from "./todoUtils";
import { useT } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";

export type DragPosition = "before" | "after";

interface TodoRowProps {
  todo: TodoItem;
  /** 当前排序是否为手动排序；只有手动排序时才能拖动 */
  manualSort: boolean;
  /** 是否有行正在被拖动（用于让其它行接受 dragover） */
  dragActive: boolean;
  dragging: boolean;
  dropPosition: DragPosition | null;
  /** 日视图里所有条目共享同一天，隐藏右侧重复的截止日期 */
  hideDue?: boolean;
  onToggle: (todo: TodoItem) => void;
  onEdit: (todo: TodoItem) => void;
  onDelete: (todo: TodoItem) => void;
  onTagClick?: (tag: string) => void;
  onDragStart: (id: string) => void;
  onDragOver: (id: string, position: DragPosition) => void;
  onDrop: (id: string, position: DragPosition) => void;
  onDragEnd: () => void;
  /** 键盘替代拖拽：Alt+↑/↓ 在当前分组内上移 / 下移一格 */
  onMove?: (id: string, direction: "up" | "down") => void;
}

/** 拖拽手柄槽位宽度：固定占位，避免 hover 时内容跳动 */
const DRAG_SLOT_CLASS = "mt-0.5 flex w-4 shrink-0 justify-center";
/** 行尾操作区固定宽度：两个 32px 操作位，避免 hover 时挤动正文 */
const ACTION_COLUMN_CLASS =
  "pointer-events-none -my-1 flex w-[4.5rem] shrink-0 items-center justify-end gap-0.5 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100";

const PRIORITY_DOT: Record<TodoPriority, string> = {
  high: "bg-error",
  normal: "bg-text-muted",
  low: "bg-text-faint",
};

export function TodoRow({
  todo,
  manualSort,
  dragActive,
  dragging,
  dropPosition,
  hideDue = false,
  onToggle,
  onEdit,
  onDelete,
  onTagClick,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onMove,
}: TodoRowProps) {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const dueText = (ts: number) => formatDueLabel(ts, Date.now(), locale);
  // 只在按住手柄后把行设为 draggable，避免整行都能拖走
  const [armed, setArmed] = useState(false);

  const overdue = isOverdue(todo);
  const bucket = dueBucket(todo.dueAt);
  const dueChip = overdue
    ? "border-error/30 text-error"
    : bucket === "today"
      ? "border-accent/30 text-accent"
      : "border-border text-text-muted";

  const dropLine = (position: DragPosition) =>
    dropPosition === position ? (
      <span
        aria-hidden
        className={`pointer-events-none absolute inset-x-3 h-px rounded-full bg-accent ${
          position === "before" ? "top-0" : "bottom-0"
        }`}
      />
    ) : null;

  return (
    <li
      draggable={armed && !todo.done}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", todo.id);
        onDragStart(todo.id);
      }}
      onDragEnd={() => {
        setArmed(false);
        onDragEnd();
      }}
      onDragOver={(event) => {
        if (!dragActive || todo.done) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        const rect = event.currentTarget.getBoundingClientRect();
        onDragOver(
          todo.id,
          event.clientY < rect.top + rect.height / 2 ? "before" : "after",
        );
      }}
      onDrop={(event) => {
        if (!dragActive || todo.done) return;
        event.preventDefault();
        const rect = event.currentTarget.getBoundingClientRect();
        onDrop(
          todo.id,
          event.clientY < rect.top + rect.height / 2 ? "before" : "after",
        );
        setArmed(false);
      }}
      className={`ui-cv-row group relative flex items-start gap-2 px-3 py-3 transition-colors ${
        dragging ? "opacity-40" : "hover:bg-surface-hover"
      }`}
    >
      {dropLine("before")}

      {/* 拖拽手柄槽位固定占位，避免 hover 时整行内容跳动 */}
      <span className={DRAG_SLOT_CLASS}>
        {manualSort && !todo.done && (
          <Tooltip content={t("todos.row.dragTitle")}>
            <button
              type="button"
              onMouseDown={() => setArmed(true)}
              onMouseUp={() => setArmed(false)}
              onKeyDown={(event) => {
                // 键盘替代拖拽：Alt+↑ / Alt+↓ 在当前分组内移动一格
                if (
                  !onMove ||
                  !event.altKey ||
                  (event.key !== "ArrowUp" && event.key !== "ArrowDown")
                ) {
                  return;
                }
                event.preventDefault();
                onMove(todo.id, event.key === "ArrowUp" ? "up" : "down");
              }}
              aria-label={t("todos.row.dragAria")}
              className="pointer-events-none cursor-grab rounded-sm p-0.5 text-text-muted opacity-0 transition-opacity hover:text-text active:cursor-grabbing group-hover:pointer-events-auto group-hover:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100"
            >
              <GripVertical className="h-3.5 w-3.5" />
            </button>
          </Tooltip>
        )}
      </span>

      <button
        type="button"
        role="checkbox"
        aria-checked={todo.done}
        aria-label={
 todo.done
            ? t("todos.row.markPendingAria", { title: todo.title })
            : t("todos.row.markDoneAria", { title: todo.title })
        }
        onClick={() => onToggle(todo)}
        className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-sm border transition-colors ${
          todo.done
            ? "border-accent bg-accent text-accent-foreground"
            : "border-border-strong text-transparent hover:border-accent"
        }`}
      >
        <Check className="h-3 w-3" strokeWidth={2.4} />
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2.5">
          <div className="flex min-w-0 flex-1 items-start gap-2">
            {!todo.done && (
              <span
                role="img"
                aria-label={t("todos.row.priorityTitle", {
                  priority: priorityLabel(todo.priority, locale),
                })}
                className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${PRIORITY_DOT[todo.priority]}`}
              />
            )}
            <span
              className={`min-w-0 break-words ui-type-item ${
                todo.done
                  ? "text-text-muted line-through decoration-text-muted/50"
                  : "font-medium text-text"
              }`}
            >
              {todo.title}
            </span>
          </div>

          {!todo.done && !hideDue && todo.dueAt !== null && (
            <Tooltip
              content={
                overdue
                  ? t("todos.row.overdueTitle", { date: dueText(todo.dueAt) })
                  : t("todos.row.dueTitle", { date: dueText(todo.dueAt) })
              }
            >
              <span
                tabIndex={0}
                className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 ui-type-sub leading-4 ${dueChip}`}
              >
                <Clock className="h-3 w-3" />
                {dueText(todo.dueAt)}
              </span>
            </Tooltip>
          )}
        </div>

        {todo.note && (
          <p className="mt-1 line-clamp-1 ui-type-note text-text-muted">
            {todo.note}
          </p>
        )}

        {(todo.tags.length > 0 || todo.done) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {todo.tags.map((tag) => (
              <Tooltip key={tag} content={t("todos.row.filterTagTitle", { tag })}>
                <button
                  type="button"
                  onClick={() => onTagClick?.(tag)}
                  aria-label={t("todos.row.filterTagTitle", { tag })}
                  className="rounded-md border border-border px-1.5 py-0.5 ui-type-sub text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
                >
                  #{tag}
                </button>
              </Tooltip>
            ))}
            {todo.done && todo.completedAt !== null && (
              <span className="inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 ui-type-sub text-text-muted">
                <Check className="h-3 w-3" />
 {formatCompletedAt(todo.completedAt, Date.now(), locale)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* 操作区固定占位，hover 时淡入，不挤动正文 */}
      <div className={ACTION_COLUMN_CLASS}>
        <IconButton
          icon={<Pencil className="h-3.5 w-3.5" />}
          label={t("common.edit")}
          size="sm"
          tone="muted"
          onClick={() => onEdit(todo)}
        />
        <ConfirmDeleteButton onConfirm={() => onDelete(todo)} iconSize={14} />
      </div>

      {dropLine("after")}
    </li>
  );
}
