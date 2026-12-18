import { Check, PauseCircle, Pencil, X } from "lucide-react";
import { Button } from "../../ui/Button";
import type { WorkflowNodeRun } from "@shared/types";
import { useT } from "../../../i18n";

export function AwaitingApprovals({
  awaitingNodes,
  selectedNodeRunId,
  approvalNotes,
  decidingActions,
  remainingRevisions,
  onNoteChange,
  onViewFull,
  onDecide,
  onReject,
}: {
  awaitingNodes: WorkflowNodeRun[];
  selectedNodeRunId: string | null;
  approvalNotes: Record<string, string>;
  decidingActions: Record<string, "approve" | "reject" | "revise">;
  remainingRevisions: (target: WorkflowNodeRun) => number;
  onNoteChange: (nodeId: string, value: string) => void;
  onViewFull: (nodeId: string) => void;
  onDecide: (
    target: WorkflowNodeRun,
    action: "approve" | "reject" | "revise",
  ) => void;
  onReject: (target: WorkflowNodeRun) => void;
}) {
  const t = useT();

  return (
    <>
      {awaitingNodes.map((awaitingNode) => {
        const note = approvalNotes[awaitingNode.id] ?? "";
        const pendingAction = decidingActions[awaitingNode.id];
        const isSelected = awaitingNode.id === selectedNodeRunId;
        return (
          <section
            key={awaitingNode.id}
            className={`mb-4 rounded-xl border p-4 transition-colors ${
              isSelected
                ? "border-accent bg-accent-soft/40"
                : "border-accent/40 bg-accent-soft/30"
            }`}
          >
            <div className="flex items-center gap-2">
              <PauseCircle className="h-4 w-4 shrink-0 text-accent" />
              <p className="ui-type-item font-medium text-text">
                {t("workflows.runView.awaitingTitle", {
                  name: awaitingNode.nodeName,
                })}
              </p>
              <span className="ui-type-sub text-text-secondary">
                {awaitingNode.employeeName ??
                  t("workflows.runView.genericAssistant")}
              </span>
            </div>
            <p className="mt-2 ui-type-note text-text-secondary">
              {t("workflows.runView.awaitingDesc", {
                remaining: remainingRevisions(awaitingNode),
              })}
            </p>
            {awaitingNode.outputSummary && (
              <pre className="mt-3 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg bg-surface/60 p-3 ui-type-body text-text">
                {awaitingNode.outputSummary}
              </pre>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              <button
                type="button"
                onClick={() => onViewFull(awaitingNode.id)}
                className="ui-type-sub text-accent underline decoration-dotted underline-offset-2 hover:decoration-solid"
                title={t("workflows.runView.viewFullTitle")}
              >
                {t("workflows.runView.viewFull")}
                {awaitingNode.outputPath
                  ? t("workflows.runView.viewFullSuffix", {
                      name: awaitingNode.nodeName,
                    })
                  : ""}
              </button>
              {!isSelected && (
                <span className="ui-type-sub text-text-muted">
                  {t("workflows.runView.otherNodeSelected")}
                </span>
              )}
            </div>
            <textarea
              value={note}
              onChange={(event) =>
                onNoteChange(awaitingNode.id, event.target.value)
              }
              rows={2}
              placeholder={t("workflows.runView.reviewNotePlaceholder")}
              className="ui-ring mt-3 w-full resize-none rounded-lg bg-surface/60 px-3 py-2 ui-type-note text-text placeholder-text-muted outline-none"
            />
            <div className="mt-3 flex items-center justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                className="rounded-full"
                icon={<X className="h-4 w-4" />}
                onClick={() => onReject(awaitingNode)}
                disabled={Boolean(pendingAction)}
                loading={pendingAction === "reject"}
              >
                {t("workflows.runView.reject")}
              </Button>
              {remainingRevisions(awaitingNode) > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="rounded-full"
                  icon={<Pencil className="h-4 w-4" />}
                  onClick={() => onDecide(awaitingNode, "revise")}
                  disabled={Boolean(pendingAction) || !note.trim()}
                  loading={pendingAction === "revise"}
                  title={
                    note.trim()
                      ? t("workflows.runView.reviseEnabledTitle")
                      : t("workflows.runView.reviseDisabledTitle")
                  }
                >
                  {t("workflows.runView.revise")}
                </Button>
              )}
              <Button
                variant="primary"
                size="sm"
                className="rounded-full"
                icon={<Check className="h-4 w-4" />}
                onClick={() => onDecide(awaitingNode, "approve")}
                disabled={Boolean(pendingAction)}
                loading={pendingAction === "approve"}
              >
                {t("workflows.runView.approve")}
              </Button>
            </div>
          </section>
        );
      })}
    </>
  );
}
