/**
 * 群头部操作区：成员头像堆叠（打开群设置）、群设置
 *
 * 成员增删与清空聊天历史统一收在群设置弹窗里，头部不再单独放加人入口。
 */

import { useState } from "react";
import { createPortal } from "react-dom";
import { Settings } from "lucide-react";
import type { GroupSummary } from "@shared/types";
import { useT } from "../../i18n";
import { IconButton } from "../ui/IconButton";
import { Tooltip } from "../ui/Tooltip";
import { GroupAvatarStack } from "./GroupAvatarStack";
import { GroupSettingsDialog } from "./GroupSettingsDialog";

export function GroupHeaderActions({ group }: { group: GroupSummary }) {
  const t = useT();
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <>
      <Tooltip content={t("groups.members.manage")}>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          aria-label={t("groups.members.manage")}
          className="ui-btn-round flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2 ui-type-sub text-text-secondary transition-colors hover:bg-surface-hover hover:text-text"
        >
          <GroupAvatarStack members={group.members} size={20} max={3} />
          <span className="tabular-nums">{group.members.length + 1}</span>
        </button>
      </Tooltip>
      <IconButton
        icon={<Settings className="h-4 w-4" />}
        label={t("groups.settings.title")}
        size="icon"
        onClick={() => setSettingsOpen(true)}
      />
      {/* 页头带 backdrop-filter，会成为 fixed 子元素的包含块；弹窗挂到 body */}
      {createPortal(
        <GroupSettingsDialog
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          group={group}
        />,
        document.body,
      )}
    </>
  );
}
