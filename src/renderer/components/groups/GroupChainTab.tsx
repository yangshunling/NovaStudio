/**
 * 群聊右侧「协作链路」页签
 *
 * 把本轮用户请求的执行路径画成与原型一致的分支树：
 * - 顶部「用户」根节点，曲线向下连接每一棒；
 * - 用户 @ 的目标 / 自动承接的通用助手 / 成员 @ 接力 / 通用助手分派
 *   按真实调度关系挂到发起者下面；
 * - 节点用状态色区分已完成 / 执行中 / 等待中 / 失败 / 中断，
 *   左上角是执行顺序，右上角是状态标记；
 * - 画布按面板宽度自适应缩放，分支多时支持横向滚动。
 *
 * 数据来源优先使用主进程实时推送的 group:chain 快照；
 * 历史会话 / 应用重启后没有实时快照时，由 deriveGroupChain 按消息重放还原。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import {
  Check,
  CircleDashed,
  CircleStop,
  GitBranch,
  UserRound,
  X,
} from "lucide-react";
import claudeAvatarUrl from "../../assets/claude.png";
import { deriveGroupChain } from "@shared/group-chain";
import type {
  GroupChainItem,
  GroupChainItemStatus,
  GroupChainSnapshot,
  GroupChainSource,
  GroupMemberSummary,
  Message,
} from "@shared/types";
import { cn } from "../../lib/cn";
import { GROUP_ASSISTANT } from "../../lib/default-assistant";
import { avatarInitialTone } from "../../lib/avatar-tone";
import { useT, type TFunction } from "../../i18n";
import { useChatStore } from "../../stores/chat";
import { useGroupsStore } from "../../stores/groups";
import { EmptyState } from "../ui/EmptyState";
import { Spinner } from "../ui/Spinner";

const NO_MESSAGES: readonly Message[] = [];

/** 节点状态对应的卡片样式 */
const NODE_STATE_CLASS: Record<GroupChainItemStatus, string> = {
  running:
    "border-accent bg-accent-soft/40 shadow-[var(--c-shadow-sm)]",
  done: "border-success/40 bg-surface-2",
  queued: "border-dashed border-border-strong bg-surface-2/55 opacity-75",
  failed: "border-error/50 bg-error-bg",
  stopped: "border-border bg-surface-2/55 opacity-65",
};

const SOURCE_LABEL_KEY: Record<GroupChainSource, Parameters<TFunction>[0]> = {
  init: "groups.chain.source.init",
  user: "groups.chain.source.user",
  dispatch: "groups.chain.source.dispatch",
  mention: "groups.chain.source.mention",
  review: "groups.chain.source.review",
};

const STATUS_LABEL_KEY: Record<GroupChainItemStatus, Parameters<TFunction>[0]> = {
  running: "groups.chain.status.running",
  done: "groups.chain.status.done",
  queued: "groups.chain.status.queued",
  failed: "groups.chain.status.failed",
  stopped: "groups.chain.status.stopped",
};

/** 画布几何尺寸（未缩放像素） */
const NODE_W = 132;
const NODE_H = 48;
const ROOT_H = 38;
const GAP_X = 14;
const GAP_Y = 34;
const PAD_X = 14;
const PAD_Y = 14;
/** 自动适应画布时的最小缩放比例（树特别大时仍可拖拽查看） */
const MIN_FIT_SCALE = 0.3;
/** 手动缩放范围 */
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 2.2;

/** 取一条助手消息最后一段非空正文（与主进程解析 @ 的口径一致） */
function lastTextOf(message: Message): string {
  for (let i = message.content.length - 1; i >= 0; i -= 1) {
    const event = message.content[i];
    if (event?.type === "text" && event.content.trim()) {
      return event.content.trim();
    }
  }
  return "";
}

interface ChainTreeNode {
  key: string;
  employeeId: string | null;
  name: string;
  role: string;
  status: GroupChainItemStatus;
  /** 首次执行顺序（用于稳定排序） */
  order?: number;
  /** 最近一棒的执行顺序（显示在顺序徽标上） */
  displayOrder?: number;
  queueIndex?: number;
  source: GroupChainSource;
  from: string;
  parentKey: string | null;
  children: ChainTreeNode[];
  turns: GroupChainItem[];
}

