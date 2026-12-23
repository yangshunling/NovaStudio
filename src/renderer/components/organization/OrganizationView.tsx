/**
 * 智能组织视图
 *
 * 两个 Tab：
 * - 组织架构：左侧组织导航（公司 / 部门树 + 待归属员工）+ 中间按汇报线排布的
 *   架构图；点击卡片打开右侧抽屉调整所属组织 / 直接上级，拖拽卡片改汇报线；
 * - 公司会话：复用现有群聊对话区与工作区面板，成员随组织架构自动同步，
 *   消息支持层级委派与逐级汇报。
 */

import { useEffect, useMemo, useState } from "react";
import {
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  ListTree,
  MoreHorizontal,
  Network,
  PenLine,
  Plus,
  Settings,
  Trash2,
} from "lucide-react";
import type {
  DigitalEmployee,
  OrgCompanySummary,
  OrgUnit,
} from "@shared/types";
import { errorMessage } from "@shared/error";
import { useT } from "../../i18n";
import { cn } from "../../lib/cn";
import { useOrgStore } from "../../stores/org";
import { confirmDialog } from "../../stores/confirm";
import { toast } from "../../stores/toast";
import { useContextMenu } from "../../hooks/useContextMenu";
import { MenuItem, MenuPanel } from "../ui/Menu";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { SearchInput } from "../ui/SearchInput";
import { Page, PageHeader } from "../ui/Page";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { Select, type SelectOption } from "../ui/Select";
import { Dialog, DialogActions } from "../ui/Dialog";
import { Field, TextInput } from "../ui/Field";
import {
  Drawer,
  DrawerBody,
  DrawerCloseButton,
  DrawerFooter,
  DrawerHeader,
} from "../ui/Drawer";
import { Spinner } from "../ui/Spinner";
import { EmptyState, ErrorState } from "../ui/EmptyState";
import { EmployeeAvatar } from "../employees/EmployeeAvatar";
import { usePersistentState } from "../../hooks/usePersistentState";
import { OrgTreeList } from "./OrgTreeList";
import {
  OrgChart,
  deptLabelOf,
  descendantUnitIds,
  isDescendant,
  unitTone,
} from "./OrgChart";

type OrgViewMode = "map" | "list";

function unitDepth(units: readonly OrgUnit[], unit: OrgUnit): number {
  let depth = 1;
  let cur: OrgUnit | undefined = unit;
  const seen = new Set<string>();
  while (cur && cur.parentId && !seen.has(cur.id)) {
    seen.add(cur.id);
    const parent = units.find((item) => item.id === cur?.parentId);
    if (!parent || !parent.parentId) break;
    depth += 1;
    cur = parent;
  }
  return depth;
}

function unitPath(units: readonly OrgUnit[], unit: OrgUnit): string[] {
  const names: string[] = [];
  let cur: OrgUnit | undefined = unit;
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    names.unshift(cur.name);
    cur = cur.parentId
      ? units.find((item) => item.id === cur?.parentId)
      : undefined;
  }
  return names;
}

function directReports(
  employees: readonly DigitalEmployee[],
  managerId: string,
): DigitalEmployee[] {
  return employees.filter(
    (employee) =>
      Boolean(employee.orgUnitId) &&
      employee.managerId === managerId &&
      employee.id !== managerId,
  );
}

// ============================================================================
// 左侧组织导航
// ============================================================================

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

