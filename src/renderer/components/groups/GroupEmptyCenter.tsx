/**
 * 数字团队页的空态：还没有任何群时占据中间对话区
 */

import { useState } from "react";
import { Plus, Users } from "lucide-react";
import { useT } from "../../i18n";
import { EmptyState } from "../ui/EmptyState";
import { Button } from "../ui/Button";
import { GroupCreateDialog } from "./GroupCreateDialog";

export function GroupEmptyCenter() {
  const t = useT();
  const [createOpen, setCreateOpen] = useState(false);
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center p-6">
      <EmptyState
        icon={<Users />}
        title={t("groups.list.emptyTitle")}
        description={t("groups.center.emptyDescription")}
        action={
          <Button
            variant="primary"
            icon={<Plus className="h-4 w-4" />}
            onClick={() => setCreateOpen(true)}
          >
            {t("groups.create.title")}
          </Button>
        }
      />
      <GroupCreateDialog open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}
