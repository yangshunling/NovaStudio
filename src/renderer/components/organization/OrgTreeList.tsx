/**
 * 组织列表 — 按组织结构（公司 → 部门 → 子部门 → 成员）展开的列表视图
 *
 * 视觉上明确区分两类行：
 * - 部门 / 公司：带部门色浅底、细描边、色条与楼宇图标的「分组行」，可收起 / 展开；
 * - 成员：轻透的人员行，带头像、姓名职位与汇报对象，缩进显示在部门下。
 */

import { useMemo, useState } from "react";
import { Building2, ChevronDown, ListTree, Users } from "lucide-react";
import type { OrgCompanySummary } from "@shared/types";
import { useT } from "../../i18n";
import { cn } from "../../lib/cn";
import { EmployeeAvatar } from "../employees/EmployeeAvatar";
import {
  buildOrgDisplayTree,
  type OrgDisplayNode,
  type OrgDisplayUnitNode,
} from "./OrgTreeModel";
import { isDescendant, unitTone } from "./OrgTreeModel";

interface OrgTreeListProps {
  summary: OrgCompanySummary;
  focusUnitId: string | null;
  query: string;
  selectedId: string | null;
  onSelect: (employeeId: string) => void;
  onDropManager: (employeeId: string, managerId: string) => void;
  onDropUnit: (employeeId: string, unitId: string) => void;
}