function aggregateStatus(items: readonly GroupChainItem[]): GroupChainItemStatus {
  if (items.some((item) => item.status === "running")) return "running";
  if (items.some((item) => item.status === "failed")) return "failed";
  if (items.some((item) => item.status === "stopped")) return "stopped";
  if (items.some((item) => item.status === "queued")) return "queued";
  return "done";
}

/** 把扁平的链路快照组装成以「所有发言者唯一节点」组成的树 */
function buildChainTree(snapshot: GroupChainSnapshot): ChainTreeNode[] {
  const byKey = new Map<string, ChainTreeNode>();
  let queueCounter = 0;

  for (const item of snapshot.items) {
    const key = item.employeeId ?? "__assistant__";
    let node = byKey.get(key);
    if (!node) {
      const isAssistant = item.employeeId === null;
      node = {
        key,
        employeeId: item.employeeId,
        name: isAssistant ? GROUP_ASSISTANT.name : item.name,
        role: isAssistant ? GROUP_ASSISTANT.role : item.role,
        status: item.status,
        order: item.order,
        source: item.source,
        from: item.from,
        parentKey: null,
        children: [],
        turns: [],
      };
      byKey.set(key, node);
    }
    node.turns.push(item);
    if (node.order === undefined && item.order !== undefined) {
      node.order = item.order;
    }
    if (item.status === "queued") {
      queueCounter += 1;
      if (node.queueIndex === undefined) node.queueIndex = queueCounter;
    }
  }

  const roots: ChainTreeNode[] = [];
  for (const node of byKey.values()) {
    // 状态与展示来源合并同一发言者的多次发言
    node.status = aggregateStatus(node.turns);
    const activeTurn =
      node.turns.find((turn) => turn.status === "running") ??
      node.turns[node.turns.length - 1];
    node.source = activeTurn?.source ?? node.source;
    node.from = activeTurn?.from ?? node.from;
    node.displayOrder = activeTurn?.order ?? node.order;

    // 通用助手作为协调中枢始终挂在根下；成员按第一次接话的上游挂载
    if (node.key === "__assistant__") {
      node.parentKey = null;
    } else {
      const first = node.turns[0];
      if (!first || first.from === "user") {
        node.parentKey = null;
      } else if (first.from === "assistant") {
        node.parentKey = "__assistant__";
      } else {
        node.parentKey = byKey.has(first.from) && first.from !== node.key
          ? first.from
          : null;
      }
    }
  }

  const sortKey = (node: ChainTreeNode): number =>
    node.order ?? 100000 + (node.queueIndex ?? 9999);

  for (const node of byKey.values()) {
    if (node.parentKey === null) {
      roots.push(node);
    } else {
      byKey.get(node.parentKey)?.children.push(node);
    }
  }
  const sortTree = (list: ChainTreeNode[]): void => {
    list.sort((a, b) => sortKey(a) - sortKey(b));
    for (const node of list) sortTree(node.children);
  };
  sortTree(roots);
  return roots;
}

// ============================================================================
// 树布局
// ============================================================================

interface LayoutNode {
  node: ChainTreeNode;
  children: LayoutNode[];
  subtreeWidth: number;
  x: number;
  y: number;
}

interface LayoutEdge {
  key: string;
  d: string;
  status: GroupChainItemStatus;
}

interface TreeLayout {
  rootX: number;
  rootY: number;
  rootW: number;
  rootH: number;
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  width: number;
  height: number;
}

function edgePath(sx: number, sy: number, ex: number, ey: number): string {
  const dy = Math.max(18, (ey - sy) * 0.55);
  return `M ${sx} ${sy} C ${sx} ${sy + dy}, ${ex} ${ey - dy}, ${ex} ${ey}`;
}

