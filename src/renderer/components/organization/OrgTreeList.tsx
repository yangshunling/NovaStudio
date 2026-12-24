/**
 * 全员架构树形列表 — 左侧导航中的公司成员结构（公司 → 部门 → 成员）
 *
 * 交互参照经典树形控件（VS Code 资源管理器 / 飞书 · 钉钉通讯录）：
 * - 单色克制风格：部门行用中性灰底区分，悬停浅底、选中淡底加左侧短强调条；
 * - 每级固定 16px 缩进，层级引导线贴齐每层缩进起点，最后一个子项收成半截线；
 * - 公司根节点行提供「新建部门 / 公司设置」菜单；部门行（36px）提供折叠 + 部门名 + 人数 + 「···」菜单；
 * - 成员行（32px）：头像 + 姓名；选中时自动展开祖先部门并滚动到可见；
 * - 底部固定未归属员工入口（可折叠展开、支持搜索过滤）；
 * - 搜索命中关键字高亮；仅支持点击与菜单操作（不响应拖拽）。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Building2,
  ChevronDown,
  FolderPlus,
  MoreHorizontal,
  Network,
  PenLine,
  Settings,
  Trash2,
} from "lucide-react";
import type { OrgCompanySummary, OrgUnit } from "@shared/types";
import { useT } from "../../i18n";
import { cn } from "../../lib/cn";
import { useContextMenu } from "../../hooks/useContextMenu";
import { MenuItem, MenuPanel } from "../ui/Menu";
import { EmployeeAvatar } from "../employees/EmployeeAvatar";
import {
  buildOrgDisplayTree,
  type OrgDisplayNode,
  type OrgDisplayUnitNode,
} from "./OrgTreeModel";

type OrgMenuTarget = { kind: "root" } | { kind: "unit"; unit: OrgUnit };

interface OrgTreeListProps {
  summary: OrgCompanySummary;
  query: string;
  selectedId: string | null;
  onSelect: (employeeId: string) => void;
  onNewSubUnit: (parentId: string) => void;
  onEditUnit: (unit: OrgUnit) => void;
  onDeleteUnit: (unit: OrgUnit) => void;
  onEditCompany: () => void;
}

/** 树形缩进：每级固定步长；列表容器与搜索框共用 px-3，层级引导线贴齐每一层的缩进起点 */
const INDENT_BASE = 0;
const INDENT_STEP = 16;
const GUIDE_OFFSET = INDENT_BASE;

