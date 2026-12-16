/**
 * 列表右键菜单的「置顶 / 上移 / 下移」三项。
 *
 * 工作区（工作区页 / 工作流页）、提示词、知识库的排序菜单统一走这里，
 * 图标、文案与首尾禁用态只保留一份实现，避免各页面逐步漂移。
 */

import { ArrowDown, ArrowUp, ArrowUpToLine } from "lucide-react";
import { MenuItem } from "./Menu";
import { useT } from "../../i18n";

export type SortTarget = "top" | "up" | "down";

export function SortMenuItems({
  index,
  count,
  onMove,
}: {
  /** 当前条目在列表中的下标；-1 表示已不存在 */
  index: number;
  /** 列表条目总数（决定「下移」在末项时禁用） */
  count: number;
  onMove: (target: SortTarget) => void;
}) {
  const t = useT();
  return (
    <>
      <MenuItem
        icon={ArrowUpToLine}
        label={t("sort.top")}
        disabled={index <= 0}
        onClick={() => onMove("top")}
      />
      <MenuItem
        icon={ArrowUp}
        label={t("sort.up")}
        disabled={index <= 0}
        onClick={() => onMove("up")}
      />
      <MenuItem
        icon={ArrowDown}
        label={t("sort.down")}
        disabled={index < 0 || index >= count - 1}
        onClick={() => onMove("down")}
      />
    </>
  );
}
