/**
 * 工作流画布
 *
 * 自绘的极简流程编辑器，不引入第三方图库：
 * - 拖拽节点移动（对齐参考线吸附），空白处拖拽框选，空格 / 中键平移
 * - 滚轮平移，Ctrl/Cmd + 滚轮缩放；节点支持复制 / 粘贴 / 方向键微移
 * - 从节点右侧端口拖出连线，落到目标节点完成连接（非法目标有明确反馈）
 * - 选中节点 / 连线后按 Delete 删除
 *
 * 坐标系：节点位置是「世界坐标」，视口变换只作用在 .wf-world 上，
 * 因此拖拽时先用 toWorld 把屏幕坐标换算回世界坐标。
 */

import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Bot,
  FileText,
  Flag,
  Maximize2,
  Play,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type {
  DigitalEmployee,
  WorkflowEdge,
  WorkflowNode,
} from "@shared/types";
import { clamp } from "@shared/math";
import { EmployeeAvatar } from "../employees/EmployeeAvatar";
import { useT } from "../../i18n";

export const WF_NODE_W = 240;
/**
 * 节点卡片高度。
 *
 * 必须容得下「头部 50px + 描述 + 标签行 + 上下内边距」：带失败策略 / 人工审核
 * 两个标签时内容实测约 119px。原值 112 会让底部标签溢出卡片边界，看起来像
 * 缺少下边距。留出少量余量，避免字体或字号变化后再次溢出。
 */
const WF_NODE_H = 124;

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2;
/** 拖拽时吸附的网格大小 */
const GRID = 16;
/** 与其他节点对齐时的吸附阈值（世界坐标） */
const ALIGN_SNAP = 6;
/** 复制 / 粘贴节点时的偏移量 */
const PASTE_OFFSET = 32;

/** 画布内指针事件无法开始时清理哪些监听 */
function bindPointer(
  onMove: (ev: PointerEvent) => void,
  onUp: (ev: PointerEvent) => void,
  onCancel?: () => void,
): () => void {
  const cleanup = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancelEvent);
    window.removeEventListener("blur", onCancelEvent);
  };
  const onCancelEvent = () => {
    cleanup();
    onCancel?.();
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancelEvent);
  window.addEventListener("blur", onCancelEvent);
  return cleanup;
}

/**
 * 把高频指针 / 滚轮回调合并到每帧最多执行一次。
 * 拖拽、平移、缩放都会触发整张画布重渲染，按事件频率直接 setState 会掉帧。
 */
function createRafThrottle<A extends unknown[]>(
  fn: (...args: A) => void,
): {
  schedule: (...args: A) => void;
  flush: (...args: A) => void;
  cancel: () => void;
} {
  let frame = 0;
  let pending: A | null = null;
  const run = () => {
    frame = 0;
    if (!pending) return;
    const args = pending;
    pending = null;
    fn(...args);
  };
  return {
    schedule(...args: A) {
      pending = args;
      if (!frame) frame = requestAnimationFrame(run);
    },
    flush(...args: A) {
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
      pending = null;
      fn(...args);
    },
    cancel() {
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
      pending = null;
    },
  };
}

/** 当前是否正在输入框 / 文本域里（画布快捷键不拦截输入） */
function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = (el.tagName ?? "").toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select";
}

interface Viewport {
  x: number;
  y: number;
  k: number;
}

/** 连线的几何信息：端点、路径、以及用于挂删除按钮的中点 */
function edgeGeometry(source: WorkflowNode, target: WorkflowNode) {
  const x1 = source.position.x + WF_NODE_W;
  const y1 = source.position.y + WF_NODE_H / 2;
  const x2 = target.position.x;
  const y2 = target.position.y + WF_NODE_H / 2;
  const dx = Math.max(56, Math.abs(x2 - x1) * 0.5);
  return {
    x1,
    y1,
    x2,
    y2,
    d: `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`,
    mx: (x1 + x2) / 2,
    my: (y1 + y2) / 2,
  };
}

interface WorkflowCanvasProps {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  employees: DigitalEmployee[];
  selectedNodeId: string | null;
  /** 当前多选集合；selectedNodeId 是其中最后点击的主节点 */
  selectedNodeIds: string[];
  selectedEdgeId: string | null;
  onChange: (nodes: WorkflowNode[], edges: WorkflowEdge[]) => void;
  onSelectNode: (id: string | null, additive?: boolean) => void;
  /** 一次替换多选集合（框选 / 复制粘贴后使用） */
  onSelectNodes?: (ids: string[]) => void;
  onSelectEdge: (id: string | null) => void;
  /** 每次自增触发一次「适应画布」（自动布局后用） */
  fitRequest?: number;
  /** 请求把视口居中到某个节点（校验问题定位用）；nonce 变化即触发 */
  centerOnNode?: { id: string; nonce: number } | null;
  /** 编辑器校验问题：nodeId → 问题列表 */
  nodeIssues?: Record<string, string[]>;
}

