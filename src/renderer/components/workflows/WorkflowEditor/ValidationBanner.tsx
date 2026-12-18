import { AlertTriangle, Info } from "lucide-react";
import { useState } from "react";
import { useT } from "../../../i18n";

// ============================================================================
// 校验提示条
// ============================================================================

function ValidationBanner({
  issues,
  warnings,
  locateIssue,
  onLocate,
}: {
  issues: string[];
  warnings: string[];
  locateIssue?: (issue: string) => string | null;
  onLocate?: (nodeId: string) => void;
}) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  if (issues.length === 0 && warnings.length === 0) return null;

  const hasErrors = issues.length > 0;
  return (
    <section
      className={`shrink-0 border-b border-border px-4 py-2 ${
        hasErrors ? "bg-error-bg" : "bg-surface-2/40"
      }`}
    >
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        className="flex w-full items-center gap-2 text-left"
      >
        {hasErrors ? (
          <AlertTriangle className="h-4 w-4 shrink-0 text-error" />
        ) : (
          <Info className="h-4 w-4 shrink-0 text-text-muted" />
        )}
        <span
          className={`min-w-0 flex-1 truncate ui-type-label ${
            hasErrors ? "text-error" : "text-text-secondary"
          }`}
        >
          {hasErrors
            ? t("workflows.editor.validation.issues", { count: issues.length })
            : t("workflows.editor.validation.warnings", {
                count: warnings.length,
              })}
          {hasErrors && warnings.length > 0
            ? t("workflows.editor.validation.extraWarnings", {
                count: warnings.length,
              })
            : ""}
        </span>
        <span className="shrink-0 ui-type-sub text-text-muted">
          {expanded
            ? t("workflows.editor.validation.collapse")
            : t("workflows.editor.validation.expand")}
        </span>
      </button>

      {expanded && (
        <ul className="mt-2 max-h-40 list-disc space-y-1 overflow-y-auto pl-9 ui-type-note">
          {issues.map((issue, index) => {
            const targetId = locateIssue?.(issue) ?? null;
            return (
              <li key={`issue-${index}`} className="text-error">
                {targetId && onLocate ? (
                  <button
                    type="button"
                    onClick={() => onLocate(targetId)}
                    title={t("workflows.editor.validation.locateTitle")}
                    className="text-left underline decoration-dotted underline-offset-2 hover:decoration-solid"
                  >
                    {issue}
                    <span className="ml-1.5 shrink-0 ui-type-sub opacity-80">
                      {t("workflows.editor.validation.locate")}
                    </span>
                  </button>
                ) : (
                  issue
                )}
              </li>
            );
          })}
          {warnings.map((warning, index) => {
            const targetId = locateIssue?.(warning) ?? null;
            return (
              <li key={`warning-${index}`} className="text-text-muted">
                {targetId && onLocate ? (
                  <button
                    type="button"
                    onClick={() => onLocate(targetId)}
                    title={t("workflows.editor.validation.locateTitle")}
                    className="text-left underline decoration-dotted underline-offset-2 hover:decoration-solid"
                  >
                    {warning}
                  </button>
                ) : (
                  warning
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export { ValidationBanner };
