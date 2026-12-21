import {
  Brain,
  Briefcase,
  FolderKanban,
  LayoutGrid,
  type LucideIcon,
} from "lucide-react";
import type {
  DigitalEmployee,
  MemoryScopeStat,
  Project,
} from "@shared/types";
import type { TFunction } from "../../../i18n";
import { SCOPE_TONES, type MemoryViewKey } from "./shared";

// ============================================================================
// 小组件
// ============================================================================

interface RailItemProps {
  icon: LucideIcon;
  label: string;
  hint: string;
  count: number;
  active: boolean;
  iconClass: string;
  onClick: () => void;
}

function RailItem({
  icon: Icon,
  label,
  hint,
  count,
  active,
  iconClass,
  onClick,
}: RailItemProps) {
  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={`ui-clickable relative flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors ${
        active
          ? "border-accent/30 bg-accent-soft"
          : "border-transparent text-text-secondary hover:bg-surface-hover hover:text-text"
      }`}
    >
      {active && (
        <span
          aria-hidden
          className="absolute bottom-2 left-0 top-2 w-0.5 rounded-full bg-accent"
        />
      )}
      <span
        aria-hidden
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${iconClass}`}
      >
        <Icon className="h-3.5 w-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={`block truncate ui-type-item font-medium ${
            active ? "text-text" : ""
          }`}
        >
          {label}
        </span>
        <span className="block truncate ui-type-sub text-text-faint">
          {hint}
        </span>
      </span>
      <span
        className={`min-w-[22px] shrink-0 rounded-full px-1.5 py-0.5 text-center ui-type-note tabular-nums ${
          active
            ? "bg-accent/20 text-accent"
            : count > 0
              ? "bg-surface-hover text-text-secondary"
              : "text-text-faint"
        }`}
      >
        {count}
      </span>
    </button>
  );
}

export function StatBlock({ label, value }: { label: string; value: number }) {
  return (
    <div className="text-right">
      <div className="ui-type-heading font-semibold leading-none tabular-nums text-text">
        {value}
      </div>
      <div className="mt-1.5 ui-type-note text-text-muted">{label}</div>
    </div>
  );
}

interface MemoryRailProps {
  t: TFunction;
  view: MemoryViewKey;
  onSelectView: (view: MemoryViewKey) => void;
  totalCount: number;
  globalStat: MemoryScopeStat;
  projectStat: MemoryScopeStat;
  employeeStat: MemoryScopeStat;
  projects: Project[];
  employees: DigitalEmployee[];
  projectsWithMemory: number;
  employeesWithMemory: number;
}

export function MemoryRail({
  t,
  view,
  onSelectView,
  totalCount,
  globalStat,
  projectStat,
  employeeStat,
  projects,
  employees,
  projectsWithMemory,
  employeesWithMemory,
}: MemoryRailProps) {
  return (
    /* 固定导航：总览 / 全局 / 项目 / 员工，不随工作区或员工数量增长 */
    <aside
      aria-label={t("memory.pageTitle")}
      className="flex w-[228px] shrink-0 flex-col gap-1 overflow-y-auto border-r border-border bg-surface-2/30 p-3"
    >
      <div className="px-2.5 pb-1.5 ui-type-sub font-semibold tracking-wider text-text-faint">
        {t("memory.nav.section")}
      </div>
      <RailItem
        icon={LayoutGrid}
        label={t("memory.nav.overview")}
        hint={t("memory.nav.overviewHint")}
        count={totalCount}
        active={view === "overview"}
        iconClass="bg-surface-hover text-text-secondary"
        onClick={() => onSelectView("overview")}
      />
      <RailItem
        icon={Brain}
        label={t("memory.scope.global")}
        hint={t("memory.nav.globalHint")}
        count={globalStat.total}
        active={view === "global"}
        iconClass={SCOPE_TONES.global.icon}
        onClick={() => onSelectView("global")}
      />
      <RailItem
        icon={FolderKanban}
        label={t("memory.scope.project")}
        hint={t("memory.nav.projectHint")}
        count={projectStat.total}
        active={view === "projects"}
        iconClass={SCOPE_TONES.project.icon}
        onClick={() => onSelectView("projects")}
      />
      <RailItem
        icon={Briefcase}
        label={t("memory.scope.employee")}
        hint={t("memory.nav.employeeHint")}
        count={employeeStat.total}
        active={view === "employees"}
        iconClass={SCOPE_TONES.employee.icon}
        onClick={() => onSelectView("employees")}
      />
      <div className="flex-1" />
      <div className="border-t border-border px-2 pt-3 ui-type-sub leading-relaxed text-text-faint">
        <div>
          {t("memory.nav.footCounts", {
            projects: projects.length,
            employees: employees.length,
          })}
        </div>
        <div>
          {t("memory.nav.footMemory", {
            workspaces: projectsWithMemory,
            employees: employeesWithMemory,
          })}
        </div>
      </div>
    </aside>
  );
}
