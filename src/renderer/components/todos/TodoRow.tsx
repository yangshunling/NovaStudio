/**
 * 待办列表行 — 按天分组里的单条卡片
 *
 * 单行结构：完成勾选 + 标题（可带一行备注） + 优先级 / 标签 / 截止时间胶囊 + 更多菜单。
 * 拖拽手柄只在悬停该行时浮现在左侧留白里，静止时与原型保持一致的行高与对齐。
 */

import { useState } from "react";
import {
  CalendarDays,
  Check,
  GripVertical,
  MoreHorizontal,
  Tag,
} from "lucide-react";
import type { TodoItem, TodoPriority } from "@shared/types";
import { Checkbox } from "../ui/Checkbox";
import { IconAction } from "../ui/IconAction";
import { pillClass } from "../ui/Pill";
import { StatusDot } from "../ui/StatusDot";
import { TextButton } from "../ui/TextButton";
import { Tooltip } from "../ui/Tooltip";
import {
  formatCompletedAt,
  formatDueLabel,
  isOverdue,
  priorityLabel,
  tagTone,
  type TagTone,
} from "./todoUtils";
import { useT } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";

export type DragPosition = "before" | "after";

interface TodoRowProps {
  todo: TodoItem;
  /** 当前视图是否允许手动拖动排序（已完成视图不允许） */
  manualSort: boolean;
  /** 是否有行正在被拖动（用于让其它行接受 dragover） */
  dragActive: boolean;
  dragging: boolean;
  dropPosition: DragPosition | null;
  onToggle: (todo: TodoItem) => void;
  onOpenMenu: (todo: TodoItem, anchor: HTMLElement) => void;
  onTagClick?: (tag: string) => void;
  onDragStart: (id: string) => void;
  onDragOver: (id: string, position: DragPosition) => void;
  onDrop: (id: string, position: DragPosition) => void;
  onDragEnd: () => void;
  /** 键盘替代拖拽：Alt+↑/↓ 在当前分组内上移 / 下移一格 */
  onMove?: (id: string, direction: "up" | "down") => void;
}

const PRIORITY_PILL: Record<
  TodoPriority,
  { pill: string; dot: "error" | "active" | "muted" }
> = {
  high: { pill: "border-error/30 bg-error/10 text-error", dot: "error" },
  normal: {
    pill: "border-accent/30 bg-accent/10 text-accent",
    dot: "active",
  },
  low: {
    pill: "border-border-strong/60 bg-text-muted/10 text-text-secondary",
    dot: "muted",
  },
};

const TAG_TONE_CLASS: Record<TagTone, string> = {
  violet: "border-agent-violet/25 bg-agent-violet/10 text-agent-violet",
  sky: "border-hue-sky/25 bg-hue-sky/10 text-hue-sky",
  amber: "border-hue-amber/25 bg-hue-amber/10 text-hue-amber",
  moss: "border-hue-moss/25 bg-hue-moss/10 text-hue-moss",
  rose: "border-hue-rose/25 bg-hue-rose/10 text-hue-rose",
};

/** 最多展示的标签胶囊数，多余标签收成 +N */
const MAX_VISIBLE_TAGS = 2;

