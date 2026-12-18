import { memo } from "react";
import {
  FolderKanban,
  MessageSquareText,
  MoreHorizontal,
  Pencil,
  Pin,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import type { MemoryItem, MemoryScopeKind } from "@shared/types";
import type { TFunction } from "../../../i18n";
import { IconButton } from "../../ui/IconButton";
import { Tooltip } from "../../ui/Tooltip";
import { formatAssetTime } from "../../asset/AssetUi";
import { KIND_ICONS, SCOPE_TONES, kindLabelFor, sourceLabel } from "./shared";

interface MemoryCardProps {
  item: MemoryItem;
  scopeKind: MemoryScopeKind;
  scopeName?: string;
  scopeHint?: string;
  t: TFunction;
  locale: string;
  /** 从总览定位过来时短暂高亮 */
  highlighted?: boolean;
  onPin: (item: MemoryItem) => void;
  onEdit: (item: MemoryItem) => void;
  onDelete: (item: MemoryItem) => void;
}

/**
 * 单条记忆卡片。
 * memo 化 + 稳定的回调引用，搜索输入 / 切换筛选时未变化的卡片跳过重渲染；
 * content-visibility 让离屏卡片跳过布局与绘制，列表增长后依然顺滑。
 */
export const MemoryCard = memo(function MemoryCard({
  item,
  scopeKind,
  scopeName,
  scopeHint,
  t,
  locale,
  highlighted = false,
  onPin,
  onEdit,
  onDelete,
}: MemoryCardProps) {
  const KindIcon = KIND_ICONS[item.kind] ?? MoreHorizontal;
  const showScopeBadge =
    (scopeKind === "project" || scopeKind === "employee") && scopeName;
  const ScopeIcon = scopeKind === "employee" ? User : FolderKanban;
  const scopeTone =
    scopeKind === "project" || scopeKind === "employee"
      ? SCOPE_TONES[scopeKind]
      : null;

  return (
    <article
      data-memory-id={item.id}
      className={`relative min-w-0 rounded-xl border py-3.5 pl-[18px] pr-4 transition-colors [content-visibility:auto] [contain-intrinsic-size:auto_84px] ${
        item.pinned
          ? "border-accent/40 bg-gradient-to-r from-accent/10 via-accent/[0.04] to-surface-2 hover:border-accent/60"
          : "border-border bg-surface-2 hover:border-border-strong"
      } ${highlighted ? "ring-2 ring-accent/50" : ""}`}
    >
      {item.pinned && (
        <span
          aria-hidden
          className="absolute bottom-2.5 left-0 top-2.5 w-[3px] rounded-full bg-accent shadow-[0_0_10px_var(--c-accent-soft)]"
        />
      )}
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p
            title={item.content}
            className="line-clamp-2 break-words ui-type-body text-text"
          >
            {item.content}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 ui-type-note text-text-muted">
            {showScopeBadge && (
              <Tooltip content={scopeHint || scopeName || ""}>
                <span
                  tabIndex={0}
                  aria-label={scopeHint || scopeName || ""}
                  className={`inline-flex max-w-[200px] items-center gap-1 rounded-md border px-1.5 py-0.5 ui-type-sub ${
                    scopeTone?.badge ?? ""
                  }`}
                >
                  <ScopeIcon className="h-3 w-3 shrink-0" />
                  <span className="truncate">{scopeName}</span>
                </span>
              </Tooltip>
            )}
            <span className="inline-flex max-w-[200px] items-center gap-1 rounded-md border border-border bg-surface px-1.5 py-0.5 ui-type-sub text-text-secondary">
              <KindIcon className="h-3 w-3 shrink-0" />
              <span className="truncate">
                {kindLabelFor(t, scopeKind, item.kind)}
              </span>
            </span>
            {item.pinned && (
              <span className="inline-flex items-center gap-1 rounded-md border border-accent/30 bg-accent-soft px-1.5 py-0.5 ui-type-sub font-medium text-accent">
                <Pin className="h-3 w-3" />
                {t("memory.card.pinned")}
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              {item.source !== "manual" && <Sparkles className="h-3 w-3" />}
              {sourceLabel(t, item.source)}
            </span>
            <Tooltip
              content={t("memory.card.importanceAria", {
                level: item.importance,
              })}
            >
              <span
                tabIndex={0}
                aria-label={t("memory.card.importanceAria", {
                  level: item.importance,
                })}
                className="inline-flex items-center gap-1 rounded-sm"
              >
                <span
                  aria-hidden
                  className="inline-flex items-center gap-0.5"
                >
                  {[1, 2, 3, 4, 5].map((level) => (
                    <span
                      key={level}
                      aria-hidden
                      className={`h-1.5 w-3 rounded-full ${
                        level <= item.importance
                          ? "bg-accent/70"
                          : "bg-surface-3"
                      }`}
                    />
                  ))}
                </span>
                <span className="tabular-nums">{item.importance}</span>
              </span>
            </Tooltip>
            <span>
              {t("memory.card.updatedAt", {
                time: formatAssetTime(item.updatedAt, locale),
              })}
            </span>
            {item.sourceSessionTitle && (
              <Tooltip
                content={t("memory.card.fromSession", {
                  title: item.sourceSessionTitle,
                })}
              >
                <span
                  tabIndex={0}
                  aria-label={t("memory.card.fromSession", {
                    title: item.sourceSessionTitle,
                  })}
                  className="inline-flex min-w-0 max-w-[220px] items-center gap-1 rounded-sm"
                >
                  <MessageSquareText className="h-3 w-3 shrink-0" />
                  <span className="truncate">{item.sourceSessionTitle}</span>
                </span>
              </Tooltip>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <IconButton
            icon={<Pin className="h-3.5 w-3.5" />}
            label={
              item.pinned ? t("memory.action.unpin") : t("memory.action.pin")
            }
            size="xs"
            tone={item.pinned ? "accent" : "muted"}
            className={
              item.pinned ? "border border-accent/30 bg-accent-soft" : ""
            }
            onClick={() => onPin(item)}
          />
          <IconButton
            icon={<Pencil className="h-3.5 w-3.5" />}
            label={t("memory.action.edit")}
            size="xs"
            tone="muted"
            onClick={() => onEdit(item)}
          />
          <IconButton
            icon={<Trash2 className="h-3.5 w-3.5" />}
            label={t("memory.action.delete")}
            size="xs"
            tone="danger"
            onClick={() => onDelete(item)}
          />
        </div>
      </div>
    </article>
  );
});