function layoutChainTree(roots: ChainTreeNode[]): TreeLayout {
  const measure = (node: ChainTreeNode): LayoutNode => {
    const children = node.children.map(measure);
    const childrenWidth =
      children.reduce((sum, child) => sum + child.subtreeWidth, 0) +
      Math.max(0, children.length - 1) * GAP_X;
    return {
      node,
      children,
      subtreeWidth: Math.max(NODE_W, childrenWidth),
      x: 0,
      y: 0,
    };
  };

  const measuredRoots = roots.map(measure);
  const rootChildrenWidth =
    measuredRoots.reduce((sum, child) => sum + child.subtreeWidth, 0) +
    Math.max(0, measuredRoots.length - 1) * GAP_X;
  const rootSubtreeWidth = Math.max(NODE_W, rootChildrenWidth);
  const width = rootSubtreeWidth + PAD_X * 2;
  const rootX = width / 2;
  const rootY = PAD_Y;

  const place = (layout: LayoutNode, left: number, top: number): void => {
    layout.y = top;
    const childrenWidth =
      layout.children.reduce((sum, child) => sum + child.subtreeWidth, 0) +
      Math.max(0, layout.children.length - 1) * GAP_X;
    let cursor = left + (layout.subtreeWidth - childrenWidth) / 2;
    for (const child of layout.children) {
      place(child, cursor, top + NODE_H + GAP_Y);
      cursor += child.subtreeWidth + GAP_X;
    }
    layout.x = left + layout.subtreeWidth / 2;
  };

  let cursor = rootX - rootChildrenWidth / 2;
  const firstLevelTop = rootY + ROOT_H + GAP_Y;
  for (const child of measuredRoots) {
    place(child, cursor, firstLevelTop);
    cursor += child.subtreeWidth + GAP_X;
  }

  const edges: LayoutEdge[] = [];
  for (const child of measuredRoots) {
    edges.push({
      key: `root-${child.node.key}`,
      d: edgePath(rootX, rootY + ROOT_H, child.x, child.y),
      status: child.node.status,
    });
  }
  const collectEdges = (parent: LayoutNode): void => {
    for (const child of parent.children) {
      edges.push({
        key: `${parent.node.key}-${child.node.key}`,
        d: edgePath(parent.x, parent.y + NODE_H, child.x, child.y),
        status: child.node.status,
      });
      collectEdges(child);
    }
  };
  measuredRoots.forEach(collectEdges);

  const flatNodes: LayoutNode[] = [];
  let maxBottom = rootY + ROOT_H;
  const walk = (layout: LayoutNode): void => {
    flatNodes.push(layout);
    maxBottom = Math.max(maxBottom, layout.y + NODE_H);
    layout.children.forEach(walk);
  };
  measuredRoots.forEach(walk);

  return {
    rootX,
    rootY,
    rootW: NODE_W,
    rootH: ROOT_H,
    nodes: flatNodes,
    edges,
    width,
    height: maxBottom + PAD_Y,
  };
}

// ============================================================================
// 小部件
// ============================================================================

function StatusMark({ status }: { status: GroupChainItemStatus }) {
  switch (status) {
    case "running":
      return <Spinner className="h-3 w-3 text-accent" />;
    case "done":
      return <Check className="h-3 w-3 text-success" />;
    case "queued":
      return <CircleDashed className="h-3 w-3 text-text-muted" />;
    case "failed":
      return <X className="h-3 w-3 text-error" />;
    case "stopped":
      return <CircleStop className="h-3 w-3 text-text-muted" />;
  }
}

function ChainAvatar({
  employeeId,
  name,
  member,
  size = 26,
}: {
  employeeId: string | null;
  name: string;
  member?: GroupMemberSummary;
  size?: number;
}) {
  if (employeeId === null) {
    return (
      <img
        src={claudeAvatarUrl}
        alt=""
        draggable={false}
        style={{ width: size, height: size }}
        className="shrink-0 rounded-md object-cover ring-1 ring-border"
      />
    );
  }
  if (member?.avatar) {
    return (
      <img
        src={member.avatar}
        alt=""
        draggable={false}
        style={{ width: size, height: size }}
        className="shrink-0 rounded-md object-cover ring-1 ring-border"
      />
    );
  }
  const initial = name.trim().slice(0, 1).toUpperCase();
  return (
    <span
      aria-hidden
      style={{
        width: size,
        height: size,
        fontSize: Math.max(9, Math.round(size * 0.45)),
      }}
      className={cn(
        "grid shrink-0 place-items-center rounded-md font-semibold leading-none",
        avatarInitialTone(name),
      )}
    >
      {initial}
    </span>
  );
}

function badgeClass(status: GroupChainItemStatus): string {
  if (status === "failed") {
    return "border-error bg-error text-on-scrim";
  }
  if (status === "running") {
    return "border-accent bg-accent text-on-scrim";
  }
  if (status === "done") {
    return "border-success bg-success text-on-scrim";
  }
  return "border-border-strong bg-border-strong text-on-scrim";
}

