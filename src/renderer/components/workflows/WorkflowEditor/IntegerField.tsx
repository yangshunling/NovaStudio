import { useEffect, useState } from "react";
import { useT } from "../../../i18n";
import { COMPACT_INPUT_CLASS } from "./constants";

// ============================================================================
// 整数输入：越界 / 非整数就地提示，不静默钳制
// ============================================================================

function IntegerField({
  id,
  value,
  min,
  max,
  suffix,
  onChange,
}: {
  id: string;
  value: number;
  min: number;
  max: number;
  suffix: string;
  onChange: (value: number) => void;
}) {
  const t = useT();
  const [text, setText] = useState(String(value));
  const [error, setError] = useState<string | null>(null);

  // 外部值变化（撤销 / 切换节点）时同步输入框
  useEffect(() => {
    setText(String(value));
    setError(null);
  }, [value]);

  const handleChange = (raw: string) => {
    setText(raw);
    if (raw.trim() === "") {
      setError(t("workflows.editor.integer.rangeInt", { min, max }));
      return;
    }
    const num = Number(raw);
    if (!Number.isFinite(num) || !Number.isInteger(num)) {
      setError(t("workflows.editor.integer.integer"));
      return;
    }
    if (num < min || num > max) {
      setError(t("workflows.editor.integer.outOfRange", { min, max }));
      return;
    }
    setError(null);
    onChange(num);
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-1.5">
        <input
          id={id}
          type="number"
          min={min}
          max={max}
          value={text}
          aria-invalid={error ? true : undefined}
          onChange={(event) => handleChange(event.target.value)}
          className={`${COMPACT_INPUT_CLASS} w-16 shrink-0 ${
            error ? "border-error" : ""
          }`}
        />
        <span className="ui-type-note text-text-muted">{suffix}</span>
      </div>
      {error && (
        <span className="ui-type-sub text-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export { IntegerField };
