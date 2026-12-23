import {
  Brain,
  ChevronRight,
  FolderKanban,
  Pin,
  Plus,
  Sparkles,
  User,
  type LucideIcon,
} from "lucide-react";
import type {
  DigitalEmployee,
  MemoryScopeKind,
  MemoryScopeStat,
  Project,
} from "@shared/types";
import type { TFunction } from "../../../i18n";
import { Button } from "../../ui/Button";
import { EmptyState } from "../../ui/EmptyState";
import { Pill } from "../../ui/Pill";
import {
  ACCENT_CARD_BASE,
  AccentCardDecor,
  AccentIconTile,
} from "../../ui/AccentSurface";
import { formatAssetTime } from "../../asset/AssetUi";
import {
  SCOPE_HUES,
  SCOPE_ICONS,
  SCOPE_TONES,
  kindLabelFor,
  sourceLabel,
  MEMORY_CONTENT_WIDTH_CLASS,
  type MemoryViewKey,
  type RecentEntry,
} from "./shared";

interface OverviewProps {
  t: TFunction;
  locale: string;
  globalStat: MemoryScopeStat;
  projectStat: MemoryScopeStat;
  employeeStat: MemoryScopeStat;
  projects: Project[];
  employees: DigitalEmployee[];
  projectsWithMemory: number;
  employeesWithMemory: number;
  recentEntries: RecentEntry[];
  onSelectView: (view: MemoryViewKey) => void;
  onOpenRecent: (entry: RecentEntry) => void;
  onCreate: () => void;
}