export function WorkflowCanvas({
  nodes,
  edges,
  employees,
  selectedNodeId,
  selectedNodeIds,
  selectedEdgeId,
  onChange,
  onSelectNode,
  onSelectNodes,
  onSelectEdge,
  fitRequest = 0,
  centerOnNode = null,
  nodeIssues = {},
}: WorkflowCanvasProps) {
  const t = useT();
  const canvasRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<Viewport>({ x: 80, y: 60, k: 1 });
  const [panning, setPanning] = useState(false);
  /** 空格是否按住（按住 + 左键拖拽 = 平移画布） */
  const spaceRef = useRef(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  /** 框选矩形（画布内屏幕坐标） */
  const [selectionBox, setSelectionBox] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  /** 连线 / 改连时悬停目标节点的合法性提示 */
  const [connectHint, setConnectHint] = useState<{
    targetId: string;
    valid: boolean;
  } | null>(null);
  /** 画布内临时提示（非法连线原因、粘贴数量等） */
  const [canvasNotice, setCanvasNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 画布内复制缓冲区：节点与内部连线 */
  const clipboardRef = useRef<{
    nodes: WorkflowNode[];
    edges: WorkflowEdge[];
  } | null>(null);

  const notifyCanvas = useCallback((message: string) => {
    setCanvasNotice(message);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setCanvasNotice(null), 2400);
  }, []);

  useEffect(
    () => () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    },
    [],
  );

  /** 当前真实选中的节点 id 列表（selectedNodeIds 与 selectedNodeId 兜底） */
  const selectedIds = useCallback((): string[] => {
    if (selectedNodeIds.length > 0) return selectedNodeIds;
    return selectedNodeId ? [selectedNodeId] : [];
  }, [selectedNodeIds, selectedNodeId]);

  /**
   * 检查 source → target 是否允许连接；允许返回 null，否则返回原因。
   * excludeEdgeId 用于改连：忽略正在改的那条旧边。
   */
  const edgeBlockedReason = useCallback(
    (
      sourceId: string,
      targetId: string,
      excludeEdgeId?: string,
    ): string | null => {
      if (sourceId === targetId) return t("workflows.canvas.blockSelf");
      const source = nodes.find((n) => n.id === sourceId);
      const target = nodes.find((n) => n.id === targetId);
      if (!source || !target) return t("workflows.canvas.blockNoTarget");
      if (target.type === "start") return t("workflows.canvas.blockStartIncoming");
      if (source.type === "end") return t("workflows.canvas.blockEndOutgoing");
      if (
        edges.some(
          (edge) =>
            edge.id !== excludeEdgeId &&
            edge.source === sourceId &&
            edge.target === targetId,
        )
      ) {
        return t("workflows.canvas.blockDuplicate");
      }
      // 成环检测：若 target 已经能沿现有边走到 source，再加 source → target 会成环
      const visited = new Set<string>();
      const stack = [targetId];
      while (stack.length > 0) {
        const current = stack.pop()!;
        if (current === sourceId) return t("workflows.canvas.blockCycle");
        if (visited.has(current)) continue;
        visited.add(current);
        for (const edge of edges) {
          if (edge.id === excludeEdgeId) continue;
          if (edge.source === current) stack.push(edge.target);
        }
      }
      return null;
    },
    [nodes, edges, t],
  );
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(
    null,
  );
  /** 拖动时与其他节点对齐的参考线（世界坐标） */
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});
  /**
   * 拖动期间的本地节点预览。
   * 不把每个 pointermove 写回父级：那会让整张图重新校验 + 全部节点重渲染；
   * 松手时才提交一次 onChange。
   */
  const [previewNodes, setPreviewNodes] = useState<WorkflowNode[] | null>(null);
  const previewRef = useRef<WorkflowNode[] | null>(null);
  const [connecting, setConnecting] = useState<{
    from: string;
    x: number;
    y: number;
  } | null>(null);
  /** 拖动已有连线的目标端点，改连到另一个节点 */
  const [reconnect, setReconnect] = useState<{
    edgeId: string;
    source: string;
    x: number;
    y: number;
  } | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  const fittedRef = useRef(false);
  const markerId = `wf-arrow-${useId().replace(/:/g, "")}`;

  const toWorld = useCallback((clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const v = viewRef.current;
    const sx = clientX - (rect?.left ?? 0);
    const sy = clientY - (rect?.top ?? 0);
    return { x: (sx - v.x) / v.k, y: (sy - v.y) / v.k };
  }, []);

  // 空格键按下 / 松开：按住时左键拖拽空白为平移画布（否则为框选）
  useEffect(() => {
    const isSpace = (e: KeyboardEvent) => e.code === "Space" || e.key === " ";
    const onDown = (e: KeyboardEvent) => {
      if (!isSpace(e) || isTypingTarget(e.target)) return;
      if (!canvasRef.current) return;
      // 阻止页面滚动；但输入框内仍保留空格输入
      e.preventDefault();
      spaceRef.current = true;
      setSpaceHeld(true);
    };
    const onUp = (e: KeyboardEvent) => {
      if (!isSpace(e)) return;
      spaceRef.current = false;
      setSpaceHeld(false);
    };
    const onBlur = () => {
      spaceRef.current = false;
      setSpaceHeld(false);
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  /** 开始平移画布（中键 / 空格 + 左键） */
  const beginPan = (e: React.PointerEvent) => {
    e.preventDefault();
    setPanning(true);
    const startX = e.clientX;
    const startY = e.clientY;
    const origin = { ...viewRef.current };
    const applyMove = (ev: PointerEvent) => {
      setView({
        ...origin,
        x: origin.x + (ev.clientX - startX),
        y: origin.y + (ev.clientY - startY),
      });
    };
    const throttle = createRafThrottle(applyMove);
    const cleanup = bindPointer(
      (ev) => throttle.schedule(ev),
      (ev) => {
        throttle.flush(ev);
        setPanning(false);
        cleanup();
      },
      () => {
        throttle.cancel();
        setView(origin);
        setPanning(false);
      },
    );
  };

  // 空白处按下：中键 / 空格 + 左键平移；普通左键拖拽框选
  const onCanvasPointerDown = (e: React.PointerEvent) => {
    const target = e.target as HTMLElement;
    if (
      target.closest("[data-node-id]") ||
      target.closest("[data-edge-id]") ||
      target.closest("[data-canvas-ui]")
    ) {
      return;
    }

    // 中键，或按住空格时的左键：平移
    if (e.button === 1 || (e.button === 0 && spaceRef.current)) {
      beginPan(e);
      return;
    }
    if (e.button !== 0) return;

    // 左键拖拽空白：框选节点
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const startSx = e.clientX - rect.left;
    const startSy = e.clientY - rect.top;

    let moved = false;
    let last = { x: startSx, y: startSy };
    const applyMove = (sx: number, sy: number) => {
      last = { x: sx, y: sy };
      if (!moved && Math.hypot(sx - startSx, sy - startSy) > 4) moved = true;
      if (!moved) return;
      setSelectionBox({
        x: Math.min(startSx, sx),
        y: Math.min(startSy, sy),
        w: Math.abs(sx - startSx),
        h: Math.abs(sy - startSy),
      });
    };
    const throttle = createRafThrottle(applyMove);
    const move = (ev: PointerEvent) => {
      const sx = ev.clientX - rect.left;
      const sy = ev.clientY - rect.top;
      last = { x: sx, y: sy };
      if (!moved && Math.hypot(sx - startSx, sy - startSy) > 4) moved = true;
      throttle.schedule(sx, sy);
    };
    const finish = (commit: boolean) => {
      throttle.cancel();
      setSelectionBox(null);
      cleanup();
      if (!moved) {
        // 单击空白：取消选中
        onSelectNode(null);
        onSelectEdge(null);
        return;
      }
      if (!commit) return;
      const a = toWorld(rect.left + Math.min(startSx, last.x), rect.top + Math.min(startSy, last.y));
      const b = toWorld(rect.left + Math.max(startSx, last.x), rect.top + Math.max(startSy, last.y));
      const hit = nodes
        .filter(
          (node) =>
            node.position.x < b.x &&
            node.position.x + WF_NODE_W > a.x &&
            node.position.y < b.y &&
            node.position.y + WF_NODE_H > a.y,
        )
        .map((node) => node.id);
      onSelectEdge(null);
      if (onSelectNodes) {
        onSelectNodes(hit);
      } else if (hit.length === 0) {
        onSelectNode(null);
      } else {
        onSelectNode(hit[hit.length - 1], false);
      }
    };
    const cleanup = bindPointer(
      move,
      () => finish(true),
      () => finish(false),
    );
  };

  // 节点拖拽：Shift / Ctrl 点击多选，拖动任一已选节点会带动整组
  const onNodePointerDown = (e: React.PointerEvent, node: WorkflowNode) => {
    // 空格 / 中键交给画布平移，不冒泡拦截
    if (spaceRef.current || e.button === 1) return;
    if (e.button !== 0) return;
    e.stopPropagation();

    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    if (additive) {
      onSelectEdge(null);
      onSelectNode(node.id, true);
      return;
    }

    const groupIds = selectedNodeIds.includes(node.id)
      ? selectedNodeIds
      : [node.id];
    if (!selectedNodeIds.includes(node.id)) onSelectNode(node.id, false);
    onSelectEdge(null);

    const world = toWorld(e.clientX, e.clientY);
    const offsetX = world.x - node.position.x;
    const offsetY = world.y - node.position.y;
    setDrag({ id: node.id, dx: 0, dy: 0 });

    const snapshot = nodes;
    const starts = new Map<string, { x: number; y: number }>();
    for (const id of groupIds) {
      const target = snapshot.find((item) => item.id === id);
      if (target) starts.set(id, { ...target.position });
    }
    const originX = node.position.x;
    const originY = node.position.y;

    const others = snapshot.filter((item) => !starts.has(item.id));
    const applyMove = (ev: PointerEvent) => {
      const p = toWorld(ev.clientX, ev.clientY);
      const rawX = p.x - offsetX;
      const rawY = p.y - offsetY;

      /*
       * 优先吸附到其他节点的同列 / 同行参考线（阈值内直接取参考线坐标），
       * 没有参考线时再落到网格上：参考线与最终落点必须一致，
       * 否则用户以为对齐了、松手却差几像素。
       */
      const guideXNode = others.find(
        (item) => Math.abs(item.position.x - rawX) <= ALIGN_SNAP,
      );
      const guideYNode = others.find(
        (item) => Math.abs(item.position.y - rawY) <= ALIGN_SNAP,
      );
      const snappedX =
        guideXNode?.position.x ?? Math.round(rawX / GRID) * GRID;
      const snappedY =
        guideYNode?.position.y ?? Math.round(rawY / GRID) * GRID;
      const deltaX = snappedX - originX;
      const deltaY = snappedY - originY;

      setGuides({
        x: guideXNode?.position.x,
        y: guideYNode?.position.y,
      });

      const next = snapshot.map((item) => {
        const start = starts.get(item.id);
        return start
          ? {
              ...item,
              position: { x: start.x + deltaX, y: start.y + deltaY },
            }
          : item;
      });
      previewRef.current = next;
      setPreviewNodes(next);
    };
    const throttle = createRafThrottle(applyMove);
    const finishDrag = (commit: boolean) => {
      throttle.cancel();
      const next = commit ? previewRef.current : null;
      previewRef.current = null;
      setPreviewNodes(null);
      setDrag(null);
      setGuides({});
      cleanup();
      if (next) onChange(next, edges);
    };
    const cleanup = bindPointer(
      (ev) => throttle.schedule(ev),
      (ev) => {
        throttle.flush(ev);
        finishDrag(true);
      },
      () => finishDrag(false),
    );
  };

  // 从输出端口拖出连线
  const startConnect = (e: React.PointerEvent, node: WorkflowNode) => {
    e.stopPropagation();
    e.preventDefault();
    const origin = {
      x: node.position.x + WF_NODE_W,
      y: node.position.y + WF_NODE_H / 2,
    };
    setConnecting({ from: node.id, x: origin.x, y: origin.y });
    setConnectHint(null);

    const targetUnder = (ev: PointerEvent): string | null => {
      const el = document.elementFromPoint(
        ev.clientX,
        ev.clientY,
      ) as HTMLElement | null;
      return el?.closest("[data-node-id]")?.getAttribute("data-node-id") ?? null;
    };

    const move = (ev: PointerEvent) => {
      const p = toWorld(ev.clientX, ev.clientY);
      setConnecting({ from: node.id, x: p.x, y: p.y });
      const targetId = targetUnder(ev);
      if (targetId) {
        const valid = edgeBlockedReason(node.id, targetId) === null;
        setConnectHint((current) =>
          current?.targetId === targetId && current.valid === valid
            ? current
            : { targetId, valid },
        );
      } else {
        setConnectHint(null);
      }
    };
    const throttle = createRafThrottle(move);
    const up = (ev: PointerEvent) => {
      throttle.cancel();
      const targetId = targetUnder(ev);
      cleanup();
      setConnecting(null);
      setConnectHint(null);
      if (!targetId) return;

      const reason = edgeBlockedReason(node.id, targetId);
      if (reason) {
        notifyCanvas(t("workflows.canvas.connectFailed", { reason }));
        return;
      }
      onChange(nodes, [
        ...edges,
        { id: `e_${Date.now().toString(36)}`, source: node.id, target: targetId },
      ]);
    };
    const cleanup = bindPointer(
      (ev) => throttle.schedule(ev),
      up,
      () => {
        throttle.cancel();
        setConnecting(null);
        setConnectHint(null);
      },
    );
  };

  /** 拖动已选连线的目标端点：松开时落到哪个节点就改连到哪个节点 */
  const startReconnect = (e: React.PointerEvent, edge: WorkflowEdge) => {
    e.stopPropagation();
    e.preventDefault();
    onSelectEdge(edge.id);

    const start = toWorld(e.clientX, e.clientY);
    setReconnect({
      edgeId: edge.id,
      source: edge.source,
      x: start.x,
      y: start.y,
    });
    setConnectHint(null);

    const targetUnder = (ev: PointerEvent): string | null => {
      const el = document.elementFromPoint(
        ev.clientX,
        ev.clientY,
      ) as HTMLElement | null;
      return el?.closest("[data-node-id]")?.getAttribute("data-node-id") ?? null;
    };

    const move = (ev: PointerEvent) => {
      const p = toWorld(ev.clientX, ev.clientY);
      setReconnect({
        edgeId: edge.id,
        source: edge.source,
        x: p.x,
        y: p.y,
      });
      const targetId = targetUnder(ev);
      if (targetId && targetId !== edge.target) {
        const valid = edgeBlockedReason(edge.source, targetId, edge.id) === null;
        setConnectHint((current) =>
          current?.targetId === targetId && current.valid === valid
            ? current
            : { targetId, valid },
        );
      } else {
        setConnectHint(null);
      }
    };
    const throttle = createRafThrottle(move);
    const up = (ev: PointerEvent) => {
      throttle.cancel();
      const targetId = targetUnder(ev);
      cleanup();
      setReconnect(null);
      setConnectHint(null);
      if (!targetId || targetId === edge.target) return;

      const reason = edgeBlockedReason(edge.source, targetId, edge.id);
      if (reason) {
        notifyCanvas(t("workflows.canvas.reconnectFailed", { reason }));
        return;
      }
      onChange(
        nodes,
        edges.map((x) =>
          x.id === edge.id ? { ...x, target: targetId } : x,
        ),
      );
    };
    const cleanup = bindPointer(
      (ev) => throttle.schedule(ev),
      up,
      () => {
        throttle.cancel();
        setReconnect(null);
        setConnectHint(null);
      },
    );
  };

  const setZoom = useCallback((next: number, sx: number, sy: number) => {
    const v = viewRef.current;
    const k = clamp(next, MIN_ZOOM, MAX_ZOOM);
    setView({
      k,
      x: sx - (sx - v.x) * (k / v.k),
      y: sy - (sy - v.y) * (k / v.k),
    });
  }, []);

  const zoomBy = useCallback(
    (factor: number) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      setZoom(viewRef.current.k * factor, rect.width / 2, rect.height / 2);
    },
    [setZoom],
  );

  /*
   * 滚轮：默认平移画布（触控板双指滚动符合直觉）；
   * Ctrl/Cmd + 滚轮（含触控板捏合）以指针为中心缩放。
   * 原生监听以便 preventDefault（React 的 wheel 是 passive）。
   */
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    let frame = 0;
    let pendingPan = { dx: 0, dy: 0 };
    let pendingZoom: { factor: number; sx: number; sy: number } | null = null;
    const flush = () => {
      frame = 0;
      if (pendingZoom) {
        const { factor, sx, sy } = pendingZoom;
        pendingZoom = null;
        setZoom(viewRef.current.k * factor, sx, sy);
        return;
      }
      if (pendingPan.dx !== 0 || pendingPan.dy !== 0) {
        const { dx, dy } = pendingPan;
        pendingPan = { dx: 0, dy: 0 };
        setView((current) => ({
          ...current,
          x: current.x - dx,
          y: current.y - dy,
        }));
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(flush);
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect();
        pendingZoom = {
          factor: (pendingZoom?.factor ?? 1) * (e.deltaY < 0 ? 1.1 : 1 / 1.1),
          sx: e.clientX - rect.left,
          sy: e.clientY - rect.top,
        };
      } else {
        pendingPan.dx += e.deltaX;
        pendingPan.dy += e.deltaY;
      }
      schedule();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [setZoom]);

  const fitView = useCallback(() => {
    if (nodes.length === 0) {
      setView({ x: 80, y: 60, k: 1 });
      return;
    }
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const minX = Math.min(...nodes.map((n) => n.position.x));
    const minY = Math.min(...nodes.map((n) => n.position.y));
    const maxX = Math.max(...nodes.map((n) => n.position.x + WF_NODE_W));
    const maxY = Math.max(...nodes.map((n) => n.position.y + WF_NODE_H));
    const pad = 70;
    const k = Math.min(
      MAX_ZOOM,
      Math.max(
        MIN_ZOOM,
        Math.min(
          (rect.width - pad * 2) / (maxX - minX),
          (rect.height - pad * 2) / (maxY - minY),
        ),
      ),
    );
    setView({
      k,
      x: (rect.width - (maxX - minX) * k) / 2 - minX * k,
      y: (rect.height - (maxY - minY) * k) / 2 - minY * k,
    });
  }, [nodes]);

  // 首次加载时把内容放进可视区域
  useEffect(() => {
    if (!fittedRef.current && nodes.length > 0) {
      fittedRef.current = true;
      setTimeout(fitView, 30);
    }
  }, [nodes.length, fitView]);

  // 自动布局后重新适配视口（只响应外部请求，不在普通编辑时抢镜头）
  const lastFitRequest = useRef(0);
  useEffect(() => {
    if (fitRequest === lastFitRequest.current) return;
    lastFitRequest.current = fitRequest;
    if (fitRequest > 0) fitView();
  }, [fitRequest, fitView]);

  // 校验问题定位：把目标节点移到视口中央（保持当前缩放）
  const lastCenterNonce = useRef<number | null>(null);
  useEffect(() => {
    if (!centerOnNode) return;
    if (lastCenterNonce.current === centerOnNode.nonce) return;
    lastCenterNonce.current = centerOnNode.nonce;
    const target = nodes.find((node) => node.id === centerOnNode.id);
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!target || !rect) return;
    const k = viewRef.current.k;
    const cx = target.position.x + WF_NODE_W / 2;
    const cy = target.position.y + WF_NODE_H / 2;
    setView({
      k,
      x: rect.width / 2 - cx * k,
      y: rect.height / 2 - cy * k,
    });
  }, [centerOnNode, nodes]);

  /*
   * 画布键盘快捷键（输入框 / 文本域内不拦截）：
   * - Delete / Backspace 删除选中节点或连线；
   * - 方向键微移选中节点（Shift = 10px）；
   * - Ctrl/Cmd + C/V/D 复制 / 粘贴 / 直接复制选中节点；
   * - Ctrl/Cmd + A 全选，Escape 取消选中；
   * - Ctrl/Cmd + 0 适应画布，Ctrl/Cmd + = / - 缩放。
   */
  useEffect(() => {
    const pasteFromClipboard = () => {
      const clipboard = clipboardRef.current;
      if (!clipboard || clipboard.nodes.length === 0) {
        notifyCanvas(t("workflows.canvas.nothingToPaste"));
        return;
      }
      const offset = PASTE_OFFSET;
      const idMap = new Map<string, string>();
      const pastedNodes = clipboard.nodes.map((node) => {
        const id = `n_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
        idMap.set(node.id, id);
        return {
          ...node,
          id,
          position: {
            x: node.position.x + offset,
            y: node.position.y + offset,
          },
        };
      });
      const pastedEdges = clipboard.edges
        .map((edge) => {
          const source = idMap.get(edge.source);
          const target = idMap.get(edge.target);
          if (!source || !target) return null;
          return {
            ...edge,
            id: `e_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
            source,
            target,
          };
        })
        .filter((edge): edge is WorkflowEdge => edge !== null);
      onChange([...nodes, ...pastedNodes], [...edges, ...pastedEdges]);
      const newIds = pastedNodes.map((node) => node.id);
      if (onSelectNodes) onSelectNodes(newIds);
      else if (newIds.length > 0) onSelectNode(newIds[newIds.length - 1], false);
      // 连续粘贴时下一次再偏移，避免叠在同一位置
      clipboardRef.current = {
        nodes: pastedNodes,
        edges: pastedEdges,
      };
      notifyCanvas(
        t("workflows.canvas.pastedNodes", { count: pastedNodes.length }),
      );
    };

    const copySelection = () => {
      const ids = selectedIds();
      if (ids.length === 0) return false;
      const set = new Set(ids);
      const copiedNodes = nodes.filter((node) => set.has(node.id));
      const copiedEdges = edges.filter(
        (edge) => set.has(edge.source) && set.has(edge.target),
      );
      clipboardRef.current = { nodes: copiedNodes, edges: copiedEdges };
      notifyCanvas(
        t("workflows.canvas.copiedNodes", { count: copiedNodes.length }),
      );
      return true;
    };

    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || isTypingTarget(document.activeElement)) {
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (e.key === "Delete" || e.key === "Backspace") {
        const ids = selectedIds();
        if (ids.length > 0) {
          e.preventDefault();
          const removed = new Set(ids);
          onChange(
            nodes.filter((n) => !removed.has(n.id)),
            edges.filter(
              (x) => !removed.has(x.source) && !removed.has(x.target),
            ),
          );
          onSelectNode(null);
        } else if (selectedEdgeId) {
          e.preventDefault();
          onChange(nodes, edges.filter((x) => x.id !== selectedEdgeId));
          onSelectEdge(null);
        }
        return;
      }

      if (e.key === "Escape") {
        if (connecting || reconnect) {
          setConnecting(null);
          setReconnect(null);
          setConnectHint(null);
          return;
        }
        if (selectedEdgeId) onSelectEdge(null);
        if (selectedIds().length > 0 || selectedNodeId) onSelectNode(null);
        return;
      }

      if (
        !mod &&
        (e.key === "ArrowUp" ||
          e.key === "ArrowDown" ||
          e.key === "ArrowLeft" ||
          e.key === "ArrowRight")
      ) {
        const ids = selectedIds();
        if (ids.length === 0) return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        const set = new Set(ids);
        onChange(
          nodes.map((node) =>
            set.has(node.id)
              ? {
                  ...node,
                  position: {
                    x: node.position.x + dx,
                    y: node.position.y + dy,
                  },
                }
              : node,
          ),
          edges,
        );
        return;
      }

      if (mod && key === "c") {
        if (copySelection()) e.preventDefault();
        return;
      }
      if (mod && key === "v") {
        e.preventDefault();
        pasteFromClipboard();
        return;
      }
      if (mod && key === "d") {
        if (selectedIds().length > 0) {
          e.preventDefault();
          copySelection();
          pasteFromClipboard();
        }
        return;
      }
      if (mod && key === "a") {
        if (nodes.length === 0) return;
        e.preventDefault();
        const allIds = nodes.map((node) => node.id);
        if (onSelectNodes) onSelectNodes(allIds);
        else onSelectNode(allIds[allIds.length - 1], false);
        onSelectEdge(null);
        return;
      }
      if (mod && (e.key === "0" || key === "0")) {
        e.preventDefault();
        fitView();
        return;
      }
      if (mod && (e.key === "=" || e.key === "+")) {
        e.preventDefault();
        zoomBy(1.15);
        return;
      }
      if (mod && (e.key === "-" || e.key === "_")) {
        e.preventDefault();
        zoomBy(1 / 1.15);
        return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    nodes,
    edges,
    selectedNodeId,
    selectedNodeIds,
    selectedEdgeId,
    connecting,
    reconnect,
    onChange,
    onSelectNode,
    onSelectNodes,
    onSelectEdge,
    selectedIds,
    notifyCanvas,
    fitView,
    zoomBy,
    t,
  ]);

  // 拖动预览期间，连线端点也跟随预览位置
  const displayNodes = previewNodes ?? nodes;
  const nodeById = (id: string) => displayNodes.find((n) => n.id === id);
  const employeeById = useMemo(
    () => new Map(employees.map((employee) => [employee.id, employee])),
    [employees],
  );
  /*
   * 传给 memo 化 NodeCard 的稳定回调：实现通过 ref 取最新值，
   * 这样拖拽 / 平移 / 选中变化时未变化的节点卡片不会跟着重渲染。
   */
  const nodePointerDownRef = useRef(onNodePointerDown);
  nodePointerDownRef.current = onNodePointerDown;
  const stableNodePointerDown = useCallback(
    (e: React.PointerEvent, node: WorkflowNode) =>
      nodePointerDownRef.current(e, node),
    [],
  );
  const startConnectRef = useRef(startConnect);
  startConnectRef.current = startConnect;
  const stableStartConnect = useCallback(
    (e: React.PointerEvent, node: WorkflowNode) =>
      startConnectRef.current(e, node),
    [],
  );

  return (
    <div
      ref={canvasRef}
      tabIndex={0}
      role="application"
      aria-label={t("workflows.canvas.ariaLabel")}
      className={`wf-canvas ${panning || spaceHeld ? "panning" : ""}`}
      style={spaceHeld ? { cursor: "grab" } : undefined}
      onPointerDown={onCanvasPointerDown}
    >
      {/* 居中容器负责定位，胶囊自身不再做 translate —— 避免半像素位移让文字发虚 */}
      <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex flex-col items-center gap-1.5 px-4">
        <span className="ui-ring rounded-lg bg-bg px-3 py-1.5 ui-type-sub leading-none text-text-muted">
          {t("workflows.canvas.hintBar")}
        </span>
        {canvasNotice && (
          <span
            role="status"
            className="rounded-lg border border-error/40 bg-error-bg px-3 py-1.5 ui-type-sub leading-none text-error shadow-[var(--c-shadow-sm)]"
          >
            {canvasNotice}
          </span>
        )}
      </div>

      {selectionBox && (
        <div
          aria-hidden
          className="pointer-events-none absolute z-20 rounded-sm border border-accent bg-accent/10"
          style={{
            left: selectionBox.x,
            top: selectionBox.y,
            width: selectionBox.w,
            height: selectionBox.h,
          }}
        />
      )}

      <div
        className="wf-world"
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}
      >
        {guides.x !== undefined && (
          <div className="wf-guide vertical" style={{ left: guides.x }} />
        )}
        {guides.y !== undefined && (
          <div className="wf-guide horizontal" style={{ top: guides.y }} />
        )}
        <svg className="wf-svg">
          {edges
            // 改连过程中先隐藏原连线，避免视觉上出现两条
            .filter((edge) => edge.id !== reconnect?.edgeId)
            .map((edge) => {
              const s = nodeById(edge.source);
              const t = nodeById(edge.target);
              if (!s || !t) return null;
              const geo = edgeGeometry(s, t);
              const active = edge.id === selectedEdgeId;
              return (
                <g
                  key={edge.id}
                  data-edge-id={edge.id}
                  className="wf-edge"
                >
                  <path
                    className="wf-edge-hit"
                    d={geo.d}
                    stroke="transparent"
                    strokeWidth={24}
                    fill="none"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSelectEdge(edge.id);
                      onSelectNode(null);
                    }}
                  />
                  <path
                    className="wf-edge-line"
                    d={geo.d}
                    fill="none"
                    stroke="var(--c-accent)"
                    strokeOpacity={active ? 1 : 0.45}
                    strokeWidth={active ? 2.4 : 1.8}
                    markerEnd={`url(#${markerId})`}
                  />
                </g>
              );
            })}

          {connecting &&
            (() => {
              const s = nodeById(connecting.from);
              if (!s) return null;
              const x1 = s.position.x + WF_NODE_W;
              const y1 = s.position.y + WF_NODE_H / 2;
              const dx = Math.max(56, Math.abs(connecting.x - x1) * 0.5);
              return (
                <path
                  d={`M ${x1} ${y1} C ${x1 + dx} ${y1}, ${connecting.x - dx} ${connecting.y}, ${connecting.x} ${connecting.y}`}
                  stroke="var(--c-accent)"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  fill="none"
                />
              );
            })()}

          {reconnect &&
            (() => {
              const s = nodeById(reconnect.source);
              if (!s) return null;
              const x1 = s.position.x + WF_NODE_W;
              const y1 = s.position.y + WF_NODE_H / 2;
              const dx = Math.max(56, Math.abs(reconnect.x - x1) * 0.5);
              return (
                <path
                  d={`M ${x1} ${y1} C ${x1 + dx} ${y1}, ${reconnect.x - dx} ${reconnect.y}, ${reconnect.x} ${reconnect.y}`}
                  stroke="var(--c-accent)"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  fill="none"
                />
              );
            })()}

          <defs>
            <marker
              id={markerId}
              viewBox="0 0 10 10"
              refX={9}
              refY={5}
              markerWidth={6}
              markerHeight={6}
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--c-accent)" />
            </marker>
          </defs>
        </svg>

        {displayNodes.map((node) => (
          <NodeCard
            key={node.id}
            node={node}
            employee={
              node.config.employeeId
                ? employeeById.get(node.config.employeeId)
                : undefined
            }
            selected={selectedNodeIds.includes(node.id)}
            dragging={drag?.id === node.id}
            connectState={
              connectHint?.targetId === node.id
                ? connectHint.valid
                  ? "valid"
                  : "invalid"
                : null
            }
            issues={nodeIssues[node.id]}
            onPointerDown={stableNodePointerDown}
            onStartConnect={stableStartConnect}
          />
        ))}

        {/* 选中连线后的操作层：× 删除，拖动端点改连 */}
        {selectedEdgeId &&
          !reconnect &&
          (() => {
            const edge = edges.find((item) => item.id === selectedEdgeId);
            if (!edge) return null;
            const source = nodeById(edge.source);
            const target = nodeById(edge.target);
            if (!source || !target) return null;
            const geo = edgeGeometry(source, target);

            return (
              <>
                <button
                  type="button"
                  data-canvas-ui
                  className="wf-edge-delete"
                  style={{ left: geo.mx, top: geo.my }}
                  title={t("workflows.canvas.deleteEdge")}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    onChange(
                      nodes,
                      edges.filter((item) => item.id !== edge.id),
                    );
                    onSelectEdge(null);
                  }}
                >
                  <X className="h-3 w-3" />
                </button>
                <div
                  className="wf-reconnect"
                  style={{ left: geo.x2, top: geo.y2 }}
                  title={t("workflows.canvas.dragReconnect")}
                  onPointerDown={(e) => startReconnect(e, edge)}
                />
              </>
            );
          })()}
      </div>

      {displayNodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <p className="rounded-xl border border-dashed border-border px-6 py-4 ui-type-item text-text-muted">
            {t("workflows.canvas.emptyHint")}
          </p>
        </div>
      )}

      <div
        data-canvas-ui
        className="ui-ring ui-glass absolute bottom-3 left-3 z-10 flex items-center gap-1 rounded-lg p-1"
      >
        <button
          type="button"
          onClick={() => zoomBy(1.15)}
          title={t("workflows.canvas.zoomIn")}
          className="rounded-lg p-2 text-text-muted transition-colors hover:bg-surface-hover hover:text-text active:scale-95"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => zoomBy(1 / 1.15)}
          title={t("workflows.canvas.zoomOut")}
          className="rounded-lg p-2 text-text-muted transition-colors hover:bg-surface-hover hover:text-text active:scale-95"
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={fitView}
          title={t("workflows.canvas.fitView")}
          className="rounded-lg p-2 text-text-muted transition-colors hover:bg-surface-hover hover:text-text active:scale-95"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
        <span className="px-2 ui-type-code text-text-muted">
          {Math.round(view.k * 100)}%
        </span>
      </div>
    </div>
  );
}