function markClass(status: GroupChainItemStatus): string {
  switch (status) {
    case "running":
      return "border-accent/60 text-accent";
    case "done":
      return "border-success/50 text-success";
    case "failed":
      return "border-error/50 text-error";
    default:
      return "border-border-strong text-text-muted";
  }
}

function ChainCanvas({
  layout,
  membersById,
  t,
}: {
  layout: TreeLayout;
  membersById: Map<string, GroupMemberSummary>;
  t: TFunction;
}) {
  return (
    <div
      className="relative overflow-hidden"
      style={{ width: layout.width, height: layout.height }}
    >
      <svg
        width={layout.width}
        height={layout.height}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        aria-hidden
        className="pointer-events-none absolute inset-0 overflow-visible"
      >
        {layout.edges.map((edge) => (
          <path
            key={edge.key}
            d={edge.d}
            className={cn("group-chain-edge", edge.status)}
          />
        ))}
      </svg>

      {/* 用户根节点 */}
      <div
        title={t("groups.chain.userLabel")}
        className="absolute flex items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-2.5 shadow-[var(--c-shadow-sm)]"
        style={{
          left: layout.rootX - layout.rootW / 2,
          top: layout.rootY,
          width: layout.rootW,
          height: layout.rootH,
        }}
      >
        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-md bg-surface-3 text-text-muted">
          <UserRound className="h-3 w-3" />
        </span>
        <span className="truncate ui-type-body font-medium text-text">
          {t("groups.chain.userLabel")}
        </span>
      </div>

      {layout.nodes.map(({ node, x, y }) => {
        const coordinator = node.employeeId === null;
        const member = node.employeeId
          ? membersById.get(node.employeeId)
          : undefined;
        const badge = coordinator
          ? null
          : node.displayOrder !== undefined
            ? String(node.displayOrder)
            : node.queueIndex !== undefined
              ? `#${node.queueIndex}`
              : null;
        return (
          <div
            key={node.key}
            title={`${node.name} · ${t(STATUS_LABEL_KEY[node.status])} · ${t(SOURCE_LABEL_KEY[node.source])}`}
            className={cn(
              "absolute flex items-center gap-2 rounded-xl border px-2 transition-[border-color,box-shadow,background-color,opacity] duration-[var(--c-motion-base)]",
              NODE_STATE_CLASS[node.status],
              coordinator && "ring-1 ring-warning/15",
            )}
            style={{
              left: x - NODE_W / 2,
              top: y,
              width: NODE_W,
              height: NODE_H,
            }}
          >
            {badge && (
              <span
                className={cn(
                  "absolute -left-1.5 -top-1.5 z-[1] grid h-[18px] min-w-[18px] place-items-center rounded-full border px-1 ui-type-sub font-semibold leading-none tabular-nums",
                  badgeClass(node.status),
                )}
              >
                {badge}
              </span>
            )}
            <span
              className={cn(
                "absolute -right-1.5 -top-1.5 z-[1] grid h-[18px] w-[18px] place-items-center rounded-full border bg-surface",
                markClass(node.status),
              )}
            >
              <StatusMark status={node.status} />
            </span>
            <ChainAvatar
              employeeId={node.employeeId}
              name={node.name}
              member={member}
              size={26}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate ui-type-body font-medium leading-4 text-text">
                {node.name}
              </span>
              <span className="block truncate ui-type-sub leading-3.5 text-text-muted">
                {node.role || "\u00a0"}
              </span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ============================================================================
// 主组件
// ============================================================================

export function GroupChainTab({ sessionId }: { sessionId: string }) {
  const t = useT();
  const groupId = useChatStore(
    (s) =>
      s.sessions.find((item) => item.id === sessionId)?.groupId ?? null,
  );
  const group = useGroupsStore(
    (s) => s.groups.find((item) => item.id === groupId) ?? null,
  );
  const messages = useChatStore(
    (s) => s.messagesBySession[sessionId] ?? NO_MESSAGES,
  );
  const streaming = useChatStore(
    (s) => s.streamingBySession[sessionId] ?? false,
  );
  const routingUserMessageId = useChatStore(
    (s) => s.routingMessageBySession[sessionId] ?? null,
  );
  const liveSnapshot = useChatStore(
    (s) => s.groupChainBySession[sessionId] ?? null,
  );

  /** 最近一条用户消息：协作链路只展示最新一轮请求 */
  const lastUser = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i]?.role === "user") return messages[i]!;
    }
    return null;
  }, [messages]);

  /** 无实时快照时，按消息记录重放本轮链路（历史会话 / 重启后） */
  const derivedSnapshot = useMemo<GroupChainSnapshot | null>(() => {
    if (!lastUser) return null;
    const userIndex = messages.lastIndexOf(lastUser);
    const turns: Array<{
      employeeId: string | null;
      name?: string;
      role?: string;
      text: string;
      streaming?: boolean;
    }> = [];
    let lastAssistantIndex = -1;
    for (let i = messages.length - 1; i > userIndex; i -= 1) {
      if (messages[i]?.role === "assistant") {
        lastAssistantIndex = i;
        break;
      }
    }
    for (let i = userIndex + 1; i < messages.length; i += 1) {
      const message = messages[i];
      if (!message || message.role !== "assistant") continue;
      const actor = message.meta?.groupActor;
      turns.push({
        employeeId: actor?.employeeId ?? message.employeeId ?? null,
        ...(actor ? { name: actor.name, role: actor.role } : {}),
        text: lastTextOf(message),
        streaming: streaming && i === lastAssistantIndex,
      });
    }
    return deriveGroupChain({
      sessionId,
      userMessageId: lastUser.id,
      roster: (group?.members ?? []).map((member) => ({
        id: member.id,
        name: member.name,
        role: member.role,
        enabled: member.enabled,
      })),
      assistant: {
        name: GROUP_ASSISTANT.name,
        role: GROUP_ASSISTANT.role,
      },
      ...(lastUser.meta?.groupAssignment
        ? { assignment: lastUser.meta.groupAssignment }
        : {}),
      turns,
      running: streaming || routingUserMessageId === lastUser.id,
    });
  }, [sessionId, lastUser, messages, group, streaming, routingUserMessageId]);

  /**
   * 实时快照只在属于当前最新用户消息时采用：
   * 新一轮发送瞬间旧快照还未被覆盖，此时先用推导结果顶上，避免闪回上一轮。
   */
  const snapshot = useMemo<GroupChainSnapshot | null>(() => {
    if (liveSnapshot) {
      const matchesLatest =
        !lastUser ||
        liveSnapshot.userMessageId === null ||
        liveSnapshot.userMessageId === lastUser.id;
      if (matchesLatest) return liveSnapshot;
    }
    return derivedSnapshot;
  }, [liveSnapshot, derivedSnapshot, lastUser]);

  const tree = useMemo(
    () => (snapshot ? buildChainTree(snapshot) : []),
    [snapshot],
  );
  const layout = useMemo(
    () => (snapshot ? layoutChainTree(tree) : null),
    [snapshot, tree],
  );

  const membersById = useMemo(
    () =>
      new Map((group?.members ?? []).map((member) => [member.id, member])),
    [group],
  );

  // 画布视口尺寸：用于自动适应画布，以及滚轮缩放时的锚点换算
  const viewportRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const hasSnapshot = snapshot !== null;
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () =>
      setViewport({ width: el.clientWidth, height: el.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasSnapshot]);

  /** 自动适应画布：整棵树按视口宽高缩放并居中 */
  const fitView = useMemo(() => {
    if (!layout || viewport.width <= 0 || viewport.height <= 0) {
      return { scale: 1, x: 0, y: 0 };
    }
    const fitScale = Math.min(
      1,
      (viewport.width - 20) / layout.width,
      (viewport.height - 20) / layout.height,
    );
    const scaleValue = Math.max(MIN_FIT_SCALE, fitScale);
    return {
      scale: scaleValue,
      x: (viewport.width - layout.width * scaleValue) / 2,
      y: (viewport.height - layout.height * scaleValue) / 2,
    };
  }, [layout, viewport]);

  /** 用户手动缩放 / 平移后的视图；null 表示自动适应画布 */
  const [view, setView] = useState<{
    scale: number;
    x: number;
    y: number;
  } | null>(null);
  const fitViewRef = useRef(fitView);
  fitViewRef.current = fitView;

  // 滚轮缩放：以鼠标当前位置为锚点（需 preventDefault，故用原生非 passive 监听）
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      const factor = Math.exp(-event.deltaY * 0.0016);
      setView((prev) => {
        const current = prev ?? fitViewRef.current;
        const nextScale = Math.min(
          MAX_ZOOM,
          Math.max(MIN_ZOOM, current.scale * factor),
        );
        const worldX = (px - current.x) / current.scale;
        const worldY = (py - current.y) / current.scale;
        return {
          scale: nextScale,
          x: px - worldX * nextScale,
          y: py - worldY * nextScale,
        };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [hasSnapshot]);

  // 新一轮请求开始时复位为自动适应画布
  const roundKey = `${sessionId}:${snapshot?.userMessageId ?? ""}`;
  useEffect(() => {
    setView(null);
  }, [roundKey]);

  // 拖拽平移状态
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    scale: number;
  } | null>(null);
  const [dragging, setDragging] = useState(false);

  if (!snapshot || !layout) {
    return (
      <div className="flex h-full items-center justify-center p-4">
        <EmptyState
          size="compact"
          hue="blue"
          icon={<GitBranch />}
          title={t("groups.chain.emptyTitle")}
          description={t("groups.chain.emptyDescription")}
        />
      </div>
    );
  }

  const currentView = view ?? fitView;

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: currentView.x,
      originY: currentView.y,
      scale: currentView.scale,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setView({
      scale: drag.scale,
      x: drag.originX + (event.clientX - drag.startX),
      y: drag.originY + (event.clientY - drag.startY),
    });
  };

  const finishDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
  };

  const handleLostCapture = () => {
    dragRef.current = null;
    setDragging(false);
  };

  const stepCount = snapshot.items.filter(
    (item) => item.order !== undefined,
  ).length;

  const pill =
    snapshot.state === "running"
      ? {
          className: "border-accent/50 bg-accent-soft text-accent",
          text: t("groups.chain.status.running"),
          icon: <Spinner className="h-3 w-3" />,
        }
      : snapshot.state === "done"
        ? {
            className: "border-success/40 bg-success/10 text-success",
            text: t("groups.chain.status.done"),
            icon: <Check className="h-3 w-3" />,
          }
        : snapshot.state === "aborted"
          ? {
              className: "border-warning/40 bg-warning/10 text-warning",
              text: t("groups.chain.abortedTitle"),
              icon: <CircleStop className="h-3 w-3" />,
            }
          : {
              className: "border-error/40 bg-error-bg text-error",
              text: t("groups.chain.failedTitle"),
              icon: <X className="h-3 w-3" />,
            };

  return (
    <div className="group-chain-canvas flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3">
      {/* 状态行 */}
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 ui-type-label text-text-2">
          <GitBranch className="h-3.5 w-3.5 text-text-muted" />
          {t("groups.chain.summaryCount", { count: stepCount })}
        </span>
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 ui-type-sub font-medium",
            pill.className,
          )}
        >
          {pill.icon}
          {pill.text}
        </span>
      </div>

      {/* 树状链路画布：滚轮缩放 / 拖拽平移 / 双击复位 */}
      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onLostPointerCapture={handleLostCapture}
        onDoubleClick={() => setView(null)}
        className={cn(
          "relative min-h-0 flex-1 touch-none select-none overflow-hidden rounded-xl",
          dragging ? "cursor-grabbing" : "cursor-grab",
        )}
      >
        <div
          className="absolute left-0 top-0"
          style={{
            width: layout.width,
            height: layout.height,
            transform: `translate(${currentView.x}px, ${currentView.y}px) scale(${currentView.scale})`,
            transformOrigin: "0 0",
          }}
        >
          <ChainCanvas layout={layout} membersById={membersById} t={t} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 ui-type-sub text-text-muted">
        <span className="inline-flex items-center gap-1">
          <i className="h-2 w-2 rounded-full bg-success" />
          {t("groups.chain.status.done")}
        </span>
        <span className="inline-flex items-center gap-1">
          <i className="h-2 w-2 rounded-full bg-accent" />
          {t("groups.chain.status.running")}
        </span>
        <span className="inline-flex items-center gap-1">
          <i className="h-2.5 w-2.5 rounded-full border border-dashed border-border-strong" />
          {t("groups.chain.status.queued")}
        </span>
      </div>
    </div>
  );
}
