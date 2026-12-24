/**
 * 组织图谱（树状视图）— 直接展示成员之间的上下级汇报关系
 *
 * 节点就是成员本人，连线表示「直接上级 → 直接下属」，不插入部门节点；
 * 部门仅作为成员卡片上的归属标签展示。画布支持滚轮缩放、空白处拖拽平移，
 * 拖动成员到另一人上可调整直接上级，节点底部按钮可收起 / 展开直接下属。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Crown, GripVertical, ZoomIn, ZoomOut } from "lucide-react";
import type {
  DigitalEmployee,
  OrgCompanySummary,
} from "@shared/types";
import { useT } from "../../i18n";
import { cn } from "../../lib/cn";
import { EmployeeAvatar } from "../employees/EmployeeAvatar";
import { deptLabelOf, isDescendant, unitTone } from "./OrgTreeModel";

const NODE_W = 220;
const NODE_H = 124;
const GAP_X = 24;
const GAP_Y = 46;
const PAD_X = 56;
const PAD_TOP = 24;
const MIN_SCALE = 0.35;
const MAX_SCALE = 2.5;
/** 打开视图时的默认缩放比例 */
const INITIAL_SCALE = 0.9;

/** 圆角折线：上级底部 → 中点水平 → 下级顶部 */
function edgePath(x1: number, y1: number, x2: number, y2: number): string {
  if (Math.abs(x2 - x1) < 1) return `M ${x1} ${y1} V ${y2}`;
  const midY = y1 + (y2 - y1) / 2;
  const dir = x2 > x1 ? 1 : -1;
  const radius = Math.min(10, Math.abs(x2 - x1) / 2, (y2 - y1) / 4);
  return [
    `M ${x1} ${y1}`,
    `V ${midY - radius}`,
    `Q ${x1} ${midY} ${x1 + dir * radius} ${midY}`,
    `H ${x2 - dir * radius}`,
    `Q ${x2} ${midY} ${x2} ${midY + radius}`,
    `V ${y2}`,
  ].join(" ");
}

interface OrgChartProps {
  summary: OrgCompanySummary;
  query: string;
  selectedId: string | null;
  onSelect: (employeeId: string) => void;
  onDropManager: (employeeId: string, managerId: string) => void;
}

