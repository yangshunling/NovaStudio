/** 工作流列表空态 */
import { Workflow as WorkflowIcon } from "lucide-react";
import { useT } from "../../i18n";
import { EmptyState } from "../ui/EmptyState";

export function EmptyWorkflows() {
  const t = useT();
  return (
    <EmptyState
      hue="blue"
      icon={<WorkflowIcon />}
      title={t("workflows.list.emptyTitle")}
      description={t("workflows.list.emptyDesc")}
    />
  );
}