export function OverviewPanel({
  t,
  locale,
  globalStat,
  projectStat,
  employeeStat,
  projects,
  employees,
  projectsWithMemory,
  employeesWithMemory,
  recentEntries,
  onSelectView,
  onOpenRecent,
  onCreate,
}: OverviewProps) {
  const renderScopeCards = () => {
    const cards: Array<{
      viewKey: MemoryViewKey;
      scopeKind: MemoryScopeKind;
      title: string;
      hint: string;
      total: number;
      stats: Array<{ icon: LucideIcon; label: string; value: string }>;
    }> = [
      {
        viewKey: "global",
        scopeKind: "global",
        title: t("memory.scope.global"),
        hint: t("memory.nav.globalHint"),
        total: globalStat.total,
        stats: [
          {
            icon: Pin,
            label: t("memory.stats.pinned"),
            value: String(globalStat.pinned),
          },
          {
            icon: Sparkles,
            label: t("memory.stats.auto"),
            value: String(globalStat.auto),
          },
        ],
      },
      {
        viewKey: "projects",
        scopeKind: "project",
        title: t("memory.scope.project"),
        hint: t("memory.nav.projectHint"),
        total: projectStat.total,
        stats: [
          {
            icon: FolderKanban,
            label: t("memory.overview.activeProjects"),
            value: `${projectsWithMemory} / ${projects.length}`,
          },
          {
            icon: Pin,
            label: t("memory.stats.pinned"),
            value: String(projectStat.pinned),
          },
        ],
      },
      {
        viewKey: "employees",
        scopeKind: "employee",
        title: t("memory.scope.employee"),
        hint: t("memory.nav.employeeHint"),
        total: employeeStat.total,
        stats: [
          {
            icon: User,
            label: t("memory.overview.activeEmployees"),
            value: `${employeesWithMemory} / ${employees.length}`,
          },
          {
            icon: Pin,
            label: t("memory.stats.pinned"),
            value: String(employeeStat.pinned),
          },
        ],
      },
    ];
    return (
      <div className="grid gap-3 md:grid-cols-3">
        {cards.map((card) => {
          const tone = SCOPE_TONES[card.scopeKind];
          const Icon = SCOPE_ICONS[card.scopeKind];
          return (
            <button
              key={card.viewKey}
              type="button"
              onClick={() => onSelectView(card.viewKey)}
              className={`${ACCENT_CARD_BASE} ui-press flex flex-col p-card text-left text-text transition-[translate,box-shadow,border-color] duration-[var(--c-motion-base)] ease-enter hover:-translate-y-0.5 hover:shadow-[var(--c-hover-shadow,var(--c-raised-shadow))] ${tone.hoverBorder}`}
            >
              <AccentCardDecor tone={tone} icon={Icon} />

              <div className="relative flex items-center gap-3">
                <AccentIconTile
                  tone={tone}
                  icon={Icon}
                  className="h-10 w-10 rounded-xl"
                  iconClassName="h-5 w-5"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate ui-type-title font-semibold text-text">
                    {card.title}
                  </div>
                  <div className="mt-0.5 truncate ui-type-note text-text-muted">
                    {card.hint}
                  </div>
                </div>
              </div>

              <div className="relative mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <div className="flex items-baseline gap-1.5">
                  <span
                    className={`ui-type-heading font-semibold leading-none tabular-nums tracking-tight ${tone.text}`}
                  >
                    {card.total}
                  </span>
                  <span className="ui-type-note text-text-muted">
                    {t("memory.countSuffix")}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-0.5 ui-type-sub text-text-muted">
                  {card.stats.map((stat) => {
                    const StatIcon = stat.icon;
                    return (
                      <span
                        key={stat.label}
                        className="inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <StatIcon className="h-3 w-3 shrink-0 text-text-faint" />
                        <span className="text-text-faint">{stat.label}</span>
                        <span className="font-medium tabular-nums text-text-secondary">
                          {stat.value}
                        </span>
                      </span>
                    );
                  })}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className={`${MEMORY_CONTENT_WIDTH_CLASS} flex flex-col gap-5`}>
      <div className="flex flex-col gap-1 px-0.5">
        <h2 className="ui-type-heading font-semibold text-text">
          {t("memory.overview.title")}
        </h2>
        <p className="ui-type-note text-text-muted">
          {t("memory.overview.description")}
        </p>
      </div>

      {renderScopeCards()}

      <div className="flex items-center gap-2 px-0.5 pt-1 ui-type-note font-medium text-text-secondary">
        <span>{t("memory.overview.recentTitle")}</span>
        <span className="font-normal text-text-muted">
          {t("memory.overview.recentCount", { count: recentEntries.length })}
        </span>
      </div>

      {recentEntries.length === 0 ? (
        <EmptyState
          icon={<Brain className="h-4 w-4" />}
          hue={SCOPE_HUES.global}
          title={t("memory.empty.title")}
          description={t("memory.empty.description")}
          action={
            <Button
              variant="primary"
              icon={<Plus className="h-4 w-4" />}
              onClick={onCreate}
            >
              {t("memory.empty.action")}
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-1.5">
          {recentEntries.map((entry) => {
            const tone = SCOPE_TONES[entry.scopeKind];
            const ScopeIcon = SCOPE_ICONS[entry.scopeKind];
            return (
              <button
                key={entry.item.id}
                type="button"
                onClick={() => onOpenRecent(entry)}
                className="flex w-full items-start gap-3 rounded-xl border border-border bg-surface-2 px-3.5 py-3 text-left text-text transition-colors hover:border-border-strong hover:bg-surface-hover/40"
              >
                <span className="min-w-0 flex-1">
                  <span
                    title={entry.item.content}
                    className="block truncate ui-type-body text-text"
                  >
                    {entry.item.content}
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 ui-type-note text-text-muted">
                    <Pill
                      variant="neutral"
                      toneClassName={`${tone.badge} font-medium`}
                      className="max-w-[190px]"
                      maxWidth="max-w-[180px]"
                      icon={<ScopeIcon className="h-3 w-3 shrink-0" />}
                    >
                      {entry.label}
                    </Pill>
                    <span>
                      {kindLabelFor(t, entry.scopeKind, entry.item.kind)}
                    </span>
                    <span>{sourceLabel(t, entry.item.source)}</span>
                    <span>
                      {t("memory.card.updatedAt", {
                        time: formatAssetTime(entry.item.updatedAt, locale),
                      })}
                    </span>
                  </span>
                </span>
                <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-text-faint" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
