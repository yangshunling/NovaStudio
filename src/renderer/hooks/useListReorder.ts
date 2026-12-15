/**
 * 列表手动排序（拖拽 + 落点提示）
 *
 * 只负责拖拽状态、落点计算与顺序推导；持久化交给调用方的 onReorder。
 * 列表页可把 dragProps(key, axis) 展开到行 / 卡片上，再用 draggingKey 与
 * dropTarget 渲染拖动中的样式与落点指示线。
 */

import { useState } from "react";
import type { DragEvent } from "react";
import type { DropPosition } from "../components/ui/ListPane";

/** 横向卡片网格用 horizontal，竖向列表用 vertical */
export type ReorderAxis = "vertical" | "horizontal";

export interface ReorderDragProps {
  draggable: boolean;
  onDragStart: (event: DragEvent<HTMLElement>) => void;
  onDragOver: (event: DragEvent<HTMLElement>) => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
}

export interface ReorderDropTarget {
  key: string;
  position: DropPosition;
}

/**
 * 右键菜单 / 键盘排序：返回移动后的完整 key 列表，找不到 key 时返回 null。
 * target = top 置顶；up / down 在列表内移动一格（首尾处保持不动）。
 */
export function moveKey(
  keys: readonly string[],
  key: string,
  target: "top" | "up" | "down",
): string[] | null {
  const from = keys.indexOf(key);
  if (from < 0) return null;
  const next = [...keys];
  next.splice(from, 1);

  const to =
    target === "top"
      ? 0
      : target === "up"
        ? Math.max(0, from - 1)
        : Math.min(next.length, from + 1);
  next.splice(to, 0, key);
  return next;
}

export function useListReorder({
  keys,
  onReorder,
}: {
  /** 当前完整展示顺序的 key 列表 */
  keys: string[];
  onReorder: (orderedKeys: string[]) => Promise<void> | void;
}) {
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<ReorderDropTarget | null>(null);

  const reset = () => {
    setDraggingKey(null);
    setDropTarget(null);
  };

  /** 光标落在目标的前半区插到之前，后半区插到之后 */
  const positionAt = (
    event: DragEvent<HTMLElement>,
    axis: ReorderAxis,
  ): DropPosition => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (axis === "horizontal") {
      return event.clientX < rect.left + rect.width / 2 ? "before" : "after";
    }
    return event.clientY < rect.top + rect.height / 2 ? "before" : "after";
  };

  const handleDragOver = (targetKey: string, position: DropPosition) => {
    if (!draggingKey) return;
    // 拖回自己身上时收起落点提示，避免它停在别的行上造成误导
    if (draggingKey === targetKey) {
      setDropTarget(null);
      return;
    }
    setDropTarget((current) =>
      current?.key === targetKey && current.position === position
        ? current
        : { key: targetKey, position },
    );
  };

  const handleDrop = async (targetKey: string, position: DropPosition) => {
    const draggedKey = draggingKey;
    reset();
    if (!draggedKey || draggedKey === targetKey) return;

    const next = [...keys];
    const from = next.indexOf(draggedKey);
    if (from < 0) return;
    next.splice(from, 1);

    let to = next.indexOf(targetKey);
    if (to < 0) return;
    if (position === "after") to += 1;
    next.splice(to, 0, draggedKey);

    await onReorder(next);
  };

  const dragProps = (
    key: string,
    axis: ReorderAxis = "vertical",
  ): ReorderDragProps => ({
    draggable: true,
    onDragStart: (event) => {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", key);
      setDraggingKey(key);
      setDropTarget(null);
    },
    onDragOver: (event) => {
      if (!draggingKey) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      handleDragOver(key, positionAt(event, axis));
    },
    onDrop: (event) => {
      if (!draggingKey) return;
      event.preventDefault();
      void handleDrop(key, positionAt(event, axis));
    },
    onDragEnd: reset,
  });

  return { draggingKey, dropTarget, dragProps };
}
