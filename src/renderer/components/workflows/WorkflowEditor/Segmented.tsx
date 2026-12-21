import type { LucideIcon } from "lucide-react";

// ============================================================================
// 分段选择器（策略 / 门禁共用）
// ============================================================================

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: ReadonlyArray<{ value: T; label: string; icon: LucideIcon }>;
  onChange: (value: T) => void;
}) {
  return (
    <div
      className="grid gap-1 rounded-xl bg-surface-hover p-1"
      style={{
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
      }}
    >
      {options.map((option) => {
        const Icon = option.icon;
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={active}
            className={`ui-press flex items-center justify-center gap-1.5 rounded-md px-2 py-2 ui-type-body font-medium transition-colors ${
              active
                ? "bg-surface text-text"
                : "text-text-muted hover:bg-surface/60 hover:text-text"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export { Segmented };