export function OrgTreeList({
  summary,
  query,
  selectedId,
  onSelect,
  onNewSubUnit,
  onEditUnit,
  onDeleteUnit,
  onEditCompany,
}: OrgTreeListProps) {
  const t = useT();
  const { menu, open, close } = useContextMenu<OrgMenuTarget>();
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [unassignedOpen, setUnassignedOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const root = useMemo(
    () => buildOrgDisplayTree(summary, query),
    [summary, query],
  );

  const keyword = query.trim().toLowerCase();

  const unassigned = useMemo(
    () => summary.employees.filter((employee) => !employee.orgUnitId),
    [summary.employees],
  );
  const visibleUnassigned = useMemo(
    () =>
      keyword
        ? unassigned.filter((employee) =>
            `${employee.name} ${employee.role}`.toLowerCase().includes(keyword),
          )
        : unassigned,
    [unassigned, keyword],
  );
  const showUnassignedList =
    unassignedOpen || (Boolean(keyword) && visibleUnassigned.length > 0);

  const toggleCollapse = (unitId: string): void => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(unitId)) next.delete(unitId);
      else next.add(unitId);
      return next;
    });
  };

  /** 选中成员时展开其所有祖先部门，并把该行滚入可视区 */
  useEffect(() => {
    if (!selectedId) return;
    const employee = summary.employees.find((item) => item.id === selectedId);
    if (!employee?.orgUnitId) return;
    const unitById = new Map(summary.units.map((unit) => [unit.id, unit]));
    const ancestors = new Set<string>([summary.company.id]);
    let currentUnit = unitById.get(employee.orgUnitId);
    while (currentUnit && !ancestors.has(currentUnit.id)) {
      ancestors.add(currentUnit.id);
      currentUnit = currentUnit.parentId
        ? unitById.get(currentUnit.parentId)
        : undefined;
    }
    setCollapsedIds((prev) => {
      if (![...ancestors].some((id) => prev.has(id))) return prev;
      const next = new Set(prev);
      for (const id of ancestors) next.delete(id);
      return next;
    });
    const frame = requestAnimationFrame(() => {
      scrollRef.current
        ?.querySelector(`[data-org-employee="${employee.id}"]`)
        ?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [selectedId, summary]);

  /** 搜索关键字高亮 */
  const highlight = (text: string): React.ReactNode => {
    const key = query.trim();
    if (!key) return text;
    const index = text.toLowerCase().indexOf(key.toLowerCase());
    if (index < 0) return text;
    return (
      <>
        {text.slice(0, index)}
        <mark className="rounded-sm bg-accent-soft px-0.5 text-accent-hover">
          {text.slice(index, index + key.length)}
        </mark>
        {text.slice(index + key.length)}
      </>
    );
  };

  /** 岗位标签：中性小圆角描边标签，靠右展示 */
  const renderRole = (role: string): React.ReactNode => {
    if (!role) return null;
    return (
      <span className="inline-flex max-w-[46%] min-w-0 shrink-0 items-center rounded-md border border-border/70 bg-border/30 px-1.5 py-0.5 leading-none ui-type-sub text-text-secondary">
        <span className="truncate">{highlight(role)}</span>
      </span>
    );
  };

  /**
   * 祖先层级引导线：贴齐各层缩进起点。
   * 当前行是同级最后一项时，最近一层只画上半截，形成经典的树形收尾。
   */
  const renderGuides = (depth: number, isLast: boolean): React.ReactNode =>
    Array.from({ length: depth }).map((_, level) => {
      const isParentLevel = level === depth - 1;
      return (
        <span
          key={level}
          aria-hidden
          className={cn(
            "pointer-events-none absolute -top-0.5 w-px bg-border/70",
            isParentLevel && isLast ? "h-[calc(50%+2px)]" : "-bottom-0.5",
          )}
          style={{ left: GUIDE_OFFSET + level * INDENT_STEP }}
        />
      );
    });

  const renderNodes = (
    nodes: OrgDisplayNode[],
    depth: number,
  ): React.ReactNode => (
    <div className="flex flex-col gap-1">
      {nodes.map((node, index) => {
        const isLast = index === nodes.length - 1;
        return node.kind === "unit"
          ? renderUnitRow(node, depth, isLast, depth === 0 && node.id === root.id)
          : renderEmployeeRow(node, depth, isLast);
      })}
    </div>
  );

  /** 公司 / 部门行：折叠箭头 + 名称 + 人数 + 「···」菜单 */
  const renderUnitRow = (
    node: OrgDisplayUnitNode,
    depth: number,
    isLast: boolean,
    isRoot: boolean,
  ): React.ReactNode => {
    const kids = node.children;
    const hasChildren = kids.length > 0;
    const collapsed = collapsedIds.has(node.id);
    const target: OrgMenuTarget = isRoot
      ? { kind: "root" }
      : { kind: "unit", unit: node.unit };
    return (
      <div key={node.id} className="flex flex-col gap-1">
        <div
          style={{ paddingLeft: INDENT_BASE + depth * INDENT_STEP }}
          className="group relative flex h-8 min-w-0 items-center"
        >
          {renderGuides(depth, isLast)}
          <div className="relative flex h-full min-w-0 flex-1 items-center gap-0.5 rounded-md border border-border/80 bg-border/50 pr-1.5 transition-colors hover:bg-border/70">
            {hasChildren ? (
              <button
                type="button"
                aria-label={t(collapsed ? "org.chart.expand" : "org.chart.collapse")}
                title={t(collapsed ? "org.chart.expand" : "org.chart.collapse")}
                aria-expanded={!collapsed}
                onClick={() => toggleCollapse(node.id)}
                className="grid h-6 w-6 shrink-0 place-items-center rounded text-text-faint transition-colors hover:text-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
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
            <button
              type="button"
              onClick={() => {
                if (hasChildren) toggleCollapse(node.id);
              }}
              className="flex h-full min-w-0 flex-1 items-center gap-2 rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              {isRoot ? (
                <Building2
                  className="h-3.5 w-3.5 shrink-0 text-text-muted"
                  aria-hidden
                />
              ) : (
                <Network
                  className="h-3.5 w-3.5 shrink-0 text-text-muted"
                  aria-hidden
                />
              )}
              <span
                className={cn(
                  "min-w-0 flex-1 truncate ui-type-item text-text",
                  isRoot ? "font-semibold" : "font-medium",
                )}
              >
                {highlight(node.unit.name)}
              </span>
              <span className="shrink-0 tabular-nums ui-type-sub text-text-faint transition-opacity group-hover:opacity-0">
                {node.memberCount}
              </span>
            </button>
            <button
              type="button"
              aria-label={t("org.unit.more")}
              title={t("org.unit.more")}
              onClick={(event) => {
                event.stopPropagation();
                const rect = event.currentTarget.getBoundingClientRect();
                open(
                  target,
                  Math.max(8, rect.right - 200),
                  rect.bottom + 4,
                );
              }}
              className="absolute right-1 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded text-text-faint opacity-0 transition hover:text-text focus-visible:opacity-100 group-hover:opacity-100"
            >
              <MoreHorizontal className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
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
              {renderNodes(kids, depth + 1)}
            </div>
          </div>
        )}
      </div>
    );
  };

  /** 成员行：头像 + 姓名 */
  const renderEmployeeRow = (
    node: Extract<OrgDisplayNode, { kind: "employee" }>,
    depth: number,
    isLast: boolean,
  ): React.ReactNode => {
    const employee = node.employee;
    const selected = selectedId === employee.id;
    return (
      <div
        key={node.id}
        style={{ paddingLeft: INDENT_BASE + depth * INDENT_STEP }}
        className="relative flex h-7 min-w-0 items-center"
      >
        {renderGuides(depth, isLast)}
        <div
          role="button"
          tabIndex={0}
          data-org-employee={employee.id}
          onClick={() => onSelect(employee.id)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              onSelect(employee.id);
            }
          }}
          title={
            node.managerName
              ? t("org.unit.reportTo", { name: node.managerName })
              : t("org.unit.topLevel")
          }
          className={cn(
            "relative flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md pr-3 outline-none transition-colors",
            "focus-visible:ring-2 focus-visible:ring-accent/40",
            selected ? "bg-selected" : "hover:bg-surface-hover",
          )}
        >
          {selected && (
            <span
              aria-hidden
              className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r-full bg-accent"
            />
          )}
          <EmployeeAvatar employee={employee} size={20} className="rounded-md" />
          <span
            className={cn(
              "min-w-0 flex-1 truncate ui-type-body text-text",
              selected && "font-medium",
            )}
          >
            {highlight(employee.name)}
          </span>
          {renderRole(employee.role)}
        </div>
      </div>
    );
  };

  const menuTarget = menu?.value ?? null;

  return (
    <>
      {/* 侧栏列表隐藏滚动条占位，保证行宽与上方搜索框对齐 */}
      <div
        ref={scrollRef}
        className="ui-scroll-hidden relative flex min-h-0 flex-1 flex-col overflow-auto"
      >
        <div className="w-full px-3 py-2">
          {renderNodes([root], 0)}
          {root.children.length === 0 && (
            <div
              className="py-8 text-center ui-type-note text-text-muted"
              style={{ paddingLeft: INDENT_BASE + INDENT_STEP }}
            >
              {keyword ? t("org.list.noMatch") : t("org.list.empty")}
            </div>
          )}
        </div>
      </div>

      {unassigned.length > 0 && (
        <div className="shrink-0 border-t border-border/70 px-3 py-1.5">
          <button
            type="button"
            aria-expanded={showUnassignedList}
            onClick={() => setUnassignedOpen((value) => !value)}
            className="flex h-7 w-full items-center gap-1.5 rounded-md px-1.5 text-left text-text-muted outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 shrink-0 text-text-faint transition-transform duration-[var(--c-motion-base)] ease-enter",
                !showUnassignedList && "-rotate-90",
              )}
              aria-hidden
            />
            <span className="min-w-0 flex-1 truncate ui-type-note">
              {t("org.list.unassigned")}
            </span>
            <span className="shrink-0 tabular-nums ui-type-sub text-text-faint">
              {keyword
                ? `${visibleUnassigned.length}/${unassigned.length}`
                : unassigned.length}
            </span>
          </button>
          {showUnassignedList && (
            <div className="mt-1 flex flex-col gap-1">
              {visibleUnassigned.length === 0 ? (
                <div className="px-2 py-2 ui-type-sub text-text-faint">
                  {t("org.list.noMatch")}
                </div>
              ) : (
                visibleUnassigned.map((employee) => {
                  const selected = selectedId === employee.id;
                  return (
                    <button
                      key={employee.id}
                      type="button"
                      onClick={() => onSelect(employee.id)}
                      className={cn(
                        "relative flex h-7 w-full items-center gap-2 rounded-md px-1.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent/40",
                        selected ? "bg-selected" : "hover:bg-surface-hover",
                      )}
                    >
                      {selected && (
                        <span
                          aria-hidden
                          className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r-full bg-accent"
                        />
                      )}
                      <EmployeeAvatar
                        employee={employee}
                        size={20}
                        className="rounded-md"
                      />
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate ui-type-body text-text",
                          selected && "font-medium",
                        )}
                      >
                        {highlight(employee.name)}
                      </span>
                      {renderRole(employee.role)}
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {menu && menuTarget && (
        <MenuPanel onClose={close} x={menu.x} y={menu.y}>
          {menuTarget.kind === "root" ? (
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
                icon={Settings}
                label={t("org.company.title")}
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
