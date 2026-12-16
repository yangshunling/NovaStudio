/**
 * 标签输入
 *
 * 已选标签以 chip 展示；回车 / 中英文逗号确认，退格删除最后一个。
 * 下方列出已有标签供点选，避免同一件事写出「工作 / 工作 」两种标签。
 */

import { useState } from "react";
import { X } from "lucide-react";
import { useT } from "../../i18n";

interface TagInputProps {
  value: string[];
  onChange: (tags: string[]) => void;
  /** 已有标签，用于快速补全 */
  suggestions?: string[];
  placeholder?: string;
  max?: number;
}

/** 统一标签清洗规则：去掉 # 前缀与首尾空白，按逗号拆分 */
function normalizeTagText(raw: string): string[] {
  return raw
    .split(/[,，]/)
    .map((part) => part.trim().replace(/^#+/, "").trim())
    .filter(Boolean);
}

export function TagInput({
  value,
  onChange,
  suggestions = [],
   placeholder,
  max = 8,
}: TagInputProps) {
  const t = useT();
  const [draft, setDraft] = useState("");

  const add = (raw: string) => {
    const pieces = normalizeTagText(raw);
    if (pieces.length === 0) return;
    const next = [...value];
    for (const tag of pieces) {
      if (next.length >= max) break;
      if (next.some((item) => item.toLowerCase() === tag.toLowerCase())) {
        continue;
      }
      next.push(tag);
    }
    onChange(next);
    setDraft("");
  };

  const remove = (tag: string) => {
    onChange(value.filter((item) => item !== tag));
  };

  const selectedKeys = new Set(value.map((tag) => tag.toLowerCase()));
  const available = suggestions
    .filter((tag) => !selectedKeys.has(tag.toLowerCase()))
    .slice(0, 12);

  const atLimit = value.length >= max;

  return (
    <div className="ui-ring rounded-lg bg-input-bg p-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {value.map((tag) => (
          <span
            key={tag}
            className="flex items-center gap-1 rounded-md border border-accent/25 px-1.5 py-0.5 ui-type-note text-accent"
          >
            #{tag}
            <button
              type="button"
              onClick={() => remove(tag)}
              title={t("todos.tags.remove", { tag })}
              className="rounded-sm p-0.5 transition-colors hover:bg-surface-hover"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          value={draft}
          disabled={atLimit}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => add(draft)}
          onKeyDown={(event) => {
            // 中文输入法选词时回车不能当作确认
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Enter" || event.key === "," || event.key === "，") {
              event.preventDefault();
              add(draft);
              return;
            }
            if (event.key === "Backspace" && !draft && value.length > 0) {
              remove(value[value.length - 1]);
            }
          }}
          placeholder={atLimit ? t("todos.tags.max", { max }) : placeholder ?? t("todos.tags.placeholder")}
          className="min-w-[120px] flex-1 bg-transparent px-0.5 py-0.5 ui-type-body text-text outline-none placeholder-text-muted disabled:cursor-not-allowed"
        />
      </div>

      {available.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-border pt-2">
          <span className="ui-type-sub text-text-muted">{t("todos.tags.existing")}</span>
          {available.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => add(tag)}
              className="rounded-md border border-border px-1.5 py-0.5 ui-type-sub text-text-secondary transition-colors hover:bg-surface-hover hover:text-text"
            >
              #{tag}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
