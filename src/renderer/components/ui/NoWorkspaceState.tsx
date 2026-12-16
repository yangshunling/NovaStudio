/**
 * 没有工作区时的统一空态
 *
 * 工作流等依赖工作区的页面共用同一套样式与操作入口，
 * 避免各页面自行实现导致视觉与文案漂移。
 */

import { Folder, FolderKanban } from "lucide-react";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";
import { useT } from "../../i18n";

export function NoWorkspaceState({
  description,
  onManage,
}: {
  description: string;
  onManage: () => void;
}) {
  const t = useT();
  return (
    <EmptyState
      icon={<Folder />}
      title={t("shell.noWorkspace.title")}
      description={description}
      action={
        <Button
          variant="primary"
          icon={<FolderKanban className="h-4 w-4" />}
          onClick={onManage}
        >
          {t("shell.action.goManageWorkspaces")}
        </Button>
      }
    />
  );
}
