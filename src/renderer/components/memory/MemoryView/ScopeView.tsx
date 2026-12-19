import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import type {
  DigitalEmployee,
  MemoryItem,
  MemoryKind,
  MemoryScopeKind,
  MemoryScopeStat,
  Project,
} from "@shared/types";
import type { TFunction } from "../../../i18n";
import { Button } from "../../ui/Button";
import { SearchInput } from "../../ui/SearchInput";
import { Select } from "../../ui/Select";
import { EmptyState } from "../../ui/EmptyState";
import { AccentIconTile } from "../../ui/AccentSurface";
import {
  SCOPE_HUES,
  SCOPE_ICONS,
  SCOPE_TONES,
  MEMORY_CONTENT_WIDTH_CLASS,
  kindLabelFor,
  kindsForScope,
  scopeTitleFor,
  type MemoryViewKey,
} from "./shared";
import { StatBlock } from "./Rail";

interface ScopeViewProps {
  t: TFunction;
  view: MemoryViewKey;
  globalStat: MemoryScopeStat;
  projectStat: MemoryScopeStat;
  employeeStat: MemoryScopeStat;
  filteredGlobal: MemoryItem[];
  filteredProjects: MemoryItem[];
  filteredEmployees: MemoryItem[];
  projects: Project[];
  employees: DigitalEmployee[];
  globalQuery: string;
  setGlobalQuery: (value: string) => void;
  globalKind: MemoryKind | "all";
  setGlobalKind: (value: MemoryKind | "all") => void;
  projectQuery: string;
  setProjectQuery: (value: string) => void;
  projectScope: string;
  setProjectScope: (value: string) => void;
  projectKind: MemoryKind | "all";
  setProjectKind: (value: MemoryKind | "all") => void;
  employeeQuery: string;
  setEmployeeQuery: (value: string) => void;
  employeeScope: string;
  setEmployeeScope: (value: string) => void;
  employeeKind: MemoryKind | "all";
  setEmployeeKind: (value: MemoryKind | "all") => void;
  resetFilters: () => void;
  openCreate: () => void;
  renderMemoryCard: (
    item: MemoryItem,
    scopeKind: MemoryScopeKind,
  ) => ReactNode;
}

