export function VersionTile({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-input-bg px-3 py-2.5">
      <div className="ui-type-sub text-text-muted">{label}</div>
      <div className="mt-0.5 truncate ui-type-code font-medium tabular-nums text-text">
        {value}
      </div>
    </div>
  );
}