export function TodoRow({
  todo,
  manualSort,
  dragActive,
  dragging,
  dropPosition,
  onToggle,
  onOpenMenu,
  onTagClick,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onMove,
}: TodoRowProps) {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  // 只在按住手柄后把行设为 draggable，避免整行都能拖走
  const [armed, setArmed] = useState(false);

  const overdue = isOverdue(todo);
  const dueText =
    todo.dueAt !== null ? formatDueLabel(todo.dueAt, Date.now(), locale) : "";
  const priority = PRIORITY_PILL[todo.priority];
  const visibleTags = todo.tags.slice(0, MAX_VISIBLE_TAGS);
  const hiddenTags = todo.tags.slice(MAX_VISIBLE_TAGS);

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
      className={`group relative flex min-h-14 items-center gap-3 rounded-xl border px-3.5 py-2 transition-[background-color,border-color,opacity] duration-[var(--c-motion-fast)] ease-[var(--c-ease-standard)] ${
        dragging ? "opacity-40" : ""
      } ${
        todo.done
          ? "border-border/70 bg-surface-2 opacity-60"
          : "border-border bg-surface-2 hover:border-border-strong hover:bg-surface-3"
      }`}
    >
      {dropLine("before")}

      {/* 拖拽手柄浮在行的左侧留白里，不占正文宽度，静止时隐藏 */}
      {manualSort && !todo.done && (
        <span className="absolute -left-5 top-1/2 -translate-y-1/2 opacity-0 transition-opacity duration-[var(--c-motion-fast)] ease-[var(--c-ease-standard)] group-hover:opacity-100 group-focus-within:opacity-100">
          <Tooltip content={t("todos.row.dragTitle")}>
            <IconAction
              icon={<GripVertical className="h-3.5 w-3.5" />}
              label={t("todos.row.dragAria")}
              tooltip={false}
              size="xs"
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
              className="pointer-events-none cursor-grab active:cursor-grabbing group-hover:pointer-events-auto focus-visible:pointer-events-auto"
            />
          </Tooltip>
        </span>
      )}

      <Checkbox
        size="lg"
        tone="success"
        checked={todo.done}
        aria-label={
          todo.done
            ? t("todos.row.markPendingAria", { title: todo.title })
            : t("todos.row.markDoneAria", { title: todo.title })
        }
        onChange={() => onToggle(todo)}
      />

      <div className="min-w-0 flex-1">
        <div
          title={todo.title}
          className={`truncate ui-type-item font-medium ${
            todo.done
              ? "text-text-muted line-through decoration-text-muted/60"
              : "text-text"
          }`}
        >
          {todo.title}
        </div>
        {todo.note && (
          <p className="mt-0.5 line-clamp-1 ui-type-sub text-text-muted">
            {todo.note}
          </p>
        )}
        {todo.done && todo.completedAt !== null && (
          <p className="mt-0.5 inline-flex items-center gap-1 ui-type-sub text-text-muted">
            <Check className="h-3 w-3" />
            {formatCompletedAt(todo.completedAt, Date.now(), locale)}
          </p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <span
          role="img"
          title={t("todos.row.priorityTitle", {
            priority: priorityLabel(todo.priority, locale),
          })}
          aria-label={t("todos.row.priorityTitle", {
            priority: priorityLabel(todo.priority, locale),
          })}
          className={pillClass({
            size: "md",
            toneClassName: priority.pill,
            className: "gap-1.5",
          })}
        >
          <StatusDot status={priority.dot} size="xs" />
          {priorityLabel(todo.priority, locale)}
        </span>

        {visibleTags.map((tag) => (
          <Tooltip key={tag} content={t("todos.row.filterTagTitle", { tag })}>
            <TextButton
              type="button"
              tone="plain"
              size="xs"
              onClick={() => onTagClick?.(tag)}
              aria-label={t("todos.row.filterTagTitle", { tag })}
              className={pillClass({
                size: "md",
                toneClassName: TAG_TONE_CLASS[tagTone(tag)],
                className: "hover:brightness-110",
              })}
            >
              <Tag className="h-3 w-3" />
              {tag}
            </TextButton>
          </Tooltip>
        ))}
        {hiddenTags.length > 0 && (
          <span
            title={hiddenTags.join("、")}
            className={pillClass({ size: "md", variant: "neutral" })}
          >
            +{hiddenTags.length}
          </span>
        )}

        {todo.dueAt !== null && (
          <Tooltip
            content={
              overdue
                ? t("todos.row.overdueTitle", { date: dueText })
                : t("todos.row.dueTitle", { date: dueText })
            }
          >
            <span
              tabIndex={0}
              className={pillClass({
                size: "md",
                toneClassName: overdue
                  ? "border-error/30 bg-error/10 text-error"
                  : "border-hue-sky/25 bg-hue-sky/10 text-hue-sky",
                className: "min-w-[84px] justify-center font-medium",
              })}
            >
              <CalendarDays className="h-3 w-3" />
              {dueText}
            </span>
          </Tooltip>
        )}

        <IconAction
          icon={<MoreHorizontal className="h-4 w-4" />}
          label={t("todos.row.menuAria")}
          size="sm"
          tone="muted"
          aria-haspopup="menu"
          onClick={(event) => onOpenMenu(todo, event.currentTarget)}
        />
      </div>

      {dropLine("after")}
    </li>
  );
}