export function OrgTreeList({
  summary,
  focusUnitId,
  query,
  selectedId,
  onSelect,
  onDropManager,
  onDropUnit,
}: OrgTreeListProps) {
  const t = useT();
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const tree = useMemo(
    () => buildOrgDisplayTree(summary, focusUnitId, query),
    [summary, focusUnitId, query],
  );

  const orgEmployees = useMemo(
    () => summary.employees.filter((employee) => Boolean(employee.orgUnitId)),
    [summary.employees],
  );

  const toggleCollapse = (unitId: string): void => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(unitId)) next.delete(unitId);
      else next.add(unitId);
      return next;
    });
  };

  const clearDrag = () => {
    setDraggingId(null);
    setDragOverId(null);
  };

  const renderNodes = (nodes: OrgDisplayNode[]): React.ReactNode => (
    <div className="flex flex-col gap-1">
      {nodes.map((node) =>
        node.kind === "unit"
          ? renderUnitRow(node)
          : renderEmployeeRow(node),
      )}
    </div>
  );

  /** 部门 / 公司行：部门色浅底分组条 */
  const renderUnitRow = (node: OrgDisplayUnitNode): React.ReactNode => {
    const kids = node.children;
    const hasChildren = kids.length > 0;
    const collapsed = collapsedIds.has(node.id);
    const tone = unitTone(summary, node.unit.id);
    const dragOver = dragOverId === node.id;
    return (
      <div key={node.id}>
        <div
          role="button"
          tabIndex={0}
          onClick={() => {
            if (hasChildren) toggleCollapse(node.id);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              if (hasChildren) toggleCollapse(node.id);
            }
          }}
          onDragOver={(event) => {
            if (!draggingId) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            if (dragOverId !== node.id) setDragOverId(node.id);
          }}
          onDragLeave={() => {
            if (dragOverId === node.id) setDragOverId(null);
          }}
          onDrop={(event) => {
            event.preventDefault();
            if (!draggingId) return;
            const dragged = draggingId;
            clearDrag();
            onDropUnit(dragged, node.unit.id);
          }}
          style={{
            background: `linear-gradient(90deg, color-mix(in srgb, ${tone} 10%, var(--c-surface-2)) 0%, var(--c-surface-2) 72%)`,
            borderColor: dragOver
              ? "var(--c-accent)"
              : `color-mix(in srgb, ${tone} 26%, var(--c-border))`,
          }}
          className={cn(
            "group relative flex min-w-0 cursor-pointer items-center gap-2.5 overflow-hidden rounded-xl border py-2 pl-4 pr-3 outline-none transition-[translate,box-shadow,border-color] duration-[var(--c-motion-fast)] ease-enter",
            "hover:-translate-y-px hover:shadow-[var(--c-shadow-sm)] focus-visible:ring-2 focus-visible:ring-accent/40",
            dragOver && "border-dashed",
          )}
        >
          <span
            aria-hidden
            className="absolute bottom-2 top-2 left-0 w-[3px] rounded-r-full"
            style={{ backgroundColor: tone }}
          />
          {hasChildren ? (
            <button
              type="button"
              aria-label={t(collapsed ? "org.chart.expand" : "org.chart.collapse")}
              title={t(collapsed ? "org.chart.expand" : "org.chart.collapse")}
              aria-expanded={!collapsed}
              onClick={(event) => {
                event.stopPropagation();
                toggleCollapse(node.id);
              }}
              style={{ color: tone }}
              className="grid h-6 w-6 shrink-0 place-items-center rounded-md transition-colors hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
            >
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 transition-transform duration-[var(--c-motion-base)] ease-enter",
                  collapsed && "-rotate-90",
                )}
                aria-hidden
              />
            </button>
          ) : (
            <span aria-hidden className="h-6 w-6 shrink-0" />
          )}
          <span
            className="grid h-7 w-7 shrink-0 place-items-center rounded-lg"
            style={{
              backgroundColor: `color-mix(in srgb, ${tone} 18%, transparent)`,
              color: tone,
            }}
          >
            <Building2 className="h-3.5 w-3.5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1 truncate ui-type-note font-semibold text-text">
            {node.unit.name}
          </span>
          {node.isRoot && (
            <span
              className="shrink-0 rounded px-1.5 leading-4 ui-type-sub font-medium"
              style={{
                color: tone,
                backgroundColor: `color-mix(in srgb, ${tone} 14%, transparent)`,
              }}
            >
              {t("org.unit.rootBadge")}
            </span>
          )}
          {node.subUnitCount > 0 && (
            <span className="hidden shrink-0 tabular-nums ui-type-sub text-text-muted sm:inline">
              {t("org.unit.subCount", { count: node.subUnitCount })}
            </span>
          )}
          <span
            className="inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 leading-5 tabular-nums ui-type-sub font-medium"
            style={{
              color: tone,
              backgroundColor: `color-mix(in srgb, ${tone} 13%, transparent)`,
            }}
          >
            <Users className="h-2.5 w-2.5" aria-hidden />
            {node.memberCount}
          </span>
        </div>
        {hasChildren && (
          <div
            aria-hidden={collapsed}
            className={cn(
              "grid transition-[grid-template-rows,opacity] duration-[var(--c-motion-base)] ease-enter",
              collapsed
                ? "pointer-events-none grid-rows-[0fr] opacity-0"
                : "grid-rows-[1fr] opacity-100",
            )}
          >
            <div className="min-h-0 overflow-hidden">
              <div
                className="ml-[23px] mt-1 flex flex-col gap-0.5 border-l pl-2.5"
                style={{
                  borderColor: `color-mix(in srgb, ${tone} 26%, var(--c-border))`,
                }}
              >
                {renderNodes(kids)}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  /** 成员行：轻透的人员条目 */
  const renderEmployeeRow = (
    node: Extract<OrgDisplayNode, { kind: "employee" }>,
  ): React.ReactNode => {
    const employee = node.employee;
    const selected = selectedId === employee.id;
    const dragOver = dragOverId === node.id;
    return (
      <div
        key={node.id}
        role="button"
        tabIndex={0}
        draggable
        onClick={() => onSelect(employee.id)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onSelect(employee.id);
          }
        }}
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", employee.id);
          setDraggingId(employee.id);
        }}
        onDragEnd={clearDrag}
        onDragOver={(event) => {
          if (!draggingId || draggingId === employee.id) return;
          if (isDescendant(orgEmployees, employee.id, draggingId)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          if (dragOverId !== node.id) setDragOverId(node.id);
        }}
        onDragLeave={() => {
          if (dragOverId === node.id) setDragOverId(null);
        }}
        onDrop={(event) => {
          event.preventDefault();
          if (!draggingId || draggingId === employee.id) return;
          if (isDescendant(orgEmployees, employee.id, draggingId)) return;
          const dragged = draggingId;
          clearDrag();
          onDropManager(dragged, employee.id);
        }}
        className={cn(
          "flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border border-transparent px-2.5 py-1.5 outline-none transition-[background-color,border-color,opacity]",
          "hover:border-border/70 hover:bg-surface-hover/50 focus-visible:ring-2 focus-visible:ring-accent/40",
          selected && "border-accent/30 bg-selected ring-1 ring-inset ring-accent/25",
          dragOver && "border-dashed border-accent bg-accent-soft",
          draggingId === employee.id && "opacity-45",
        )}
      >
        <EmployeeAvatar employee={employee} size={30} />
        <div className="flex min-w-0 flex-1 items-baseline gap-2">
          <span
            className={cn(
              "truncate ui-type-note text-text",
              selected && "font-semibold",
            )}
          >
            {employee.name}
          </span>
          <span className="truncate ui-type-sub text-text-muted">
            {employee.role || "—"}
          </span>
        </div>
        <span className="hidden shrink-0 items-center gap-1 truncate ui-type-sub text-text-faint sm:inline-flex">
          <span aria-hidden>↳</span>
          {node.managerName
            ? t("org.unit.reportTo", { name: node.managerName })
            : t("org.unit.topLevel")}
        </span>
      </div>
    );
  };

  return (
    <div className="relative flex min-h-0 flex-1 overflow-auto">
      <div className="mx-auto w-full max-w-[940px] px-8 py-7">
        <div className="overflow-hidden rounded-2xl border border-border bg-surface/40">
          <div className="flex items-center justify-between gap-3 border-b border-border bg-gradient-to-b from-surface-hover/25 to-transparent px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-hover">
                <ListTree className="h-4 w-4" aria-hidden />
              </span>
              <div className="min-w-0">
                <div className="truncate ui-type-item font-semibold text-text">
                  {tree.root.unit.name}
                </div>
                <div className="truncate tabular-nums ui-type-sub text-text-faint">
                  {t("org.crumb.summary", {
                    count: tree.memberCount,
                    units: tree.unitCount,
                  })}
                </div>
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-surface-hover px-2.5 py-0.5 leading-5 tabular-nums ui-type-sub text-text-muted">
              {t("org.memberCount", { count: tree.memberCount })}
            </span>
          </div>
          <div className="p-3">
            {tree.root.children.length === 0 ? (
              <div className="px-3 py-12 text-center ui-type-note text-text-muted">
                {t("org.list.empty")}
              </div>
            ) : (
              renderNodes([tree.root])
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