export function OrgChart({
  summary,
  query,
  selectedId,
  onSelect,
  onDropManager,
}: OrgChartProps) {
  const t = useT();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());

  const toggleCollapse = (employeeId: string): void => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(employeeId)) next.delete(employeeId);
      else next.add(employeeId);
      return next;
    });
  };

  // ---- 画布视图：滚轮缩放、拖拽空白处平移 ----
  const viewportRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, scale: 1 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const [viewportSize, setViewportSize] = useState({ w: 0, h: 0 });
  const [panning, setPanning] = useState(false);
  const suppressClickRef = useRef(false);

  const orgEmployees = useMemo(
    () => summary.employees.filter((employee) => Boolean(employee.orgUnitId)),
    [summary.employees],
  );

  const layout = useMemo(() => {
    const byId = new Map(orgEmployees.map((employee) => [employee.id, employee]));
    const keyword = query.trim().toLowerCase();

    // 搜索：先筛出命中成员；保留命中成员的上级链作为上下文
    const matchedIds = new Set<string>();
    const activeSet = new Set<string>(
      orgEmployees
        .filter((employee) => {
          if (!keyword) return true;
          const hay = `${employee.name} ${employee.role} ${deptLabelOf(summary, employee)}`.toLowerCase();
          if (!hay.includes(keyword)) return false;
          matchedIds.add(employee.id);
          return true;
        })
        .map((employee) => employee.id),
    );
    if (keyword) {
      for (const id of [...activeSet]) {
        let cur = byId.get(id);
        const seen = new Set<string>();
        while (cur && cur.managerId && !seen.has(cur.id)) {
          seen.add(cur.id);
          const manager = byId.get(cur.managerId);
          if (!manager) break;
          activeSet.add(manager.id);
          cur = manager;
        }
      }
    }

    const visibleEmployees = orgEmployees.filter((employee) => activeSet.has(employee.id));
    const childrenMap = new Map<string, DigitalEmployee[]>();
    const roots: DigitalEmployee[] = [];
    for (const employee of visibleEmployees) {
      const manager =
        employee.managerId && employee.managerId !== employee.id
          ? byId.get(employee.managerId)
          : undefined;
      if (manager && activeSet.has(manager.id)) {
        const list = childrenMap.get(manager.id) ?? [];
        list.push(employee);
        childrenMap.set(manager.id, list);
      } else {
        roots.push(employee);
      }
    }

    const activeChildrenOf = (employeeId: string): DigitalEmployee[] =>
      collapsedIds.has(employeeId) ? [] : (childrenMap.get(employeeId) ?? []);

    const widthMemo = new Map<string, number>();
    const sw = (id: string): number => {
      const cached = widthMemo.get(id);
      if (cached !== undefined) return cached;
      const kids = activeChildrenOf(id);
      let width = NODE_W;
      if (kids.length > 0) {
        const sum =
          kids.reduce((acc, kid) => acc + sw(kid.id), 0) +
          GAP_X * (kids.length - 1);
        width = Math.max(width, sum);
      }
      widthMemo.set(id, width);
      return width;
    };

    const pos = new Map<string, { x: number; y: number }>();
    const visible: DigitalEmployee[] = [];
    const edges: Array<{ key: string; from: string; to: string }> = [];
    let maxDepth = 0;

    const place = (employee: DigitalEmployee, left: number, depth: number): void => {
      const width = sw(employee.id);
      const kids = activeChildrenOf(employee.id);
      pos.set(employee.id, {
        x: Math.round(left + width / 2 - NODE_W / 2),
        y: PAD_TOP + depth * (NODE_H + GAP_Y),
      });
      visible.push(employee);
      if (depth > maxDepth) maxDepth = depth;
      if (kids.length > 0) {
        const totalKids =
          kids.reduce((acc, kid) => acc + sw(kid.id), 0) +
          GAP_X * (kids.length - 1);
        let cursor = left + (width - totalKids) / 2;
        for (const kid of kids) {
          edges.push({ key: `${employee.id}>${kid.id}`, from: employee.id, to: kid.id });
          place(kid, cursor, depth + 1);
          cursor += sw(kid.id) + GAP_X;
        }
      }
    };

    // 以 x = 0 为水平中心排布：收起 / 展开时只引起节点相对中心收缩，视角不变
    const totalRootsWidth =
      roots.length > 0
        ? roots.reduce((sum, root) => sum + sw(root.id), 0) +
          GAP_X * 2 * (roots.length - 1)
        : 0;
    let cursor = -totalRootsWidth / 2;
    for (const root of roots) {
      place(root, cursor, 0);
      cursor += sw(root.id) + GAP_X * 2;
    }
    const width = totalRootsWidth;
    const height =
      roots.length > 0
        ? PAD_TOP * 2 + (maxDepth + 1) * NODE_H + maxDepth * GAP_Y
        : PAD_TOP * 2;

    return { pos, visible, childrenMap, edges, width, height, matchedIds };
  }, [summary, orgEmployees, query, collapsedIds]);

  const { pos, visible, childrenMap, edges, width, height, matchedIds } = layout;
  const svgSpan = Math.max(width, NODE_W);

  /** 悬停优先、否则选中的成员，其到根节点的整条汇报链高亮 */
  const highlightedIds = useMemo(() => {
    const ids = new Set<string>();
    const targetId = hoveredId ?? selectedId;
    if (!targetId) return ids;
    const byId = new Map(orgEmployees.map((employee) => [employee.id, employee]));
    const seen = new Set<string>();
    let cur = byId.get(targetId);
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      ids.add(cur.id);
      cur = cur.managerId ? byId.get(cur.managerId) : undefined;
    }
    return ids;
  }, [hoveredId, selectedId, orgEmployees]);

  const directReportsCount = (id: string): number => childrenMap.get(id)?.length ?? 0;

  // 容器尺寸监听
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => setViewportSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /** 自适应铺满可视区：内容较小时居中，较大时按比例缩放并保留边距 */
  const fitView = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    const vw = el.clientWidth;
    const vh = el.clientHeight;
    if (!vw || !vh) return;
    const contentWidth = Math.max(width, NODE_W) + PAD_X * 2;
    const scale = Math.min(
      1,
      Math.max(MIN_SCALE, Math.min((vw - 64) / contentWidth, (vh - 64) / height)),
    );
    setView({
      scale,
      x: vw / 2,
      y: Math.max(24, (vh - height * scale) / 2),
    });
  }, [width, height]);

  const fitViewRef = useRef(fitView);
  fitViewRef.current = fitView;

  // 首次打开组织视图时默认以 90% 比例居中展示；节点收起 / 展开不改变当前视角
  const fittedRef = useRef(false);
  useEffect(() => {
    if (fittedRef.current || !viewportSize.w || !viewportSize.h) return;
    fittedRef.current = true;
    setView({
      scale: INITIAL_SCALE,
      x: viewportSize.w / 2,
      y: Math.max(24, (viewportSize.h - height * INITIAL_SCALE) / 2),
    });
  }, [viewportSize.w, viewportSize.h, height]);

  // 搜索变化时：有命中则把第一张命中卡片居中，清空搜索时重新适配
  const firstQueryRef = useRef(true);
  useEffect(() => {
    if (firstQueryRef.current) {
      firstQueryRef.current = false;
      return;
    }
    const frame = requestAnimationFrame(() => {
      const keyword = query.trim();
      if (!keyword) {
        fitViewRef.current();
        return;
      }
      const el = viewportRef.current;
      if (!el) return;
      const first = visible.find((employee) => matchedIds.has(employee.id));
      const point = first ? pos.get(first.id) : undefined;
      const vw = el.clientWidth;
      const vh = el.clientHeight;
      if (!first || !point || !vw || !vh) return;
      const contentWidth = Math.max(width, NODE_W) + PAD_X * 2;
      const scale = Math.min(
        1,
        Math.max(MIN_SCALE, Math.min((vw - 64) / contentWidth, (vh - 64) / height)),
      );
      setView({
        scale,
        x: vw / 2 - (point.x + NODE_W / 2) * scale,
        y: vh / 2 - (point.y + NODE_H / 2) * scale,
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [query]);

  // 滚轮缩放（以指针位置为中心）
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      const factor = Math.exp(-event.deltaY * 0.0015);
      setView((prev) => {
        const nextScale = Math.min(
          MAX_SCALE,
          Math.max(MIN_SCALE, prev.scale * factor),
        );
        const k = nextScale / prev.scale;
        return {
          scale: nextScale,
          x: px - (px - prev.x) * k,
          y: py - (py - prev.y) * k,
        };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  /** 在画布空白处按住左键拖拽平移 */
  const handleViewportMouseDown = (event: React.MouseEvent) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("[data-org-card], button, a, input, textarea, select")) return;
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const origin = viewRef.current;
    suppressClickRef.current = true;
    setPanning(true);
    const onMove = (moveEvent: MouseEvent) => {
      setView({
        ...origin,
        x: origin.x + (moveEvent.clientX - startX),
        y: origin.y + (moveEvent.clientY - startY),
      });
    };
    const onUp = () => {
      setPanning(false);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      requestAnimationFrame(() => {
        suppressClickRef.current = false;
      });
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  /** 以可视区中心缩放（底部缩放按钮使用） */
  const zoomBy = (factor: number) => {
    const el = viewportRef.current;
    if (!el) return;
    const cx = el.clientWidth / 2;
    const cy = el.clientHeight / 2;
    setView((prev) => {
      const nextScale = Math.min(
        MAX_SCALE,
        Math.max(MIN_SCALE, prev.scale * factor),
      );
      const k = nextScale / prev.scale;
      return {
        scale: nextScale,
        x: cx - (cx - prev.x) * k,
        y: cy - (cy - prev.y) * k,
      };
    });
  };

  const clearDrag = () => {
    setDraggingId(null);
    setDragOverId(null);
  };

  return (
    <div
      ref={viewportRef}
      onMouseDown={handleViewportMouseDown}
      className={cn(
        "relative flex min-h-0 flex-1 overflow-hidden",
        "cursor-grab select-none",
        panning && "cursor-grabbing [&_*]:cursor-grabbing",
      )}
    >
      <div
        className="absolute left-0 top-0 origin-top-left"
        style={{
          width: 0,
          height,
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
        }}
      >
        <svg
          className="pointer-events-none absolute overflow-visible"
          style={{ left: -svgSpan / 2 - 24, top: 0 }}
          width={svgSpan + 48}
          height={height}
          viewBox={`${-svgSpan / 2 - 24} 0 ${svgSpan + 48} ${height}`}
          aria-hidden
        >
          {edges.map((edge) => {
            const parent = pos.get(edge.from);
            const child = pos.get(edge.to);
            if (!parent || !child) return null;
            const d = edgePath(
              parent.x + NODE_W / 2,
              parent.y + NODE_H,
              child.x + NODE_W / 2,
              child.y,
            );
            const hot =
              highlightedIds.has(edge.from) && highlightedIds.has(edge.to);
            if (!hot) {
              return (
                <path
                  key={edge.key}
                  d={d}
                  fill="none"
                  stroke="var(--c-border-strong)"
                  strokeWidth={1.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={0.72}
                  className="transition-[stroke,opacity]"
                />
              );
            }
            // 高亮的汇报链：底层淡实线 + 沿「下属 → 上级」方向向上流动的强调色光段
            return (
              <g key={edge.key}>
                <path
                  d={d}
                  fill="none"
                  stroke="var(--c-accent)"
                  strokeWidth={1.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={0.28}
                />
                <path
                  d={d}
                  fill="none"
                  stroke="var(--c-accent)"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray="8 16"
                  opacity={0.55}
                  className="ui-subagent-flow ui-subagent-flow-glow"
                  style={{ animationDirection: "reverse" }}
                />
                <path
                  d={d}
                  fill="none"
                  stroke="var(--c-accent)"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray="8 16"
                  className="ui-subagent-flow"
                  style={{ animationDirection: "reverse" }}
                />
              </g>
            );
          })}
        </svg>

        {visible.map((employee) => {
          const point = pos.get(employee.id);
          if (!point) return null;
          const reports = directReportsCount(employee.id);
          const collapsed = collapsedIds.has(employee.id);
          const tone = unitTone(summary, employee.orgUnitId);
          const dept = deptLabelOf(summary, employee);
          const selected = selectedId === employee.id;
          const dragOver = dragOverId === employee.id;
          const matched = matchedIds.has(employee.id);
          const onPath = highlightedIds.has(employee.id);
          return (
            <div
              key={employee.id}
              className="ui-msg-in absolute transition-[left,top] duration-[var(--c-motion-slow)] ease-enter"
              style={{
                left: point.x,
                top: point.y,
                width: NODE_W,
                zIndex: dragOver ? 20 : undefined,
              }}
            >
              <div
                role="button"
                tabIndex={0}
                draggable
                data-org-card
                data-org-employee={employee.id}
                onMouseEnter={() => setHoveredId(employee.id)}
                onMouseLeave={() => {
                  setHoveredId((current) => (current === employee.id ? null : current));
                }}
                onClick={() => {
                  if (suppressClickRef.current) return;
                  onSelect(employee.id);
                }}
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
                  setHoveredId(null);
                }}
                onDragEnd={clearDrag}
                onDragOver={(event) => {
                  if (!draggingId || draggingId === employee.id) return;
                  if (isDescendant(orgEmployees, employee.id, draggingId)) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  if (dragOverId !== employee.id) setDragOverId(employee.id);
                }}
                onDragLeave={() => {
                  if (dragOverId === employee.id) setDragOverId(null);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  if (!draggingId || draggingId === employee.id) return;
                  if (isDescendant(orgEmployees, employee.id, draggingId)) return;
                  const dragged = draggingId;
                  clearDrag();
                  onDropManager(dragged, employee.id);
                }}
                style={{
                  height: NODE_H,
                  // ui-card-material 的材质样式优先级高于工具类，拖拽落点用内联样式确保视觉足够醒目
                  ...(dragOver
                    ? {
                        borderColor: "var(--c-accent)",
                        background: "var(--c-accent-soft)",
                        boxShadow:
                          "0 0 0 2px var(--c-accent), 0 0 0 6px var(--c-accent-soft)",
                        transform: "scale(1.06)",
                        zIndex: 20,
                      }
                    : {}),
                }}
                className={cn(
                  "ui-card-material group relative flex cursor-grab flex-col overflow-hidden rounded-xl border px-4 pb-4 pt-3.5 text-left outline-none transition-[border-color,box-shadow,transform,opacity] duration-[var(--c-motion-fast)] ease-enter active:cursor-grabbing",
                  "hover:-translate-y-0.5 hover:border-border-strong hover:shadow-[var(--c-hover-shadow)] focus-visible:ring-2 focus-visible:ring-accent/40",
                  selected
                    ? "border-accent shadow-[0_0_0_3px_var(--c-accent-soft),var(--c-raised-shadow)]"
                    : matched
                      ? "border-accent/70 shadow-[0_0_0_2px_var(--c-accent-soft),var(--c-raised-shadow)]"
                      : onPath
                        ? "border-accent/50"
                        : "border-border",
                  dragOver && "border-dashed",
                  draggingId === employee.id && "opacity-40",
                  draggingId && !dragOver && draggingId !== employee.id && "opacity-60",
                )}
              >
                {dragOver ? (
                  <span className="pointer-events-none absolute right-1.5 top-1.5 z-10 rounded-full bg-accent px-1.5 py-0.5 leading-none ui-type-sub font-medium text-accent-foreground shadow-[var(--c-shadow-sm)]">
                    {t("org.chart.dropHint")}
                  </span>
                ) : (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute right-1.5 top-1.5 text-text-faint opacity-0 transition-opacity group-hover:opacity-100"
                  >
                    <GripVertical className="h-3.5 w-3.5" />
                  </span>
                )}
                <div className="relative flex min-w-0 items-center gap-3">
                  <EmployeeAvatar
                    employee={employee}
                    size={44}
                    className="shadow-[var(--c-shadow-sm)]"
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate ui-type-heading text-text">
                        {employee.name}
                      </span>
                      {reports > 0 && (
                        <Crown
                          className="h-3.5 w-3.5 shrink-0 text-hue-amber"
                          aria-label={t("org.chart.leaderTitle")}
                        />
                      )}
                    </div>
                    <div
                      className={cn(
                        "truncate ui-type-note text-text-secondary",
                        !employee.role && "text-text-faint",
                      )}
                    >
                      {employee.role || "—"}
                    </div>
                  </div>
                </div>
                <div className="relative mt-auto flex min-w-0 items-center gap-1.5 border-t border-border/70 pt-2.5">
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: tone }}
                  />
                  <span className="min-w-0 truncate ui-type-sub text-text-muted">
                    {dept}
                  </span>
                </div>
              </div>
              {reports > 0 && (
                <button
                  type="button"
                  aria-label={t(collapsed ? "org.chart.expand" : "org.chart.collapse")}
                  title={t(collapsed ? "org.chart.expand" : "org.chart.collapse")}
                  aria-expanded={!collapsed}
                  onClick={(event) => {
                    event.stopPropagation();
                    toggleCollapse(employee.id);
                  }}
                  className={cn(
                    "absolute left-1/2 top-full z-20 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center gap-0.5 rounded-full border border-border-strong bg-surface text-text-muted shadow-[var(--c-shadow-sm)] transition-colors hover:border-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
                    // 视觉外再向外扩 8px 的透明热区，降低点击难度
                    "before:absolute before:-inset-2 before:content-['']",
                    collapsed && reports > 0
                      ? "h-6 w-auto min-w-6 px-2 tabular-nums ui-type-sub"
                      : "h-6 w-6",
                  )}
                >
                  <ChevronDown
                    className={cn(
                      "h-3.5 w-3.5 transition-transform duration-[var(--c-motion-base)] ease-enter",
                      collapsed && "-rotate-90",
                    )}
                    aria-hidden
                  />
                  {collapsed && reports > 0 && <span>+{reports}</span>}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {query.trim() && visible.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="rounded-xl border border-border bg-surface/90 px-4 py-2 ui-type-note text-text-muted shadow-[var(--c-shadow-sm)]">
            {t("org.list.noMatch")}
          </span>
        </div>
      )}

      {/* 缩放控制 */}
      <div
        className="ui-glass-strong absolute bottom-4 right-4 z-20 flex items-center gap-0.5 rounded-xl border border-border p-1 shadow-[var(--c-shadow-sm)]"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          aria-label={t("org.chart.zoomOut")}
          title={t("org.chart.zoomOut")}
          onClick={() => zoomBy(1 / 1.2)}
          className="grid h-7 w-7 place-items-center rounded-lg text-text-muted transition-colors hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
        >
          <ZoomOut className="h-3.5 w-3.5" aria-hidden />
        </button>
        <button
          type="button"
          title={t("org.chart.fitView")}
          onClick={fitView}
          className="h-7 min-w-12 rounded-lg px-1 tabular-nums ui-type-sub text-text-secondary transition-colors hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
        >
          {Math.round(view.scale * 100)}%
        </button>
        <button
          type="button"
          aria-label={t("org.chart.zoomIn")}
          title={t("org.chart.zoomIn")}
          onClick={() => zoomBy(1.2)}
          className="grid h-7 w-7 place-items-center rounded-lg text-text-muted transition-colors hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
        >
          <ZoomIn className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>
    </div>
  );
}