// ============================================================================
// 节点卡片
// ============================================================================

const NodeCard = memo(function NodeCard({
  node,
  employee,
  selected,
  dragging,
  connectState,
  issues,
  onPointerDown,
  onStartConnect,
}: {
  node: WorkflowNode;
  employee: DigitalEmployee | undefined;
  selected: boolean;
  dragging: boolean;
  /** 连线拖拽悬停在该节点上时：合法 / 非法高亮 */
  connectState?: "valid" | "invalid" | null;
  /** 当前编辑状态下该节点存在的问题 */
  issues?: string[];
  onPointerDown: (e: React.PointerEvent, node: WorkflowNode) => void;
  onStartConnect: (e: React.PointerEvent, node: WorkflowNode) => void;
}) {
  const t = useT();
  const desc =
    node.type === "start"
      ? t("workflows.canvas.descStart")
      : node.type === "end"
        ? t("workflows.canvas.descEnd")
        : employee
          ? t("workflows.canvas.descEmployee", { name: employee.name })
          : t("workflows.canvas.descAssistant");

  /** 画布上只保留最影响流程走向的两条信息：失败策略 + 是否人工审核 */
  const failureLabel =
    node.config.failureStrategy === "skip"
      ? t("workflows.canvas.failSkip")
      : node.config.failureStrategy === "retry"
        ? t("workflows.canvas.retryCount", { count: node.config.maxRetries })
        : t("workflows.canvas.failStop");

  return (
    <div
      data-node-id={node.id}
      role="button"
      tabIndex={0}
           aria-label={t(
        node.type === "start"
          ? "workflows.canvas.nodeAriaStart"
          : node.type === "end"
            ? "workflows.canvas.nodeAriaEnd"
            : "workflows.canvas.nodeAriaEmployee",
        { name: node.name },
      )}
      aria-pressed={selected}
      title={issues && issues.length > 0 ? issues.join("\n") : undefined}
      className={`wf-node ${selected ? "selected" : ""} ${dragging ? "dragging" : ""} ${
        issues && issues.length > 0 ? "has-issue" : ""
      }`}
      style={{
        left: node.position.x,
        top: node.position.y,
        width: WF_NODE_W,
        height: WF_NODE_H,
        ...(connectState === "valid"
          ? { outline: "2px solid var(--c-success, var(--c-accent))" }
          : connectState === "invalid"
            ? { outline: "2px solid var(--c-error)" }
            : {}),
      }}
      onPointerDown={(e) => onPointerDown(e, node)}
    >
      <div className="wf-node-head">
        {node.type === "employee" && employee ? (
          <EmployeeAvatar employee={employee} size={28} />
        ) : (
          <span
            className={`wf-node-icon ${
              node.type === "start"
                ? "text-success"
                : node.type === "employee"
                  ? "text-accent"
                  : "text-text-muted"
            }`}
          >
            {node.type === "start" ? (
              <Play className="h-4 w-4" />
            ) : node.type === "end" ? (
              <Flag className="h-4 w-4" />
            ) : (
              <Bot className="h-4 w-4" />
            )}
          </span>
        )}
        <span className="wf-node-title">{node.name}</span>

        {node.type === "employee" && node.config.taskDetail.trim() && (
          <span
            title={t("workflows.canvas.taskDetailFilled")}
            className="shrink-0 text-text-muted"
          >
            <FileText className="h-3.5 w-3.5" />
          </span>
        )}
      </div>

      <div className="wf-node-body">
        <p className="wf-node-desc">{desc}</p>
        {node.type === "employee" && (
          <div className="wf-node-meta">
            {employee ? (
              <span className="wf-node-chip">{failureLabel}</span>
            ) : (
              <span className="wf-node-chip warn">
                {t("workflows.canvas.needsConfig")}
              </span>
            )}
            {employee && node.config.reviewMode === "manual" && (
              <span className="wf-node-chip">
                {t("workflows.canvas.manualReview")}
              </span>
            )}
          </div>
        )}
      </div>

      {node.type !== "start" && (
        <div className="wf-port in" title={t("workflows.canvas.portIn")} />
      )}
      {node.type !== "end" && (
        <div
          className="wf-port out"
          title={t("workflows.canvas.portOut")}
          onPointerDown={(e) => onStartConnect(e, node)}
        />
      )}
    </div>
  );
});
