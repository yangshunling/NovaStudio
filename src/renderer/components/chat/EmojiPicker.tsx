/**
 * 表情选择器 — 数字团队群聊输入框的表情面板
 *
 * 分类浏览 + 关键词搜索；点击表情把 Unicode 字符插入输入框光标处。
 * 图标全部来自本地 Fluent Emoji Color 资源，不走网络。
 */

import { Tabs } from "radix-ui";
import { useMemo, useRef, useState } from "react";
import { cn } from "../../lib/cn";
import { SearchInput } from "../ui/SearchInput";
import { FLOATING_PANEL_CLASS } from "../ui/floatingStyles";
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
    <Tabs.Root
      value={category}
      onValueChange={(next) => selectCategory(next as EmojiCategoryId)}
      className={cn(
        FLOATING_PANEL_CLASS,
        "flex w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden",
        className,
      )}
    >
      {/* 搜索框：打开面板即聚焦，直接键入中文名 / 英文关键词筛选 */}
      <div className="p-2 pb-1.5">
        <SearchInput
          autoFocus
          widthClass="w-full"
          value={query}
          onChange={(next) => {
            setQuery(next);
            resetScroll();
          }}
          onKeyDown={(event) => {
            // 中文输入法选词的回车不能当选中第一个表情
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Enter" && entries.length > 0) {
              event.preventDefault();
              onPick(entries[0].char);
            }
          }}
          placeholder={t("chat.emoji.searchPlaceholder")}
        />
      </div>

      {/* 表情网格：固定八列，一次只渲染当前分类 / 搜索结果 */}
      <Tabs.Content value={category} className="outline-none">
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
                  className="ui-press flex h-9 w-9 items-center justify-center rounded-md transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none"
                >
                  {url ? (
                    <img
                      src={url}
                      alt=""
                      draggable={false}
                      className="h-6 w-6 object-contain"
                    />
                  ) : (
                    <span className="ui-type-title leading-none">{entry.char}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
      </Tabs.Content>

      {/* 分类栏（Radix Tabs：方向键切换、roving focus 由库负责） */}
      <Tabs.List
        aria-label={t("chat.emoji.title")}
        className="flex items-center gap-0.5 border-t border-border/60 bg-surface-2/40 px-2 py-1.5"
      >
        {CATEGORY_ICONS.map((item) => {
          const label = t(categoryLabelKey(item.id));
          return (
            <Tabs.Trigger
              key={item.id}
              value={item.id}
              title={label}
              aria-label={label}
              className="ui-press flex h-8 flex-1 items-center justify-center rounded-md text-text-muted outline-none transition-colors hover:bg-surface-hover hover:text-text data-[state=active]:bg-surface data-[state=active]:text-text data-[state=active]:shadow-[var(--c-shadow-sm)]"
            >
              {item.url ? (
                <img
                  src={item.url}
                  alt=""
                  draggable={false}
                  className="h-[18px] w-[18px] object-contain"
                />
              ) : (
                <span className="ui-type-body leading-none">{item.icon}</span>
              )}
            </Tabs.Trigger>
          );
        })}
      </Tabs.List>
    </Tabs.Root>
  );
}
