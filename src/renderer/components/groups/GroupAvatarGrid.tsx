/**
 * 群头像宫格（钉钉风格）
 *
 * 按群成员总数（含固定在场的通用助手）自动选择宫格：
 *   1 人    单头像
 *   2 人    2×1
 *   3–4 人  2×2
 *   5–9 人  3×3
 *   超过 9 人  3×3，前 8 格展示头像，最后一格显示 +N
 *
 * 格子之间用 1px 发丝缝分隔；成员没有头像时用「首字 + 分区色」兜底。
 * 末行不满时整行水平居中（如 3 人：上 2 下 1 居中）。
 * 尺寸由 size 驱动，列表行（36px）、页头胶囊（24px）、弹窗预览（56/64px）共用。
 */

import type { CSSProperties, ReactNode } from "react";
import { Bot } from "lucide-react";
import type { GroupMemberSummary } from "@shared/types";
import claudeAvatarUrl from "../../assets/claude.png";
import { GROUP_ASSISTANT } from "../../lib/default-assistant";
import { avatarInitialTone } from "../../lib/avatar-tone";
import { useT } from "../../i18n";

type GridMember = Pick<GroupMemberSummary, "id" | "name" | "avatar">;

interface AvatarItem {
  key: string;
  name: string;
  avatar: string | null;
}

function Cell({
  item,
  fontSize,
  iconSize,
}: {
  item: AvatarItem;
  fontSize: number;
  iconSize: number;
}) {
  const t = useT();
  if (item.avatar) {
    return (
      <img
        src={item.avatar}
        alt=""
        draggable={false}
        className="h-full w-full object-cover"
      />
    );
  }
  const initial = item.name.trim().slice(0, 1).toUpperCase();
  return (
    <span
      aria-hidden
      style={{ fontSize }}
      className={`flex h-full w-full items-center justify-center font-semibold leading-none ${avatarInitialTone(item.name)}`}
    >
      {initial || (
        <Bot
          className="text-text-muted"
          style={{ width: iconSize, height: iconSize }}
          aria-label={t("assets.bind.avatarAlt")}
        />
      )}
    </span>
  );
}

export function GroupAvatarGrid({
  members,
  size = 36,
  className = "",
}: {
  /** 群成员（不含通用助手；助手由组件固定在首位） */
  members: readonly GridMember[];
  /** 整体边长（px） */
  size?: number;
  className?: string;
}) {
  const items: AvatarItem[] = [
    {
      key: "__assistant__",
      name: GROUP_ASSISTANT.name,
      avatar: claudeAvatarUrl,
    },
    ...members.map((member) => ({
      key: member.id,
      name: member.name,
      avatar: member.avatar,
    })),
  ];

  const total = items.length;
  const cols = total <= 1 ? 1 : total <= 4 ? 2 : 3;
  const capacity = cols === 1 ? 1 : cols === 2 ? 4 : 9;
  const overflow = total > capacity;
  const shown = overflow ? items.slice(0, capacity - 1) : items;
  const cellCount = shown.length + (overflow ? 1 : 0);
  const rows = Math.max(1, Math.ceil(cellCount / cols));
  const overflowCount = total - shown.length;

  const gap = 1;
  const cellWidth = (size - gap * (cols - 1)) / cols;
  const rowHeight = (size - gap * (rows - 1)) / rows;
  const fontSize = Math.max(7, Math.round(cellWidth * 0.46));
  const iconSize = Math.max(6, Math.round(cellWidth * 0.5));
  const overflowFontSize = Math.max(7, Math.round(cellWidth * 0.42));

  const cells: { key: string; node: ReactNode }[] = shown.map((item) => ({
    key: item.key,
    node: <Cell item={item} fontSize={fontSize} iconSize={iconSize} />,
  }));
  if (overflow) {
    cells.push({
      key: "__overflow__",
      node: (
        <span
          style={{ fontSize: overflowFontSize }}
          className="font-medium tabular-nums text-text-muted"
        >
          +{overflowCount}
        </span>
      ),
    });
  }
  const rowChunks: (typeof cells)[] = [];
  for (let i = 0; i < cells.length; i += cols) {
    rowChunks.push(cells.slice(i, i + cols));
  }

  const style: CSSProperties = {
    width: size,
    height: size,
    borderRadius: Math.max(6, Math.round(size * 0.27)),
    gap,
  };

  return (
    <span
      aria-hidden
      data-slot="group-avatar-grid"
      style={style}
      className={`flex shrink-0 flex-col overflow-hidden bg-border ring-1 ring-border/60 ${className}`.trim()}
    >
      {rowChunks.map((row, rowIndex) => (
        <span
          key={rowIndex}
          style={{ gap, height: rowHeight }}
          className="flex min-h-0 justify-center"
        >
          {row.map((cell) => (
            <span
              key={cell.key}
              style={{ width: cellWidth }}
              className="flex min-h-0 min-w-0 shrink-0 items-center justify-center overflow-hidden bg-surface-2"
            >
              {cell.node}
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}
