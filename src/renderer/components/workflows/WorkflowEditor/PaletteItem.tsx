import { Plus } from "lucide-react";
import type { ReactNode } from "react";

// ============================================================================
// 左侧节点面板项
// ============================================================================

function PaletteItem({
  icon,
  title,
  description,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="ui-press group flex w-full items-center gap-3 rounded-lg border border-border bg-surface-2/40 px-3 py-2 text-left transition-colors hover:border-border-strong hover:bg-surface-2"
    >
      <span className="grid h-8 w-8 shrink-0 place-items-center text-text-muted">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block ui-type-item font-medium text-text">{title}</span>
        <span className="block truncate ui-type-note text-text-muted">
          {description}
        </span>
      </span>
      <Plus className="h-4 w-4 shrink-0 text-text-muted opacity-0 transition-opacity group-hover:opacity-100" />
    </button>
  );
}

export { PaletteItem };
