import { Terminal } from "lucide-react";
import { EmptyState } from "../../ui/EmptyState";
import { useT } from "../../../i18n";

export function EmptyAgent() {
  const t = useT();
  return (
    <EmptyState
      size="compact"
      icon={<Terminal />}
      title={t("agents.emptyAgent.title")}
      description={t("agents.emptyAgent.desc")}
    />
  );
}
