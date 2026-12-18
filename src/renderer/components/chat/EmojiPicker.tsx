/**
 * 表情选择器 — 数字团队群聊输入框的表情面板
 *
 * 分类浏览 + 关键词搜索；点击表情把 Unicode 字符插入输入框光标处。
 * 图标全部来自本地 Fluent Emoji Color 资源，不走网络。
 */

import { useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import {
  EMOJI_CATEGORIES,
  type EmojiCategoryId,
  type EmojiEntry,
} from "../../lib/emoji-catalog";
import { emojisInCategory, findEmoji, searchEmoji } from "../../lib/emoji";
import { emojiAssetUrl } from "../../lib/emoji-assets";
import { useT } from "../../i18n";
import type { TranslationKey } from "@shared/i18n";

function categoryLabelKey(id: EmojiCategoryId): TranslationKey {
  return `chat.emoji.category.${id}` as TranslationKey;
}

const CATEGORY_ICONS = EMOJI_CATEGORIES.map((category) => {
  const entry = findEmoji(category.icon);
  return {
    id: category.id,
    icon: category.icon,
    url: entry ? emojiAssetUrl(entry.file) : undefined,
  };
});

export function EmojiPicker({
  onPick,
  className = "",
}: {
  onPick: (emoji: string) => void;
  className?: string;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<EmojiCategoryId>(
    EMOJI_CATEGORIES[0].id,
  );
  const gridRef = useRef<HTMLDivElement>(null);

  const searching = query.trim().length > 0;
  const entries = useMemo<readonly EmojiEntry[]>(
    () => (searching ? searchEmoji(query) : emojisInCategory(category)),
    [searching, query, category],
  );

  const resetScroll = () => {
    requestAnimationFrame(() => {
      if (gridRef.current) gridRef.current.scrollTop = 0;
    });
  };

  const selectCategory = (id: EmojiCategoryId) => {
    setCategory(id);
    setQuery("");
    resetScroll();
  };

  return (
    <div
      className={`ui-dropdown-in ui-ring flex w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl bg-surface ${className}`}
      style={{ boxShadow: "var(--c-shadow)" }}
    >
      {/* 搜索框：打开面板即聚焦，直接键入中文名 / 英文关键词筛选 */}
      <div className="border-b border-border/60 p-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              resetScroll();
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && entries.length > 0) {
                event.preventDefault();
                onPick(entries[0].char);
              }
            }}
            placeholder={t("chat.emoji.searchPlaceholder")}
            aria-label={t("chat.emoji.searchPlaceholder")}
            className="w-full rounded-md border border-border/60 bg-surface-2/60 py-1.5 pl-8 pr-2 ui-type-note text-text outline-none placeholder-text-muted transition-colors focus:border-accent/50"
          />
        </div>
      </div>

      {/* 表情网格：固定八列，一次只渲染当前分类 / 搜索结果 */}
      <div
        ref={gridRef}
        className="max-h-64 min-h-[9.5rem] overflow-y-auto p-2"
      >
        {entries.length === 0 ? (
          <div className="flex h-[7.5rem] items-center justify-center ui-type-note text-text-muted">
            {t("chat.emoji.empty")}
          </div>
        ) : (
          <div className="grid grid-cols-8 gap-0.5">
            {entries.map((entry) => {
              const url = emojiAssetUrl(entry.file);
              return (
                <button
                  key={entry.key}
                  type="button"
                  title={entry.name}
                  aria-label={entry.name}
                  onClick={() => onPick(entry.char)}
                  className="flex h-9 w-9 items-center justify-center rounded-md transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none"
                >
                  {url ? (
                    <img
                      src={url}
                      alt=""
                      draggable={false}
                      className="h-6 w-6 object-contain"
                    />
                  ) : (
                    <span className="text-lg leading-none">{entry.char}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 分类栏 */}
      <div
        role="tablist"
        aria-label={t("chat.emoji.title")}
        className="flex items-center gap-0.5 border-t border-border/60 bg-surface-2/40 px-2 py-1.5"
      >
        {CATEGORY_ICONS.map((item) => {
          const active = item.id === category;
          const label = t(categoryLabelKey(item.id));
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              title={label}
              aria-label={label}
              onClick={() => selectCategory(item.id)}
              className={`flex h-8 flex-1 items-center justify-center rounded-md transition-colors ${
                active
                  ? "bg-surface text-text shadow-[var(--c-shadow-sm)]"
                  : "text-text-muted hover:bg-surface-hover hover:text-text"
              }`}
            >
              {item.url ? (
                <img
                  src={item.url}
                  alt=""
                  draggable={false}
                  className="h-[18px] w-[18px] object-contain"
                />
              ) : (
                <span className="text-base leading-none">{item.icon}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
