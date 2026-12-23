/**
 * 智能组织左侧导航：公司 / 部门树、待归属员工与节点「···」菜单
 */

import { useMemo, useState } from "react";
import {
  Building2,
  ChevronDown,
  FolderPlus,
  MoreHorizontal,
  PenLine,
  Plus,
  Trash2,
} from "lucide-react";
import type { OrgCompanySummary, OrgUnit } from "@shared/types";
import { useT } from "../../i18n";
import { cn } from "../../lib/cn";
import { useContextMenu } from "../../hooks/useContextMenu";
import { MenuItem, MenuPanel } from "../ui/Menu";
import { SearchInput } from "../ui/SearchInput";
import { EmployeeAvatar } from "../employees/EmployeeAvatar";
import { unitTone } from "./OrgTreeModel";

type OrgNavMenuTarget = { kind: "company" } | { kind: "unit"; unit: OrgUnit };

/** 菜单按钮：悬停 / 聚焦时出现在节点行右侧 */
function NavMoreButton({
  target,
  label,
  onOpen,
}: {
  target: OrgNavMenuTarget;
  label: string;
  onOpen: (target: OrgNavMenuTarget, x: number, y: number) => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        const rect = event.currentTarget.getBoundingClientRect();
        onOpen(target, Math.max(8, rect.right - 200), rect.bottom + 4);
      }}
      className="absolute right-1 grid h-6 w-6 place-items-center rounded-md text-text-faint opacity-0 transition hover:bg-surface-hover hover:text-text focus-visible:opacity-100 group-hover:opacity-100"
    >
      <MoreHorizontal className="h-3.5 w-3.5" aria-hidden />
    </button>
  );
}

