/**
 * 群头部操作区：群设置
 *
 * 成员头像与人数已由页头标题区展示，这里只保留「群设置」入口，
 * 不再重复放一个头像胶囊。成员增删与清空聊天历史统一收在群设置弹窗里。
 */

import { useState } from "react";
import { Settings } from "lucide-react";
import type { GroupSummary } from "@shared/types";
import { useT } from "../../i18n";
import { IconButton } from "../ui/IconButton";
import { GroupSettingsDialog } from "./GroupSettingsDialog";

export function GroupHeaderActions({ group }: { group: GroupSummary }) {
  const t = useT();
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <>
      <IconButton
        icon={<Settings className="h-4 w-4" />}
        label={t("groups.settings.title")}
        size="icon"
        onClick={() => setSettingsOpen(true)}
      />
      {/* Dialog 由 Radix 自动 Portal 到 body，不受页头 backdrop-filter 的包含块影响 */}
      <GroupSettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        group={group}
      />
    </>
  );
}