function OrgNav({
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
                    "h-3.5 w-3.5 transition-transform duration-200",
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

// ============================================================================
// 员工归属抽屉
// ============================================================================

function OrgMemberDrawer({
  summary,
  employee,
  onClose,
  onSaved,
}: {
  summary: OrgCompanySummary;
  employee: DigitalEmployee;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const t = useT();
  const placeEmployee = useOrgStore((s) => s.placeEmployee);
  const [deptId, setDeptId] = useState(employee.orgUnitId ?? "");
  const [managerId, setManagerId] = useState(employee.managerId ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const deptOptions: SelectOption[] = useMemo(() => {
    const options: SelectOption[] = [
      { value: "", label: t("org.dept.unassigned") },
      { value: summary.company.id, label: t("org.dept.root") },
      ...summary.units.map((unit) => ({
        value: unit.id,
        label:
          "— ".repeat(Math.max(0, unitDepth(summary.units, unit) - 1)) +
          unit.name,
      })),
    ];
    return options;
  }, [summary, t]);

  const managerOptions: SelectOption[] = useMemo(() => {
    const options: SelectOption[] = [
      { value: "", label: t("org.dept.managerNone") },
      ...summary.employees
        .filter(
          (candidate) =>
            Boolean(candidate.orgUnitId) &&
            candidate.id !== employee.id &&
            !isDescendant(summary.employees, candidate.id, employee.id),
        )
        .map((candidate) => ({
          value: candidate.id,
          label: `${candidate.name} · ${candidate.role || "—"}`,
        })),
    ];
    return options;
  }, [summary.employees, employee.id, t]);

  const reports = directReports(summary.employees, employee.id);
  const deptTone = unitTone(summary, employee.orgUnitId);
  const deptName = deptLabelOf(summary, employee);

  const handleSave = async () => {
    if (saving) return;
    if (!deptId && managerId) {
      setError(t("org.error.managerRequiresUnit"));
      return;
    }
    if (managerId && isDescendant(summary.employees, managerId, employee.id)) {
      setError(t("org.error.managerCycle"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const oldManager = employee.managerId;
      await placeEmployee({
        employeeId: employee.id,
        orgUnitId: deptId || null,
        managerId: managerId || null,
      });
      const manager = managerId
        ? summary.employees.find((item) => item.id === managerId)
        : null;
      const message = !deptId
        ? t("org.drawer.savedRemoved", { name: employee.name })
        : manager && managerId !== oldManager
          ? t("org.drawer.savedManager", {
              name: employee.name,
              manager: manager.name,
            })
          : t("org.drawer.saved", { name: employee.name });
      onSaved(message);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Drawer
      onClose={onClose}
      ariaLabel={t("org.drawer.dept")}
      widthClass="w-[min(392px,92vw)]"
    >
      <DrawerHeader>
        <EmployeeAvatar employee={employee} size={44} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate ui-type-title font-semibold text-text">
              {employee.name}
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-2">
            <span className="truncate ui-type-note text-text-secondary">
              {employee.role || "—"}
            </span>
            <span
              className="inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 ui-type-sub leading-4"
              style={{
                color: deptTone,
                borderColor: `color-mix(in srgb, ${deptTone} 26%, transparent)`,
                backgroundColor: `color-mix(in srgb, ${deptTone} 12%, transparent)`,
              }}
            >
              <span
                className="h-1 w-1 rounded-full"
                style={{ backgroundColor: deptTone }}
              />
              {deptName}
            </span>
          </div>
        </div>
        <DrawerCloseButton onClose={onClose} />
      </DrawerHeader>
      <DrawerBody className="flex flex-col gap-4">
        <Field label={t("org.drawer.dept")}>
          <Select
            value={deptId}
            onChange={(next) => {
              setDeptId(next);
              if (!next) setManagerId("");
              setError(null);
            }}
            options={deptOptions}
            aria-label={t("org.drawer.dept")}
            className="ui-ring h-control-lg w-full rounded-lg bg-input-bg px-2.5 text-text ui-type-body"
            minMenuWidth={240}
          />
        </Field>
        <Field
          label={t("org.drawer.manager")}
          hint={t("org.drawer.managerHint")}
        >
          <Select
            value={managerId}
            onChange={(next) => {
              setManagerId(next);
              setError(null);
            }}
            options={managerOptions}
            disabled={!deptId}
            aria-label={t("org.drawer.manager")}
            className="ui-ring h-control-lg w-full rounded-lg bg-input-bg px-2.5 text-text ui-type-body disabled:opacity-50"
            minMenuWidth={240}
          />
        </Field>
        {error && (
          <div className="rounded-lg border border-warning/30 bg-warning-bg px-2.5 py-1.5 ui-type-sub text-warning">
            {error}
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <span className="ui-type-sub font-medium text-text-muted">
            {t("org.drawer.reports")}
          </span>
          <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-border bg-input-bg p-2">
            {reports.length === 0 ? (
              <span className="px-0.5 ui-type-sub text-text-faint">
                {t("org.drawer.reportsEmpty")}
              </span>
            ) : (
              reports.map((report) => (
                <span
                  key={report.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 py-0.5 pl-1 pr-2 ui-type-sub text-text"
                >
                  <EmployeeAvatar employee={report} size={18} />
                  {report.name}
                </span>
              ))
            )}
          </div>
        </div>
        <Field label={t("org.drawer.desc")}>
          <p className="ui-type-note leading-relaxed text-text-secondary">
            {employee.description.trim() || t("org.drawer.descEmpty")}
          </p>
        </Field>
        <div className="flex items-start gap-2 rounded-lg border border-border bg-surface-hover/40 px-2.5 py-2 ui-type-sub leading-relaxed text-text-muted">
          <Network className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-hover" aria-hidden />
          <span>{t("org.drawer.info")}</span>
        </div>
      </DrawerBody>
      <DrawerFooter>
        <Button variant="ghost" onClick={onClose} disabled={saving}>
          {t("common.cancel")}
        </Button>
        <Button variant="primary" onClick={() => void handleSave()} loading={saving}>
          {t("org.drawer.save")}
        </Button>
      </DrawerFooter>
    </Drawer>
  );
}

// ============================================================================
// 主视图
// ============================================================================

export function OrganizationView() {
  const t = useT();
  const summary = useOrgStore((s) => s.summary);
  const loading = useOrgStore((s) => s.loading);
  const error = useOrgStore((s) => s.error);
  const load = useOrgStore((s) => s.load);
  const createCompany = useOrgStore((s) => s.createCompany);
  const createUnit = useOrgStore((s) => s.createUnit);
  const updateUnit = useOrgStore((s) => s.updateUnit);
  const deleteUnitAction = useOrgStore((s) => s.deleteUnit);
  const updateCompany = useOrgStore((s) => s.updateCompany);
  const placeEmployee = useOrgStore((s) => s.placeEmployee);

  const [viewMode, setViewMode] = usePersistentState<OrgViewMode>(
    "nova-org-view-mode",
    "map",
    {
      parse: (raw) => (raw === "list" ? "list" : "map"),
      serialize: (value) => value,
    },
  );
  const [focusUnitId, setFocusUnitId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  /** 部门编辑器：新建 / 编辑共用同一弹窗（名称 + 上级组织） */
  const [unitDialog, setUnitDialog] = useState<
    { mode: "create" } | { mode: "edit"; unitId: string } | null
  >(null);
  const [unitName, setUnitName] = useState("");
  const [unitParent, setUnitParent] = useState("");
  const [unitError, setUnitError] = useState<string | null>(null);
  const [unitSaving, setUnitSaving] = useState(false);

  const [companyOpen, setCompanyOpen] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [companyError, setCompanyError] = useState<string | null>(null);
  const [companySaving, setCompanySaving] = useState(false);

  const [newCompanyOpen, setNewCompanyOpen] = useState(false);
  const [newCompanyName, setNewCompanyName] = useState("");
  const [newCompanyError, setNewCompanyError] = useState<string | null>(null);
  const [newCompanySaving, setNewCompanySaving] = useState(false);

  useEffect(() => {
    // 每次进入都重新拉取：员工档案可能在数字员工页被修改过
    void load(true);
  }, [load]);


  /** 已创建公司的快照：公司非空时各区块统一使用这份窄类型 */
  const readySummary: OrgCompanySummary | null =
    summary && summary.company
      ? (summary as OrgCompanySummary)
      : null;
  const orgEmployees = readySummary
    ? readySummary.employees.filter((employee) => Boolean(employee.orgUnitId))
    : [];
  const selectedEmployee = selectedId
    ? (readySummary?.employees.find((employee) => employee.id === selectedId) ??
      null)
    : null;

  const openCreateCompanyDialog = () => {
    setNewCompanyName("");
    setNewCompanyError(null);
    setNewCompanyOpen(true);
  };

  const handleCreateCompany = async () => {
    if (newCompanySaving) return;
    const name = newCompanyName.trim();
    if (!name) {
      setNewCompanyError(t("org.error.nameEmpty"));
      return;
    }
    setNewCompanySaving(true);
    setNewCompanyError(null);
    try {
      await createCompany(name);
      setNewCompanyOpen(false);
      setNewCompanySaving(false);
    } catch (err) {
      setNewCompanyError(errorMessage(err));
      setNewCompanySaving(false);
    }
  };

  const openCompanyDialog = () => {
    if (!readySummary) return;
    setCompanyName(readySummary.company.name);
    setCompanyError(null);
    setCompanyOpen(true);
  };

  const openNewUnitDialog = (parentId?: string) => {
    if (!readySummary) return;
    setUnitDialog({ mode: "create" });
    setUnitName("");
    setUnitParent(parentId ?? readySummary.company.id);
    setUnitError(null);
  };

  const openEditUnitDialog = (unit: OrgUnit) => {
    if (!readySummary) return;
    setUnitDialog({ mode: "edit", unitId: unit.id });
    setUnitName(unit.name);
    setUnitParent(unit.parentId ?? readySummary.company.id);
    setUnitError(null);
  };

  const handleSubmitUnit = async () => {
    if (!readySummary || !unitDialog) return;
    const name = unitName.trim();
    if (!name) {
      setUnitError(t("org.error.nameEmpty"));
      return;
    }
    if (unitSaving) return;
    setUnitSaving(true);
    setUnitError(null);
    try {
      const parentId = unitParent || readySummary.company.id;
      if (unitDialog.mode === "edit") {
        await updateUnit({ id: unitDialog.unitId, name, parentId });
      } else {
        await createUnit(name, parentId);
      }
      setUnitDialog(null);
      setUnitSaving(false);
    } catch (err) {
      setUnitError(errorMessage(err));
      setUnitSaving(false);
    }
  };

  const handleDeleteUnit = async (unit: OrgUnit) => {
    const confirmed = await confirmDialog({
      title: t("org.unit.deleteTitle", { name: unit.name }),
      message: t("org.unit.deleteMessage"),
      confirmLabel: t("common.delete"),
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      await deleteUnitAction(unit.id);
      if (focusUnitId === unit.id) setFocusUnitId(null);
      toast.success(t("org.unit.deleted", { name: unit.name }));
    } catch (err) {
      toast.error(errorMessage(err), 5000);
    }
  };

  const handleSaveCompany = async () => {
    if (!readySummary || companySaving) return;
    const name = companyName.trim();
    if (!name) {
      setCompanyError(t("org.error.nameEmpty"));
      return;
    }
    setCompanySaving(true);
    setCompanyError(null);
    try {
      await updateCompany({ name });
      setCompanyOpen(false);
      setCompanySaving(false);
    } catch (err) {
      setCompanyError(errorMessage(err));
      setCompanySaving(false);
    }
  };

  const handleDropManager = (employeeId: string, managerId: string) => {
    if (!summary) return;
    const employee = summary.employees.find((item) => item.id === employeeId);
    const manager = summary.employees.find((item) => item.id === managerId);
    if (!employee || !manager) return;
    void placeEmployee({
      employeeId,
      orgUnitId: employee.orgUnitId || manager.orgUnitId,
      managerId,
    })
      .then(() =>
        toast.success(
          t("org.drawer.savedManager", {
            name: employee.name,
            manager: manager.name,
          }),
        ),
      )
      .catch((err) => toast.error(errorMessage(err)));
  };

  const handleDropUnit = (employeeId: string, unitId: string) => {
    if (!readySummary) return;
    const employee = readySummary.employees.find((item) => item.id === employeeId);
    const unit =
      unitId === readySummary.company.id
        ? readySummary.company
        : readySummary.units.find((item) => item.id === unitId);
    if (!employee || !unit) return;
    void placeEmployee({
      employeeId,
      orgUnitId: unitId,
      managerId: employee.managerId ?? null,
    })
      .then(() =>
        toast.success(
          t("org.drawer.savedUnit", {
            name: employee.name,
            unit: unit.name,
          }),
        ),
      )
      .catch((err) => toast.error(errorMessage(err)));
  };

  const headerSubtitle = !summary
    ? undefined
    : !readySummary
      ? t("org.boot.headerSub")
      : t("org.header.sub", {
          members: orgEmployees.length,
          units: readySummary.units.length,
        });

  const editingUnitId =
    unitDialog?.mode === "edit" ? unitDialog.unitId : null;
  const excludedParentIds =
    editingUnitId && readySummary
      ? descendantUnitIds(readySummary.units, editingUnitId)
      : null;
  const unitParentOptions: SelectOption[] = readySummary
    ? [
        {
          value: readySummary.company.id,
          label: t("org.newUnit.parentRoot", {
            company: readySummary.company.name,
          }),
        },
        ...readySummary.units
          .filter((unit) => !excludedParentIds?.has(unit.id))
          .map((unit) => ({
            value: unit.id,
            label:
              "— ".repeat(Math.max(0, unitDepth(readySummary.units, unit) - 1)) +
              unit.name,
          })),
      ]
    : [];

  return (
    <Page>
      <PageHeader
        title={readySummary ? readySummary.company.name : t("sidebar.items.organization")}
        hue="blue"
        icon={<Network className="h-4 w-4" />}
        subtitle={headerSubtitle}
        actions={
          readySummary ? (
            <IconButton
              icon={<Settings className="h-4 w-4" />}
              label={t("org.company.title")}
              size="icon"
              onClick={openCompanyDialog}
            />
          ) : undefined
        }
      />

      {!summary && loading ? (
        <div className="flex flex-1 items-center justify-center text-text-muted">
          <Spinner className="h-5 w-5" />
        </div>
      ) : !summary && error ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <ErrorState message={error} onRetry={() => void load(true)} />
        </div>
      ) : summary && !readySummary ? (
        <div className="flex min-h-0 flex-1 items-center justify-center p-6">
          <EmptyState
            icon={<Building2 className="h-5 w-5" />}
            title={t("org.boot.emptyTitle")}
            description={t("org.boot.emptyDesc")}
            action={
              <Button
                variant="primary"
                icon={<Plus className="h-4 w-4" />}
                onClick={openCreateCompanyDialog}
              >
                {t("org.boot.create")}
              </Button>
            }
          />
        </div>
      ) : readySummary ? (
        <div className="flex min-h-0 flex-1">
          <OrgNav
            summary={readySummary}
            focusUnitId={focusUnitId}
            query={query}
            onQueryChange={setQuery}
            onFocus={setFocusUnitId}
            onSelectEmployee={setSelectedId}
            onNewSubUnit={(parentId) => openNewUnitDialog(parentId)}
            onEditUnit={openEditUnitDialog}
            onDeleteUnit={(unit) => void handleDeleteUnit(unit)}
            onEditCompany={openCompanyDialog}
          />

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border px-4">
              <div className="flex min-w-0 items-center gap-1.5 ui-type-note text-text-muted">
                {focusUnitId && readySummary.units.some((unit) => unit.id === focusUnitId) ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setFocusUnitId(null)}
                      className="rounded-md px-1 py-0.5 hover:bg-surface-hover hover:text-text"
                    >
                      {readySummary.company.name}
                    </button>
                    {unitPath(readySummary.units, readySummary.units.find((unit) => unit.id === focusUnitId)!).map(
                      (name, index) => (
                        <span key={`${name}-${index}`} className="flex items-center gap-1.5">
                          <ChevronRight className="h-3 w-3 text-text-faint" aria-hidden />
                          <span className="font-medium text-text">{name}</span>
                        </span>
                      ),
                    )}
                    <span className="ml-1 ui-type-sub text-text-faint">
                      {t("org.memberCount", {
                        count: orgEmployees.filter((employee) => {
                          const set = descendantUnitIds(
                            readySummary.units,
                            focusUnitId,
                          );
                          return employee.orgUnitId && set.has(employee.orgUnitId);
                        }).length,
                      })}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="font-medium text-text">
                      {t("org.crumb.all")}
                    </span>
                    <span className="ml-1 ui-type-sub text-text-faint">
                      {t("org.crumb.summary", {
                        count: orgEmployees.length,
                        units: readySummary.units.length,
                      })}
                    </span>
                  </>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <SegmentedTabs<OrgViewMode>
                  size="md"
                  className="h-10 items-stretch [&_[data-slot=segmented-tab]]:px-4"
                  options={[
                    {
                      id: "map",
                      label: t("org.view.map"),
                      icon: <Network className="h-3.5 w-3.5" />,
                    },
                    {
                      id: "list",
                      label: t("org.view.list"),
                      icon: <ListTree className="h-3.5 w-3.5" />,
                    },
                  ]}
                  value={viewMode}
                  onChange={setViewMode}
                />
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Plus className="h-3.5 w-3.5" />}
                  onClick={() => openNewUnitDialog(focusUnitId ?? undefined)}
                >
                  {t("org.toolbar.newUnit")}
                </Button>
              </div>
            </div>

            <div
              className="relative min-h-0 flex-1 overflow-hidden"
              style={{
                backgroundImage:
                  "radial-gradient(circle at 50% 0%, color-mix(in srgb, var(--c-accent) 8%, transparent) 0%, transparent 46%), radial-gradient(circle, color-mix(in srgb, var(--c-text) 6%, transparent) 1px, transparent 1.2px)",
                backgroundSize: "auto, 22px 22px",
              }}
            >
              <div className="absolute inset-0 flex overflow-hidden">
                {viewMode === "list" ? (
                  <OrgTreeList
                    summary={readySummary}
                    focusUnitId={focusUnitId}
                    query={query}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    onDropManager={handleDropManager}
                    onDropUnit={handleDropUnit}
                  />
                ) : (
                <OrgChart
                  summary={readySummary}
                  focusUnitId={focusUnitId}
                  query={query}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  onDropManager={handleDropManager}
                />
                )}
              </div>
            </div>
            <div className="flex h-8 shrink-0 items-center justify-center gap-1.5 border-t border-border bg-surface/50 ui-type-sub text-text-faint">
              {viewMode === "list" ? t("org.list.hint") : t("org.chart.hint")}
            </div>
          </div>
        </div>
      ) : null}

      {readySummary && selectedEmployee && (
        <OrgMemberDrawer
          key={`${selectedEmployee.id}-${selectedEmployee.orgUnitId ?? ""}-${selectedEmployee.managerId ?? ""}`}
          summary={readySummary}
          employee={selectedEmployee}
          onClose={() => setSelectedId(null)}
          onSaved={(message) => toast.success(message)}
        />
      )}

      {/* 新建 / 编辑部门 */}
      <Dialog
        open={unitDialog !== null}
        onClose={() => setUnitDialog(null)}
        title={
          unitDialog?.mode === "edit"
            ? t("org.unit.editTitle")
            : t("org.newUnit.title")
        }
        description={
          unitDialog?.mode === "edit"
            ? t("org.unit.editDesc")
            : t("org.newUnit.sub")
        }
        width="sm"
      >
        <div className="flex flex-col gap-3">
          <Field label={t("org.newUnit.name")} required>
            <TextInput
              value={unitName}
              onChange={(event) => {
                setUnitName(event.target.value);
                setUnitError(null);
              }}
              placeholder={t("org.newUnit.namePlaceholder")}
              maxLength={60}
              autoFocus
              onKeyDown={(event) => {
                if (event.key === "Enter") void handleSubmitUnit();
              }}
            />
          </Field>
          <Field label={t("org.newUnit.parent")}>
            <Select
              value={unitParent || (readySummary?.company.id ?? "")}
              onChange={setUnitParent}
              options={unitParentOptions}
              aria-label={t("org.newUnit.parent")}
              className="ui-ring h-control-lg w-full rounded-lg bg-input-bg px-2.5 text-text ui-type-body"
            />
          </Field>
          {unitError && (
            <div className="rounded-lg border border-warning/30 bg-warning-bg px-2.5 py-1.5 ui-type-sub text-warning">
              {unitError}
            </div>
          )}
        </div>
        <DialogActions>
          <Button variant="ghost" onClick={() => setUnitDialog(null)}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="primary"
            loading={unitSaving}
            onClick={() => void handleSubmitUnit()}
          >
            {unitDialog?.mode === "edit"
              ? t("common.save")
              : t("org.newUnit.confirm")}
          </Button>
        </DialogActions>
      </Dialog>

      {/* 公司设置 */}
      <Dialog
        open={companyOpen}
        onClose={() => setCompanyOpen(false)}
        title={t("org.company.title")}
        description={t("org.company.sub")}
        width="sm"
      >
        <div className="flex flex-col gap-3">
          <Field label={t("org.company.name")} required>
            <TextInput
              value={companyName}
              onChange={(event) => {
                setCompanyName(event.target.value);
                setCompanyError(null);
              }}
              maxLength={60}
              autoFocus
              onKeyDown={(event) => {
                if (event.key === "Enter") void handleSaveCompany();
              }}
            />
          </Field>
          {companyError && (
            <div className="rounded-lg border border-warning/30 bg-warning-bg px-2.5 py-1.5 ui-type-sub text-warning">
              {companyError}
            </div>
          )}
          <div className="flex items-start gap-2 rounded-lg border border-border bg-surface-hover/40 px-2.5 py-2 ui-type-sub leading-relaxed text-text-muted">
            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden />
            <span>{t("org.company.info")}</span>
          </div>
        </div>
        <DialogActions>
          <Button variant="ghost" onClick={() => setCompanyOpen(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="primary"
            loading={companySaving}
            onClick={() => void handleSaveCompany()}
          >
            {t("common.save")}
          </Button>
        </DialogActions>
      </Dialog>

      {/* 创建公司（无公司时的引导） */}
      <Dialog
        open={newCompanyOpen}
        onClose={() => setNewCompanyOpen(false)}
        title={t("org.boot.dialogTitle")}
        description={t("org.boot.dialogDesc")}
        width="sm"
      >
        <div className="flex flex-col gap-3">
          <Field label={t("org.company.name")} required>
            <TextInput
              value={newCompanyName}
              onChange={(event) => {
                setNewCompanyName(event.target.value);
                setNewCompanyError(null);
              }}
              placeholder={t("org.boot.namePlaceholder")}
              maxLength={60}
              autoFocus
              onKeyDown={(event) => {
                if (event.key === "Enter") void handleCreateCompany();
              }}
            />
          </Field>
          {newCompanyError && (
            <div className="rounded-lg border border-warning/30 bg-warning-bg px-2.5 py-1.5 ui-type-sub text-warning">
              {newCompanyError}
            </div>
          )}
        </div>
        <DialogActions>
          <Button variant="ghost" onClick={() => setNewCompanyOpen(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="primary"
            loading={newCompanySaving}
            onClick={() => void handleCreateCompany()}
          >
            {t("org.boot.confirm")}
          </Button>
        </DialogActions>
      </Dialog>
    </Page>
  );
}