export function ScopeView({
  t,
  view,
  globalStat,
  projectStat,
  employeeStat,
  filteredGlobal,
  filteredProjects,
  filteredEmployees,
  projects,
  employees,
  globalQuery,
  setGlobalQuery,
  globalKind,
  setGlobalKind,
  projectQuery,
  setProjectQuery,
  projectScope,
  setProjectScope,
  projectKind,
  setProjectKind,
  employeeQuery,
  setEmployeeQuery,
  employeeScope,
  setEmployeeScope,
  employeeKind,
  setEmployeeKind,
  resetFilters,
  openCreate,
  renderMemoryCard,
}: ScopeViewProps) {
  const scopeKind: MemoryScopeKind =
    view === "projects"
      ? "project"
      : view === "employees"
        ? "employee"
        : "global";
  const tone = SCOPE_TONES[scopeKind];
  const ScopeIcon = SCOPE_ICONS[scopeKind];
  const stat =
    view === "global"
      ? globalStat
      : view === "projects"
        ? projectStat
        : employeeStat;
  const desc =
    view === "global"
      ? t("memory.list.desc.global")
      : view === "projects"
        ? t("memory.list.desc.project")
        : t("memory.list.desc.employee");
  const items =
    view === "global"
      ? filteredGlobal
      : view === "projects"
        ? filteredProjects
        : filteredEmployees;
  const kindOptions = [
    { value: "all", label: t("memory.filter.allKinds") },
    ...kindsForScope(scopeKind).map((kind) => ({
      value: kind,
      label: kindLabelFor(t, scopeKind, kind),
    })),
  ];

  const selectClass =
    "ui-ring h-control-lg w-52 shrink-0 rounded-input bg-input-bg px-3 ui-type-note text-text";

  let filterBar: ReactNode = null;
  if (view === "global") {
    filterBar = (
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={globalQuery}
          onChange={setGlobalQuery}
          placeholder={t("memory.search.placeholder")}
          widthClass="w-52"
        />
        <Select
          value={globalKind}
          onChange={(value) => setGlobalKind(value as MemoryKind | "all")}
          options={kindOptions}
          className={selectClass}
          aria-label={t("memory.field.kind")}
        />
        <span className="ml-auto ui-type-note tabular-nums text-text-muted">
          {t("memory.filter.resultCount", { count: items.length })}
        </span>
      </div>
    );
  } else if (view === "projects") {
    const scopeOptions = [
      { value: "all", label: t("memory.filter.allProjects") },
      ...projects.map((project) => ({
        value: project.id,
        label: project.name,
        description: project.cwd,
      })),
    ];
    filterBar = (
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={projectQuery}
          onChange={setProjectQuery}
          placeholder={t("memory.search.project")}
          widthClass="w-52"
        />
        <Select
          value={projectScope}
          onChange={setProjectScope}
          options={scopeOptions}
          className={selectClass}
          minMenuWidth={280}
          aria-label={t("memory.nav.projectHint")}
        />
        <Select
          value={projectKind}
          onChange={(value) => setProjectKind(value as MemoryKind | "all")}
          options={kindOptions}
          className={selectClass}
          aria-label={t("memory.field.kind")}
        />
        <span className="ml-auto ui-type-note tabular-nums text-text-muted">
          {t("memory.filter.resultCount", { count: items.length })}
        </span>
      </div>
    );
  } else {
    const scopeOptions = [
      { value: "all", label: t("memory.filter.allEmployees") },
      ...employees.map((employee) => ({
        value: employee.id,
        label: employee.name,
        description: employee.role,
      })),
    ];
    filterBar = (
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={employeeQuery}
          onChange={setEmployeeQuery}
          placeholder={t("memory.search.employee")}
          widthClass="w-52"
        />
        <Select
          value={employeeScope}
          onChange={setEmployeeScope}
          options={scopeOptions}
          className={selectClass}
          minMenuWidth={260}
          aria-label={t("memory.nav.employeeHint")}
        />
        <Select
          value={employeeKind}
          onChange={(value) => setEmployeeKind(value as MemoryKind | "all")}
          options={kindOptions}
          className={selectClass}
          aria-label={t("memory.field.kind")}
        />
        <span className="ml-auto ui-type-note tabular-nums text-text-muted">
          {t("memory.filter.resultCount", { count: items.length })}
        </span>
      </div>
    );
  }

  const hue = SCOPE_HUES[scopeKind];
  const emptyAll = stat.total === 0;
  // 还没有工作区 / 数字员工时，不给出注定无法保存的「新建」入口，改为引导说明
  const missingTarget =
    (scopeKind === "project" && projects.length === 0) ||
    (scopeKind === "employee" && employees.length === 0);
  const emptyTitle = missingTarget
    ? scopeKind === "project"
      ? t("memory.scope.noProjects")
      : t("memory.scope.noEmployees")
    : view === "global"
      ? t("memory.empty.title")
      : view === "projects"
        ? t("memory.empty.title.project")
        : t("memory.empty.title.employee");
  const emptyDescription = missingTarget
    ? scopeKind === "project"
      ? t("memory.empty.noProjectsDescription")
      : t("memory.empty.noEmployeesDescription")
    : view === "global"
      ? t("memory.empty.description")
      : view === "projects"
        ? t("memory.empty.description.project")
        : t("memory.empty.description.employee");
  const emptyAction =
    view === "global"
      ? t("memory.empty.action")
      : view === "projects"
        ? t("memory.empty.action.project")
        : t("memory.empty.action.employee");

  return (
    <div className={`${MEMORY_CONTENT_WIDTH_CLASS} flex flex-col gap-5`}>
      {/* 总览卡片：放在最上面 */}
      <section className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-xl border border-border bg-surface-2 px-card py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <AccentIconTile
            tone={tone}
            icon={ScopeIcon}
            className="h-9 w-9 rounded-xl"
            iconClassName="h-4 w-4"
          />
          <div className="min-w-0">
            <h2 className="ui-type-title text-text">
              {scopeTitleFor(t, scopeKind)}
            </h2>
            <p className="mt-0.5 ui-type-note text-text-muted">{desc}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-6">
          <StatBlock label={t("memory.stats.total")} value={stat.total} />
          <span aria-hidden className="h-7 w-px bg-border" />
          <StatBlock label={t("memory.stats.pinned")} value={stat.pinned} />
          <span aria-hidden className="h-7 w-px bg-border" />
          <StatBlock label={t("memory.stats.auto")} value={stat.auto} />
        </div>
      </section>

      {/* 搜索 + 下拉筛选：放在总览卡片下面 */}
      {!emptyAll && filterBar}

      {emptyAll ? (
        <EmptyState
          icon={<ScopeIcon className="h-4 w-4" />}
          hue={hue}
          title={emptyTitle}
          description={emptyDescription}
          action={
            missingTarget ? undefined : (
              <Button
                variant="primary"
                icon={<Plus className="h-4 w-4" />}
                onClick={openCreate}
              >
                {emptyAction}
              </Button>
            )
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ScopeIcon className="h-4 w-4" />}
          hue={hue}
          title={t("memory.filterEmpty.title")}
          description={t("memory.filterEmpty.description")}
          action={
            <Button variant="ghost" onClick={resetFilters}>
              {t("memory.filter.reset")}
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-2">
          {items.map((item) => renderMemoryCard(item, scopeKind))}
        </div>
      )}
    </div>
  );
}