export function OrgNav({
  summary,
  focusUnitId,
  query,
  onQueryChange,
  onFocus,
  onSelectEmployee,
  onNewSubUnit,
  onEditUnit,
  onDeleteUnit,
  onEditCompany,
}: {
  summary: OrgCompanySummary;
  focusUnitId: string | null;
  query: string;
  onQueryChange: (value: string) => void;
  onFocus: (unitId: string | null) => void;
  onSelectEmployee: (employeeId: string) => void;
  onNewSubUnit: (parentId: string) => void;
  onEditUnit: (unit: OrgUnit) => void;
  onDeleteUnit: (unit: OrgUnit) => void;
  onEditCompany: () => void;
}) {
  const t = useT();
  const { menu, open, openAt, close } = useContextMenu<OrgNavMenuTarget>();
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const orgEmployees = summary.employees.filter((employee) =>
    Boolean(employee.orgUnitId),
  );
  const unassigned = summary.employees.filter((employee) => !employee.orgUnitId);

  const toggleCollapse = (unitId: string): void => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(unitId)) next.delete(unitId);
      else next.add(unitId);
      return next;
    });
  };

  const byParent = useMemo(() => {
    const map = new Map<string, OrgUnit[]>();
    for (const unit of summary.units) {
      const parent = unit.parentId || summary.company.id;
      const list = map.get(parent) ?? [];
      list.push(unit);
      map.set(parent, list);
    }
    return map;
  }, [summary.company.id, summary.units]);

  // 扁平渲染：固定箭头槽位 + 低对比竖向引导线（位于父级箭头中心下方），
  // 层级再深也只按固定步长缩进，保持名称可读宽度与干净的树形节奏
  const GUIDE_BASE = 20;
  const GUIDE_STEP = 12;
  const TOGGLE_SLOT = 20;
  const guideColor = "color-mix(in srgb, var(--c-border-strong) 48%, transparent)";

  const rows = useMemo(() => {
    const counts = new Map<string, number>();
    for (const employee of orgEmployees) {
      if (employee.orgUnitId) {
        counts.set(employee.orgUnitId, (counts.get(employee.orgUnitId) ?? 0) + 1);
      }
    }
    const list: Array<{
      unit: OrgUnit;
      depth: number;
      hasChildren: boolean;
      count: number;
    }> = [];
    const walk = (parentId: string, depth: number) => {
      for (const unit of byParent.get(parentId) ?? []) {
        const kids = byParent.get(unit.id) ?? [];
        list.push({
          unit,
          depth,
          hasChildren: kids.length > 0,
          count: counts.get(unit.id) ?? 0,
        });
        if (kids.length > 0 && !collapsedIds.has(unit.id)) {
          walk(unit.id, depth + 1);
        }
      }
    };
    walk(summary.company.id, 1);
    return list;
  }, [byParent, summary.company.id, orgEmployees, collapsedIds]);

  const renderRows = (
    <div className="flex flex-col">
      {rows.map(({ unit, depth, hasChildren, count }) => {
        const active = focusUnitId === unit.id;
        const tone = unitTone(summary, unit.id);
        const collapsed = collapsedIds.has(unit.id);
        const target: OrgNavMenuTarget = { kind: "unit", unit };
        const indentX = GUIDE_BASE + (depth - 1) * GUIDE_STEP;
        return (
          <div
            key={unit.id}
            className="group relative flex h-8 items-center"
            onContextMenu={(event) => openAt(target, event)}
          >
            {Array.from({ length: depth - 1 }).map((_, level) => (
              <span
                key={level}
                aria-hidden
                className="pointer-events-none absolute top-0 bottom-0 w-px"
                style={{
                  left: GUIDE_BASE + level * GUIDE_STEP + TOGGLE_SLOT / 2,
                  backgroundColor: guideColor,
                }}
              />
            ))}
            {hasChildren ? (
              <button
                type="button"
                aria-label={unit.name}
                aria-expanded={!collapsed}
                onClick={(event) => {
                  event.stopPropagation();
                  toggleCollapse(unit.id);
                }}
                style={{ left: indentX }}
                className="absolute z-10 grid h-5 w-5 place-items-center rounded-md text-text-faint/80 transition-colors hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
              >
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 transition-transform duration-[var(--c-motion-base)] ease-enter",
                    collapsed && "-rotate-90",
                  )}
                  aria-hidden
                />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => onFocus(active ? null : unit.id)}
              style={{
                paddingLeft: indentX + TOGGLE_SLOT + 4,
                paddingRight: 32,
                ...(active
                  ? {
                      backgroundColor: `color-mix(in srgb, ${tone} 13%, var(--c-selection-bg))`,
                      boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${tone} 28%, transparent)`,
                    }
                  : {}),
              }}
              className={cn(
                "relative flex h-8 w-full items-center gap-2 rounded-lg text-left ui-type-note transition-[background-color,color,box-shadow]",
                active
                  ? "font-medium text-text"
                  : "text-text-secondary hover:bg-surface-hover hover:text-text",
              )}
            >
              {active && (
                <span
                  aria-hidden
                  className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full"
                  style={{ backgroundColor: tone }}
                />
              )}
              <span
                className="h-[7px] w-[7px] shrink-0 rounded-full"
                style={{
                  backgroundColor: tone,
                  boxShadow: active
                    ? `0 0 0 3px color-mix(in srgb, ${tone} 18%, transparent)`
                    : undefined,
                }}
              />
              <span className="min-w-0 flex-1 truncate">{unit.name}</span>
              <span className="shrink-0 tabular-nums ui-type-sub text-text-faint transition-opacity group-hover:opacity-0">
                {count}
              </span>
            </button>
            <NavMoreButton
              target={target}
              label={t("org.unit.more")}
              onOpen={open}
            />
          </div>
        );
      })}
    </div>
  );

  const menuTarget = menu?.value ?? null;

  return (
    <>
      <aside className="flex w-[260px] shrink-0 flex-col border-r border-border bg-surface/40">
        <div className="px-3 pb-2 pt-3">
          <SearchInput
            value={query}
            onChange={onQueryChange}
            placeholder={t("org.search.placeholder")}
            widthClass="w-full"
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-3">
          <div className="flex items-center justify-between px-1.5 pb-1.5 pt-2">
            <span className="ui-type-sub font-medium tracking-wide text-text-faint">
              {t("org.tree.title")}
            </span>
            <span className="tabular-nums ui-type-sub text-text-faint">
              {summary.units.length}
            </span>
          </div>
          <div
            className="group relative flex items-center"
            onContextMenu={(event) => openAt({ kind: "company" }, event)}
          >
            <button
              type="button"
              onClick={() => onFocus(null)}
              className={cn(
                "flex h-10 w-full items-center gap-2.5 rounded-lg pl-2 pr-8 text-left ui-type-note font-semibold transition-[background-color,color,box-shadow]",
                focusUnitId === null
                  ? "bg-selected text-text ring-1 ring-inset ring-accent/25"
                  : "text-text hover:bg-surface-hover",
              )}
            >
              <span
                className="grid h-6 w-6 shrink-0 place-items-center rounded-lg text-accent-foreground"
                style={{
                  background:
                    "linear-gradient(145deg, var(--c-accent-hover), var(--c-accent))",
                  boxShadow: "var(--c-shadow-sm)",
                }}
              >
                <Building2 className="h-3.5 w-3.5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1 truncate">{summary.company.name}</span>
              <span className="shrink-0 tabular-nums ui-type-sub text-text-faint transition-opacity group-hover:opacity-0">
                {orgEmployees.length}
              </span>
            </button>
            <NavMoreButton
              target={{ kind: "company" }}
              label={t("org.unit.more")}
              onOpen={open}
            />
          </div>

          <div className="mt-0.5">{renderRows}</div>

          <div className="mx-1.5 my-3 border-t border-border/70" />

          <div className="flex items-center justify-between px-1.5 pb-1.5">
            <span className="ui-type-sub font-medium tracking-wide text-text-faint">
              {t("org.unassigned.title")}
            </span>
            <span className="rounded-full bg-surface-hover/60 px-1.5 leading-4 tabular-nums ui-type-sub text-text-faint">
              {unassigned.length}
            </span>
          </div>
          {unassigned.length === 0 ? (
            <div className="px-1.5 py-1.5 ui-type-sub text-text-faint">
              {t("org.unassigned.empty")}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 px-0.5">
              {unassigned.map((employee) => (
                <button
                  key={employee.id}
                  type="button"
                  onClick={() => onSelectEmployee(employee.id)}
                  className="group flex w-full items-center gap-2 rounded-lg border border-dashed border-border bg-transparent px-2 py-1.5 text-left transition-colors hover:border-accent/40 hover:bg-surface-hover/60"
                >
                  <EmployeeAvatar employee={employee} size={24} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate ui-type-note text-text">
                      {employee.name}
                    </span>
                    <span className="block truncate ui-type-sub text-text-muted">
                      {employee.role || "—"}
                    </span>
                  </span>
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-border text-text-muted transition-colors group-hover:border-accent/50 group-hover:text-accent-hover">
                    <Plus className="h-3 w-3" aria-hidden />
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </aside>

      {menu && menuTarget && (
        <MenuPanel onClose={close} x={menu.x} y={menu.y}>
          {menuTarget.kind === "company" ? (
            <>
              <MenuItem
                icon={FolderPlus}
                label={t("org.newUnit.title")}
                onClick={() => {
                  close();
                  onNewSubUnit(summary.company.id);
                }}
              />
              <MenuItem
                icon={PenLine}
                label={t("org.company.rename")}
                onClick={() => {
                  close();
                  onEditCompany();
                }}
              />
            </>
          ) : (
            <>
              <MenuItem
                icon={FolderPlus}
                label={t("org.unit.newChild")}
                onClick={() => {
                  close();
                  onNewSubUnit(menuTarget.unit.id);
                }}
              />
              <MenuItem
                icon={PenLine}
                label={t("org.unit.edit")}
                onClick={() => {
                  close();
                  onEditUnit(menuTarget.unit);
                }}
              />
              <MenuItem
                icon={Trash2}
                label={t("org.unit.delete")}
                danger
                onClick={() => {
                  close();
                  onDeleteUnit(menuTarget.unit);
                }}
              />
            </>
          )}
        </MenuPanel>
      )}
    </>
  );
}
