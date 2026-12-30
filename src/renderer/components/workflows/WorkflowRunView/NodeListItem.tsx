import { memo } from "react";
import { Elapsed } from "../../ui/Elapsed";
import { Spinner } from "../../ui/Spinner";
import { NODE_STATUS } from "../../../lib/workflow/status";
import type { WorkflowNodeRun } from "@shared/types";
import { useT } from "../../../i18n";

// ============================================================================
// 左侧节点项
// ============================================================================

export const NodeListItem = memo(function NodeListItem({
  node,
  active,
  onPick,
}: {
  node: WorkflowNodeRun;
  active: boolean;
  onPick: (id: string) => void;
}) {
  const t = useT();
  const meta = NODE_STATUS[node.status];
  const Icon = meta.icon;
  const spinning = node.status === "running" || node.status === "retrying";

  return (
    <button
      type="button"
      onClick={() => onPick(node.id)}
      className={`ui-clickable flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
        active
          ? "bg-selected text-text"
          : "text-text-secondary hover:bg-surface-hover hover:text-text"
      }`}
    >
      {spinning ? (
        <Spinner className={`mt-0.5 h-4 w-4 shrink-0 ${meta.className}`} />
      ) : (
        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${meta.className}`} />
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate ui-type-item font-medium">{node.nodeName}</span>
          <span className={`shrink-0 ui-type-sub ${meta.className}`}>
                     {t(meta.labelKey)}
          </span>
        </span>
        <span className="mt-0.5 block truncate ui-type-note text-text-muted">
          {node.employeeName ?? t("workflows.runView.genericAssistant")}
          {node.attempt > 1
            ? ` · ${t("workflows.runView.attemptShort", {
                attempt: node.attempt,
              })}`
            : ""}{" "}
          ·{" "}
          <Elapsed startedAt={node.startedAt} finishedAt={node.finishedAt} />
        </span>
      </span>
    </button>
  );
});
