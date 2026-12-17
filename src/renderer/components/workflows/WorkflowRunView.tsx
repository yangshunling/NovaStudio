/**
 * 工作流运行详情
 *
 * 左侧：本次运行的全部节点，点击切换。
 * 右侧：选中节点的状态 + 完整对话过程（不再展示结果、输入、诊断与事件日志）。
 * 最右：本次运行工作区的文件树，带 Git 变更标记，始终展示不可收起。
 */

import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, ArrowLeft, Check, FileText, FolderOpen, PauseCircle, Pencil, RefreshCw, RotateCw, Square, X } from "lucide-react";
import { ipc } from "../../lib/ipc";
import { registerWorkflowRunLoader } from "../../lib/workflow-run-sync";
import { formatBytes } from "../../lib/utils";
import { toast } from "../../stores/toast";
import { confirmDialog } from "../../stores/confirm";
import { appendEvent } from "@shared/agent-events";
import { MessageGroup } from "../chat/MessageList";
import { formatDateTime } from "@shared/time";
import { MarkdownRenderer } from "../ui/MarkdownRenderer";
import { Button } from "../ui/Button";
import { Elapsed } from "../ui/Elapsed";
import { Dialog } from "../ui/Dialog";
import { EmptyState, LoadingState } from "../ui/EmptyState";
import { Modal } from "../ui/Modal";
import { Page } from "../ui/Page";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { WorkspacePanelContainer } from "../workspaces/WorkspacePanelContainer";
import { useChatStore } from "../../stores/chat";
import {
  ACTIVE_RUN_STATUSES,
  NODE_STATUS,
  RUN_STATUS,
} from "../../lib/workflow/status";
import type {
  AgentEvent,
  FileEntry,
  Message,
  WorkflowNodeLiveTranscript,
  WorkflowNodeRun,
  WorkflowNodeRunDetail,
  WorkflowRunDetail,
  WorkflowRunStatus,
} from "@shared/types";
import { errorMessage } from "@shared/error";
import { Spinner } from "../ui/Spinner";
import { useT } from "../../i18n";

/*
 * 文件预览会引入 Shiki / Office / PDF 等重资源，只有真正点开文件时才需要。
 * 懒加载后不进入工作流页的首屏依赖图。
 */
const FilePreview = lazy(() =>
  import("../files/FilePreview").then((module) => ({
    default: module.FilePreview,
  })),
);

// ============================================================================
// 实时对话缓冲
//
// 主进程按 seq 推送原始事件；节点详情接口同时返回一份快照。
// 两侧可能乱序到达，因此按 seq 去重合并，再按顺序重放 appendEvent。
// ============================================================================

interface LiveItem {
  seq: number;
  event: AgentEvent;
}

interface LiveEntry {
  attempt: number;
  round: number;
  seq: number;
  items: LiveItem[];
  folded: AgentEvent[];
}

type LiveMap = Record<string, LiveEntry>;

/** 与主进程保持一致的事件上限：超出后只保留最近一段，避免长节点吃满内存 */
const MAX_LIVE_EVENTS = 20_000;

/**
 * 合并相邻的同类型增量事件。
 *
 * 逐条 appendEvent 处理相邻 text_delta / thinking_delta 与先合并 delta
 * 再处理一次的结果完全等价（都是拼接到同一个块），但可以避免每来一个
 * token 就复制一次正文与事件数组。只合并真正相邻的同类型事件，
 * 非增量事件保持原有顺序与边界。
 */
function coalesceDeltas(events: readonly AgentEvent[]): AgentEvent[] {
  const merged: AgentEvent[] = [];
  for (const event of events) {
    const last = merged[merged.length - 1];
    if (event.type === "text_delta" && last?.type === "text_delta") {
      merged[merged.length - 1] = {
        type: "text_delta",
        delta: last.delta + event.delta,
      };
    } else if (
      event.type === "thinking_delta" &&
      last?.type === "thinking_delta"
    ) {
      merged[merged.length - 1] = {
        type: "thinking_delta",
        delta: last.delta + event.delta,
      };
    } else {
      merged.push(event);
    }
  }
  return merged;
}

/** 把事件批量折叠到已有事件流上；只在真正需要追加时复制数组 */
function foldAppendedEvents(
  folded: AgentEvent[],
  incoming: readonly AgentEvent[],
): AgentEvent[] {
  let events = folded;
  for (const event of coalesceDeltas(incoming)) {
    events = appendEvent(events, event);
  }
  return events;
}

/** 按 seq 顺序把原始事件折叠成可渲染的事件流（与聊天页的收敛规则一致） */
function foldLiveItems(items: LiveItem[]): AgentEvent[] {
  const sorted = [...items].sort((a, b) => a.seq - b.seq);
  let events: AgentEvent[] = [];
  for (const event of coalesceDeltas(sorted.map((item) => item.event))) {
    events = appendEvent(events, event);
  }
  return events;
}

function liveEntryFrom(
  attempt: number,
  round: number,
  items: LiveItem[],
): LiveEntry {
  let sorted = [...items].sort((a, b) => a.seq - b.seq);
  if (sorted.length > MAX_LIVE_EVENTS) {
    sorted = sorted.slice(-MAX_LIVE_EVENTS);
  }
  return {
    attempt,
    round,
    seq: sorted[sorted.length - 1]?.seq ?? 0,
    items: sorted,
    folded: foldLiveItems(sorted),
  };
}

interface LivePayload {
  nodeRunId: string;
  attempt: number;
  round: number;
  seq: number;
  event: AgentEvent;
}

/**
 * 按节点分批合并一组推送事件。
 *
 * 顺序语义与逐条合并完全一致：尝试 / 轮次变化时重置条目；重复或更旧的
 * seq 跳过；连续 seq 追加；出现缺口或超出上限时整体重排并重算 folded。
 * 区别在于整个批次只在末尾更新一次条目，items 只拼接一次，
 * 相邻的同类 delta 先合并再折叠，避免逐事件复制整段历史。
 */
function mergeLiveNodeBatch(
  prev: LiveMap,
  nodeRunId: string,
  payloads: readonly LivePayload[],
): LiveMap {
  const existing = prev[nodeRunId];
  let hasEntry = Boolean(existing);
  let attempt = existing?.attempt ?? 0;
  let round = existing?.round ?? 0;
  let seq = existing?.seq ?? 0;
  let baseItems: LiveItem[] = existing?.items ?? [];
  let baseFolded: AgentEvent[] = existing?.folded ?? [];
  const appendedItems: LiveItem[] = [];
  const appendedEvents: AgentEvent[] = [];
  let changed = false;

  /** 把当前累积的增量落成完整条目（缺口 / 超限裁剪时使用） */
  const materialize = (items: LiveItem[], nextSeq?: number): void => {
    const entry = liveEntryFrom(attempt, round, items);
    const entrySeq = nextSeq === undefined ? entry.seq : nextSeq;
    baseItems = entry.items;
    baseFolded = entry.folded;
    seq = entrySeq;
    appendedItems.length = 0;
    appendedEvents.length = 0;
  };

  for (const payload of payloads) {
    const item: LiveItem = { seq: payload.seq, event: payload.event };
    if (!hasEntry || attempt !== payload.attempt || round !== payload.round) {
      const entry = liveEntryFrom(payload.attempt, payload.round, [item]);
      hasEntry = true;
      attempt = entry.attempt;
      round = entry.round;
      seq = entry.seq;
      baseItems = entry.items;
      baseFolded = entry.folded;
      appendedItems.length = 0;
      appendedEvents.length = 0;
      changed = true;
      continue;
    }
    if (item.seq <= seq) continue; // 重复或更旧的事件
    if (item.seq === seq + 1) {
      if (baseItems.length + appendedItems.length + 1 > MAX_LIVE_EVENTS) {
        // 超出上限：只保留最近一段，并保持 seq 与主进程一致
        materialize([...baseItems, ...appendedItems, item], item.seq);
      } else {
        appendedItems.push(item);
        appendedEvents.push(item.event);
        seq = item.seq;
      }
      changed = true;
      continue;
    }
    // 中间有缺口（快照还没到）：整体重排后重算
    const previousSeq = seq;
    materialize([...baseItems, ...appendedItems, item]);
    seq = Math.max(seq, previousSeq, item.seq);
    changed = true;
  }

  if (!changed || !hasEntry) return prev;
  const items =
    appendedItems.length > 0 ? [...baseItems, ...appendedItems] : baseItems;
  const folded =
    appendedEvents.length > 0
      ? foldAppendedEvents(baseFolded, appendedEvents)
      : baseFolded;
  return {
    ...prev,
    [nodeRunId]: { attempt, round, seq, items, folded },
  };
}

/** 合并节点详情接口返回的快照（通常是推送的前缀） */
function mergeLiveSnapshot(
  prev: LiveMap,
  nodeRunId: string,
  snapshot: WorkflowNodeLiveTranscript,
): LiveMap {
  const incoming = snapshot.events.map((event, index) => ({
    seq: index + 1,
    event,
  }));
  const current = prev[nodeRunId];
  if (
    !current ||
    current.attempt !== snapshot.attempt ||
    current.round !== snapshot.round
  ) {
    const entry = liveEntryFrom(snapshot.attempt, snapshot.round, incoming);
    // 主进程可能只保留前缀（seq 大于 events.length）：以快照 seq 为准，
    // 后续推送才能连续合并，否则每个事件都会因为“缺口”重新折叠整段历史。
    entry.seq = snapshot.seq;
    return { ...prev, [nodeRunId]: entry };
  }
  const seen = new Set(current.items.map((item) => item.seq));
  const missing = incoming.filter((item) => !seen.has(item.seq));
  if (missing.length === 0) {
    return snapshot.seq > current.seq
      ? { ...prev, [nodeRunId]: { ...current, seq: snapshot.seq } }
      : prev;
  }
  const entry = liveEntryFrom(snapshot.attempt, snapshot.round, [
    ...current.items,
    ...missing,
  ]);
  entry.seq = Math.max(current.seq, snapshot.seq, entry.seq);
  return { ...prev, [nodeRunId]: entry };
}

export function WorkflowRunView({
  runId,
  onBack,
}: {
  runId: string;
  onBack: () => void;
}) {
  const t = useT();
  const [detail, setDetail] = useState<WorkflowRunDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** 已有详情后刷新失败：界面保留旧数据，但明确提示「数据可能已过期」并提供刷新 */
  const [staleError, setStaleError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [approvalNotes, setApprovalNotes] = useState<Record<string, string>>({});
  /** 正在提交审核的节点 id 集合：各审核卡片互相独立，不因一个节点处理而禁用全部 */
  const decidingRef = useRef<Set<string>>(new Set());
  const [decidingActions, setDecidingActions] = useState<
    Record<string, "approve" | "reject" | "revise">
  >({});
  /** 文件树里点开的文件，用内置弹窗预览（运行详情没有文件标签栏） */
  const [previewFile, setPreviewFile] = useState<FileEntry | null>(null);
  const projects = useChatStore((s) => s.projects);

  const [selectedNodeRunId, setSelectedNodeRunId] = useState<string | null>(null);
  const [nodeDetail, setNodeDetail] = useState<WorkflowNodeRunDetail | null>(null);
  const [nodeDetailLoading, setNodeDetailLoading] = useState(false);
  /** nodeRunId → 运行中的实时对话；节点结束后不再展示，以落库消息为准 */
  const [liveMap, setLiveMap] = useState<LiveMap>({});

  const previousStatus = useRef<WorkflowRunStatus | null>(null);
  const detailRef = useRef<WorkflowRunDetail | null>(null);
  detailRef.current = detail;
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // ---- 运行详情：初始加载 + 统一刷新器（事件防抖 + 活跃运行 10 秒兜底） ----
  const reload = useCallback(async () => {
    try {
      const next = await ipc.getWorkflowRun(runId);
      if (!mountedRef.current) return;
      setDetail(next);
      setError(next ? null : t("workflows.runView.notFound"));
      setStaleError(null);
    } catch (err) {
      if (!mountedRef.current) return;
      const message = errorMessage(err);
      if (detailRef.current) {
        // 已有数据时保留快照，但必须让用户知道看到的可能不是最新状态
        setStaleError(message);
      } else {
        setError(message);
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [runId, t]);

  useEffect(() => {
    void reload();
    // 推送 + 兜底轮询统一由 workflow-run-sync 持有；运行期间漏掉事件也能自愈
    const off = registerWorkflowRunLoader({
      run: () => reload(),
      isActive: () => {
        const current = detailRef.current;
        return !!current && ACTIVE_RUN_STATUSES.has(current.run.status);
      },
    });
    return off;
  }, [reload]);

  /** 手动刷新：带进行中反馈 */
  const manualRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await reload();
    } finally {
      if (mountedRef.current) setRefreshing(false);
    }
  };

  // 结束提示只弹一次
  useEffect(() => {
    const status = detail?.run.status;
    if (!status) return;
    const previous = previousStatus.current;
    previousStatus.current = status;
    if (!previous || previous === status) return;
    if (status === "succeeded")
      toast.success(t("workflows.runView.completed"));
    else if (status === "failed")
      toast.error(
        detail?.run.error || t("workflows.runView.failed"),
        5000,
      );
    else if (status === "canceled")
      toast.info(t("workflows.runView.canceled"));
    // interrupted 有两种来源：应用退出、人工审核超时。原因以后端记录为准
    else if (status === "interrupted")
      toast.error(
        detail?.run.error || t("workflows.runView.interrupted"),
        5000,
      );
  }, [detail?.run.status, detail?.run.error, t]);

  const nodes = detail?.nodes ?? [];

  /** 本次运行绑定的工作区：文件树只读这个目录，不跟随会话当前工作区 */
  const workspaceProject = useMemo(
    () =>
      projects.find((project) => project.id === detail?.run.workspaceId) ?? null,
    [projects, detail?.run.workspaceId],
  );

  /*
   * 默认选中：优先正在执行 / 待审核 / 失败的首个节点（用户最关心的通常不是开始节点），
   * 其次才回退到第一个节点。一旦选中且节点仍存在就不再自动切换，尊重用户手动选择。
   */
  useEffect(() => {
    if (nodes.length === 0) {
      if (selectedNodeRunId) setSelectedNodeRunId(null);
      return;
    }
    if (nodes.some((node) => node.id === selectedNodeRunId)) return;
    const focus =
      nodes.find(
        (node) =>
          node.status === "awaiting_approval" ||
          node.status === "failed" ||
          node.status === "running" ||
          node.status === "retrying",
      ) ?? nodes[0];
    setSelectedNodeRunId(focus.id);
  }, [nodes, selectedNodeRunId]);

  /** 手动切换节点（审核卡片「查看完整产物」也走这里） */
  const pickNode = useCallback((id: string) => {
    setSelectedNodeRunId(id);
  }, []);

  const selectedNode = useMemo(
    () => nodes.find((node) => node.id === selectedNodeRunId) ?? null,
    [nodes, selectedNodeRunId],
  );

  /** 选中节点正在执行时的实时事件流；结束后改用落库消息 */
  const selectedLiveEvents = useMemo(() => {
    if (!selectedNode) return null;
    if (
      selectedNode.status !== "running" &&
      selectedNode.status !== "retrying"
    ) {
      return null;
    }
    const entry = liveMap[selectedNode.id];
    if (
      !entry ||
      entry.attempt !== selectedNode.attempt ||
      entry.round !== selectedNode.round
    ) {
      return null;
    }
    return entry.folded.length > 0 ? entry.folded : null;
  }, [liveMap, selectedNode]);

  /*
   * 详情区随实时 token 增长：贴近底部时自动跟随，用户上翻后暂停跟随，
   * 并显示「已暂停跟随 · 回到最新」浮动按钮，滚回底部自动恢复跟随。
   */
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const [following, setFollowing] = useState(true);
  const followingRef = useRef(true);
  const setFollow = useCallback((next: boolean) => {
    if (followingRef.current === next) return;
    followingRef.current = next;
    setFollowing(next);
  }, []);
  /** 审核卡片点击「查看完整产物」后滚动到节点详情区域 */
  const detailAnchorRef = useRef<HTMLDivElement>(null);
  const [pendingDetailScroll, setPendingDetailScroll] = useState(0);
  /** 切换节点时重新开启跟随，否则继承上一个节点的“已上翻”状态 */
  const followedNodeId = useRef<string | null>(null);
  useEffect(() => {
    if (followedNodeId.current !== selectedNodeRunId) {
      followedNodeId.current = selectedNodeRunId;
      stickToBottom.current = true;
      followingRef.current = true;
      setFollowing(true);
    }
    if (!stickToBottom.current) return;
    // 滚动跟随合并到帧内：实时事件可能同一帧多次提交，避免反复强制布局
    const frame = requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (!el || !stickToBottom.current) return;
      el.scrollTop = el.scrollHeight;
    });
    return () => cancelAnimationFrame(frame);
  }, [selectedLiveEvents, nodeDetail, selectedNodeRunId]);
  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom =
      el.scrollHeight - el.scrollTop - el.clientHeight < 24;
    stickToBottom.current = nearBottom;
    setFollow(nearBottom);
  };
  const scrollToLatest = () => {
    stickToBottom.current = true;
    setFollow(true);
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  };

  /** 文件树点击文件的稳定回调：避免实时事件刷新时让 WorkspacePanel 失效 */
  const openPreviewFile = useCallback((entry: FileEntry) => {
    setPreviewFile(entry);
  }, []);
  useEffect(() => {
    if (pendingDetailScroll === 0) return;
    const frame = requestAnimationFrame(() => {
      detailAnchorRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [pendingDetailScroll, selectedNodeRunId]);

  // 节点详情：随选中节点或该节点状态变化重新读取
  useEffect(() => {
    if (!selectedNodeRunId) {
      setNodeDetail(null);
      return;
    }
    let alive = true;
    setNodeDetailLoading(true);
    void ipc
      .getWorkflowNodeDetail(runId, selectedNodeRunId)
      .then((next) => {
        if (!alive) return;
        setNodeDetail(next);
        // 中途打开运行记录时，先用主进程内存里的快照补齐已产生的对话，
        // 后续增量由推送按 seq 合并。
        if (next?.live) {
          setLiveMap((prev) =>
            mergeLiveSnapshot(prev, selectedNodeRunId, next.live!),
          );
        }
      })
      .catch(() => {
        if (alive) setNodeDetail(null);
      })
      .finally(() => {
        if (alive) setNodeDetailLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [runId, selectedNodeRunId, selectedNode?.status]);

  /*
   * 节点执行中的实时事件：按 seq 合并。
   *
   * 实时事件更新 `liveMap` 会让整个运行详情页重渲染（含文件树与 Markdown），
   * 因此渲染侧合并到 64ms 一次，再交给 StreamingMarkdown 的块级复用与
   * 节流渲染消化；比逐 token 触发整页刷新平滑得多。
   */
  useEffect(() => {
    setLiveMap({});
    type PendingPayload = LivePayload & { runId: string };
    let pending: PendingPayload[] = [];
    let timer: ReturnType<typeof setTimeout> | null = null;
    const LIVE_FLUSH_MS = 64;

    const flush = (): void => {
      timer = null;
      if (pending.length === 0) return;
      const batch = pending;
      pending = [];
      // 按节点分组（Map 保留节点首次到达顺序，组内保持事件到达顺序），
      // 每个节点一次更新，避免同一批事件反复克隆整个 liveMap。
      const grouped = new Map<string, LivePayload[]>();
      for (const payload of batch) {
        let list = grouped.get(payload.nodeRunId);
        if (!list) {
          list = [];
          grouped.set(payload.nodeRunId, list);
        }
        list.push(payload);
      }
      setLiveMap((prev) => {
        let next = prev;
        for (const [nodeRunId, payloads] of grouped) {
          next = mergeLiveNodeBatch(next, nodeRunId, payloads);
        }
        return next;
      });
    };

    const off = ipc.on.workflowRunAgentEvent((payload) => {
      if (payload.runId !== runId) return;
      pending.push(payload);
      if (!timer) timer = setTimeout(flush, LIVE_FLUSH_MS);
    });

    return () => {
      off();
      if (timer) clearTimeout(timer);
    };
  }, [runId]);

  /** DAG 并行执行时可能有多个节点同时等待审核 */
  const awaitingNodes = useMemo(
    () => nodes.filter((node) => node.status === "awaiting_approval"),
    [nodes],
  );

  /**
   * 人工驳回意味着产物本身不合格，整条运行就此终止（主进程也会拒绝续跑）。
   * 界面必须同步：不能让用户点一个注定报错的「继续运行」。
   */
  const rejectedNode = useMemo(
    () => nodes.find((node) => node.decision === "rejected") ?? null,
    [nodes],
  );
  const canResumeRun = !rejectedNode;

  const decide = async (
    target: WorkflowNodeRun,
    action: "approve" | "reject" | "revise",
  ) => {
    // 按节点独立防重：一个节点提交审核时不阻塞其他待审核节点
    if (decidingRef.current.has(target.id)) return;
    decidingRef.current.add(target.id);
    setDecidingActions((current) => ({ ...current, [target.id]: action }));
    try {
      const handled = await ipc.approveWorkflowNode(
        runId,
        target.id,
        action,
        (approvalNotes[target.id] ?? "").trim() || undefined,
      );
      // 主进程返回 false：这条审批已失效（运行已结束或被另一处处理过）
      if (!handled) {
        toast.error(t("workflows.runView.decisionInvalid"), 5000);
        return;
      }
      setApprovalNotes((current) => ({ ...current, [target.id]: "" }));
      if (action === "approve")
        toast.success(t("workflows.runView.approvedToast"));
      else if (action === "revise")
        toast.success(t("workflows.runView.reviseSubmitted"));
      else toast.info(t("workflows.runView.rejectedToast"));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      decidingRef.current.delete(target.id);
      setDecidingActions((current) => {
        const next = { ...current };
        delete next[target.id];
        return next;
      });
    }
  };

  /**
   * 驳回：立即终止本次运行且不能重试，属于不可恢复操作，必须先二次确认。
   * 说明区已写明后果，但按钮紧邻「通过」，单次误点代价过高。
   */
  const rejectNode = async (target: WorkflowNodeRun) => {
    if (decidingRef.current.has(target.id)) return;
    const confirmed = await confirmDialog({
      title: t("workflows.runView.rejectTitle"),
      message: t("workflows.runView.rejectMessage"),
      confirmLabel: t("workflows.runView.rejectConfirm"),
      cancelLabel: t("common.cancel"),
      tone: "danger",
    });
    if (!confirmed) return;
    await decide(target, "reject");
  };

  /** 从指定节点（默认第一个失败节点）继续执行；会重置该节点及下游 */
  const resumeRun = async (nodeRunId?: string) => {
    if (busy) return;
    const confirmed = await confirmDialog({
      title: nodeRunId
        ? t("workflows.runView.resumeNodeTitle")
        : t("workflows.runView.resumeRunTitle"),
      message: nodeRunId
        ? t("workflows.runView.resumeNodeMessage")
        : t("workflows.runView.resumeRunMessage"),
      confirmLabel: t("workflows.runView.resumeConfirm"),
      cancelLabel: t("common.cancel"),
    });
    if (!confirmed) return;

    setBusy(true);
    try {
      await ipc.resumeWorkflowRun(runId, nodeRunId);
      toast.success(t("workflows.runView.resumed"));
    } catch (err) {
      toast.error(errorMessage(err), 5000);
    } finally {
      setBusy(false);
    }
  };

  const cancelRun = async () => {
    if (busy) return;
    const confirmed = await confirmDialog({
      title: t("workflows.runView.cancelTitle"),
      message: t("workflows.runView.cancelMessage"),
      confirmLabel: t("workflows.runView.cancelConfirm"),
      cancelLabel: t("common.cancel"),
      tone: "danger",
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      const handled = await ipc.cancelWorkflowRun(runId);
      // false：运行已经结束（可能在另一个窗口处理过），提示刷新而不是静默成功
      if (!handled) toast.error(t("workflows.runView.alreadyEnded"), 4000);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <Page>
        <LoadingState
          text={t("workflows.runView.loading")}
          className="h-full"
        />
      </Page>
    );
  }

  if (!detail) {
    return (
      <Page>
        <EmptyState
          hue="blue"
          icon={<FileText />}
          title={error ?? t("workflows.runView.notFound")}
          action={
            <Button variant="ghost" size="sm" onClick={onBack}>
              {t("workflows.runView.back")}
            </Button>
          }
        />
      </Page>
    );
  }

  const { run } = detail;

  /** 「要求修改」剩余轮数：由运行图快照里的节点配置与当前 round 推导 */
  const maxRevisionsFor = (target: WorkflowNodeRun): number => {
    const config = run.graph.nodes.find(
      (item) => item.id === target.nodeId,
    )?.config;
    return Math.min(
      3,
      Math.max(0, Math.round(Number(config?.maxRevisions ?? 1))),
    );
  };
  const remainingRevisions = (target: WorkflowNodeRun): number =>
    Math.max(0, maxRevisionsFor(target) - ((target.round ?? 1) - 1));

  const statusMeta = RUN_STATUS[run.status];
  const StatusIcon = statusMeta.icon;
  const active = ACTIVE_RUN_STATUSES.has(run.status);
  /** 成功与跳过分开统计：跳过不算「完成」，否则进度会虚高 */
  const succeededCount = nodes.filter((node) => node.status === "succeeded").length;
  const skippedCount = nodes.filter((node) => node.status === "skipped").length;
  const progressLabel =
    skippedCount > 0
      ? t("workflows.runView.progressWithSkipped", {
          succeeded: succeededCount,
          total: nodes.length,
          skipped: skippedCount,
        })
      : t("workflows.runView.progress", {
          succeeded: succeededCount,
          total: nodes.length,
        });

  return (
    <Page>
        <header className="ui-glass relative z-10 flex h-[var(--c-layout-header)] shrink-0 items-center gap-3 border-b border-border px-4">
          <Button
            variant="ghost"
            size="sm"
            icon={<ArrowLeft className="h-4 w-4" />}
            onClick={onBack}
            title={t("workflows.runView.backTitle")}
          >
            {t("workflows.runView.back")}
          </Button>

          <span className="h-5 w-px shrink-0 bg-border" />

          <div className="min-w-0">
            <p className="ui-type-title truncate text-text-secondary">
              {run.workflowName}
            </p>
            <p className="truncate ui-type-code-sm text-text-muted">
              {t("workflows.runView.runId", { id: run.id.slice(0, 8) })}
              {run.label ? ` · ${run.label}` : ""} ·{" "}
              {run.source === "trigger"
                ? run.triggerId
                  ? t("workflows.runView.sourceTriggerWithId", {
                      id: run.triggerId.slice(0, 8),
                    })
                  : t("workflows.runView.sourceTrigger")
                : t("workflows.runView.sourceManual")}{" "}
              · {run.workspacePath}
            </p>
          </div>

          <span
            className={`ml-1 flex shrink-0 items-center gap-1.5 ui-type-sub ${statusMeta.className}`}
          >
            <StatusIcon
              className={`h-3.5 w-3.5 ${active ? "animate-spin" : ""}`}
            />
                       {t(statusMeta.labelKey)}
          </span>

          <Elapsed
            startedAt={run.startedAt}
            finishedAt={run.finishedAt}
            className="shrink-0 ui-type-code text-text-muted"
          />
          <span className="shrink-0 ui-type-note text-text-muted">
            {progressLabel}
          </span>

          <div className="min-w-0 flex-1" />

          {run.error && (
            <span className="max-w-64 truncate ui-type-note text-error" title={run.error}>
              {run.error}
            </span>
          )}

          <Button
            variant="ghost"
            size="sm"
            className="shrink-0 rounded-full text-text-muted"
            icon={<RefreshCw className="h-3.5 w-3.5" />}
            loading={refreshing}
            onClick={() => void manualRefresh()}
            title={t("workflows.runView.refreshTitle")}
            aria-label={t("workflows.runView.refreshTitle")}
          />

          {active && (
            <Button
              variant="dangerSoft"
              size="sm"
              className="shrink-0"
              icon={<Square className="h-3.5 w-3.5" />}
              onClick={() => void cancelRun()}
              disabled={busy}
            >
              {t("workflows.runView.stop")}
            </Button>
          )}

          {!active &&
            canResumeRun &&
            (run.status === "failed" ||
              run.status === "canceled" ||
              run.status === "interrupted") && (
              <Button
                variant="primary"
                size="sm"
                className="shrink-0"
                icon={<RotateCw className="h-3.5 w-3.5" />}
                onClick={() => void resumeRun()}
                disabled={busy}
              >
                {t("workflows.runView.resume")}
              </Button>
            )}
        </header>

        {run.input && (
          <div className="flex items-start gap-2 border-b border-border bg-surface-hover/40 px-4 py-2 ui-type-note text-text-secondary">
            <span className="shrink-0 font-medium">
              {t("workflows.runView.runInput")}
            </span>
            <span
              className="line-clamp-3 min-w-0 flex-1 whitespace-pre-wrap break-words"
              title={run.input}
            >
              {run.input}
            </span>
          </div>
        )}

        {rejectedNode && (
          <div className="flex items-start gap-2 border-b border-border bg-warning/10 px-4 py-2.5 ui-type-note text-text-secondary">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
            <span>
              {t("workflows.runView.rejectedBanner", {
                name: rejectedNode.nodeName,
              })}
            </span>
          </div>
        )}

        {staleError && (
          <div
            role="alert"
            className="flex items-center gap-2 border-b border-error/30 bg-error-bg px-4 py-2 ui-type-note text-error"
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 flex-1 break-words">
              {t("workflows.runView.staleError", { error: staleError })}
            </span>
            <Button
              variant="ghost"
              size="xs"
              icon={<RefreshCw className="h-3 w-3" />}
              loading={refreshing}
              onClick={() => void manualRefresh()}
            >
              {t("workflows.runView.refresh")}
            </Button>
          </div>
        )}

        <div className="relative flex min-h-0 flex-1">
          {/* 左：节点列表 */}
          <aside className="flex w-[var(--c-size-side-panel)] shrink-0 flex-col border-r border-border bg-[var(--c-panel-bg)]">
            <div className="flex items-center justify-between px-4 pb-2 pt-4">
              <p className="ui-type-note font-medium text-text-muted">
                {t("workflows.runView.nodes")}
              </p>
              <span className="ui-type-code-sm text-text-muted">
                {progressLabel}
              </span>
            </div>
            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2.5 pb-4">
              {nodes.map((node) => (
                <NodeListItem
                  key={node.id}
                  node={node}
                  active={node.id === selectedNodeRunId}
                  onPick={pickNode}
                />
              ))}
              {nodes.length === 0 && (
                <p className="px-1 py-2 ui-type-note text-text-muted">
                  {t("workflows.runView.noNodes")}
                </p>
              )}
            </div>
          </aside>

          {/* 右：选中节点详情 */}
          <div className="relative flex min-w-0 flex-1 flex-col">
            <div
              ref={scrollRef}
              onScroll={handleScroll}
              className="min-h-0 flex-1 overflow-y-auto p-4"
            >
              {awaitingNodes.map((awaitingNode) => {
                const note = approvalNotes[awaitingNode.id] ?? "";
                const pendingAction = decidingActions[awaitingNode.id];
                const isSelected = awaitingNode.id === selectedNodeRunId;
                return (
                  <section
                    key={awaitingNode.id}
                    className={`mb-4 rounded-xl border p-4 transition-colors ${
                      isSelected
                        ? "border-accent bg-accent-soft/40"
                        : "border-accent/40 bg-accent-soft/30"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <PauseCircle className="h-4 w-4 shrink-0 text-accent" />
                      <p className="ui-type-item font-medium text-text">
                        {t("workflows.runView.awaitingTitle", {
                          name: awaitingNode.nodeName,
                        })}
                      </p>
                      <span className="ui-type-sub text-text-secondary">
                        {awaitingNode.employeeName ??
                          t("workflows.runView.genericAssistant")}
                      </span>
                    </div>
                    <p className="mt-2 ui-type-note text-text-secondary">
                      {t("workflows.runView.awaitingDesc", {
                        remaining: remainingRevisions(awaitingNode),
                      })}
                    </p>
                    {awaitingNode.outputSummary && (
                      <pre className="mt-3 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg bg-surface/60 p-3 ui-type-body text-text">
                        {awaitingNode.outputSummary}
                      </pre>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          pickNode(awaitingNode.id);
                          setPendingDetailScroll((value) => value + 1);
                        }}
                        className="ui-type-sub text-accent underline decoration-dotted underline-offset-2 hover:decoration-solid"
                        title={t("workflows.runView.viewFullTitle")}
                      >
                        {t("workflows.runView.viewFull")}
                        {awaitingNode.outputPath
                          ? t("workflows.runView.viewFullSuffix", {
                              name: awaitingNode.nodeName,
                            })
                          : ""}
                      </button>
                      {!isSelected && (
                        <span className="ui-type-sub text-text-muted">
                          {t("workflows.runView.otherNodeSelected")}
                        </span>
                      )}
                    </div>
                    <textarea
                      value={note}
                      onChange={(event) =>
                        setApprovalNotes((current) => ({
                          ...current,
                          [awaitingNode.id]: event.target.value,
                        }))
                      }
                      rows={2}
                      placeholder={t("workflows.runView.reviewNotePlaceholder")}
                      className="ui-ring mt-3 w-full resize-none rounded-lg bg-surface/60 px-3 py-2 ui-type-note text-text placeholder-text-muted outline-none"
                    />
                    <div className="mt-3 flex items-center justify-end gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="rounded-full"
                        icon={<X className="h-4 w-4" />}
                        onClick={() => void rejectNode(awaitingNode)}
                        disabled={Boolean(pendingAction)}
                        loading={pendingAction === "reject"}
                      >
                        {t("workflows.runView.reject")}
                      </Button>
                      {remainingRevisions(awaitingNode) > 0 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="rounded-full"
                          icon={<Pencil className="h-4 w-4" />}
                          onClick={() => void decide(awaitingNode, "revise")}
                          disabled={Boolean(pendingAction) || !note.trim()}
                          loading={pendingAction === "revise"}
                          title={
                            note.trim()
                              ? t("workflows.runView.reviseEnabledTitle")
                              : t("workflows.runView.reviseDisabledTitle")
                          }
                        >
                          {t("workflows.runView.revise")}
                        </Button>
                      )}
                      <Button
                        variant="primary"
                        size="sm"
                        className="rounded-full"
                        icon={<Check className="h-4 w-4" />}
                        onClick={() => void decide(awaitingNode, "approve")}
                        disabled={Boolean(pendingAction)}
                        loading={pendingAction === "approve"}
                      >
                        {t("workflows.runView.approve")}
                      </Button>
                    </div>
                  </section>
                );
              })}

              <div ref={detailAnchorRef} className="scroll-mt-2">
                {selectedNode ? (
                  <NodeDetailPanel
                    runId={runId}
                    node={selectedNode}
                    detail={nodeDetail}
                    loading={nodeDetailLoading}
                    live={selectedLiveEvents}
                    canResume={!active && canResumeRun}
                    resuming={busy}
                    onResume={() => void resumeRun(selectedNode.id)}
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2 py-16 text-center text-text-muted">
                    <FileText className="h-5 w-5 opacity-50" />
                    <p className="ui-type-body">
                      {t("workflows.runView.selectNodeHint")}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {!following && (
              <button
                type="button"
                onClick={scrollToLatest}
                className="ui-glass-strong ui-ring ui-depth absolute bottom-4 right-4 z-20 flex items-center gap-1.5 rounded-full px-3 py-1.5 ui-type-sub text-text-secondary transition-colors hover:text-text"
              >
                <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-accent" />
                {t("workflows.runView.pausedFollow")}
              </button>
            )}
          </div>

          {/*
            右：本次运行工作区的文件树。
            执行期间节点会不断改文件，文件树带 Git 状态标记（M / U / D…），
            节点结束与文件变化都会触发刷新。这里不给收起入口：执行过程中
            文件变化是必须可见的信息。窄窗口下改为覆盖层，
            避免三栏把节点详情压得过窄。
          */}
          <div className="flex shrink-0 max-[1400px]:absolute max-[1400px]:inset-y-0 max-[1400px]:right-0 max-[1400px]:z-40 max-[1400px]:shadow-[var(--c-shadow)]">
            <WorkspacePanelContainer
              project={workspaceProject}
              activePath={previewFile?.relativePath ?? null}
              allowReference={false}
              closable={false}
              liveRefresh={active}
              onOpenFile={openPreviewFile}
            />
          </div>
        </div>

        <Modal
          open={previewFile !== null}
          onClose={() => setPreviewFile(null)}
          widthClass="w-[min(1100px,94vw)]"
          className="h-[80vh]"
          ariaLabel={
            previewFile
              ? t("workflows.runView.previewAriaWithName", {
                  name: previewFile.name,
                })
              : t("workflows.runView.previewAria")
          }
        >
          {previewFile && workspaceProject && (
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center">
                  <Spinner className="h-5 w-5" />
                </div>
              }
            >
              <FilePreview
                tab={{
                  kind: "file",
                  id: `${workspaceProject.id}:${previewFile.relativePath}`,
                  projectId: workspaceProject.id,
                  relativePath: previewFile.relativePath,
                  name: previewFile.name,
                }}
                onClose={() => setPreviewFile(null)}
              />
            </Suspense>
          )}
        </Modal>
    </Page>
  );
}

// ============================================================================
// 左侧节点项
// ============================================================================

const NodeListItem = memo(function NodeListItem({
  node,
  active,
  onPick,
}: {
  node: WorkflowNodeRun;
  active: boolean;
  onPick: (id: string) => void;
}) {
  const t = useT();
  const meta = NODE_STATUS[node.status];
  const Icon = meta.icon;
  const spinning = node.status === "running" || node.status === "retrying";

  return (
    <button
      type="button"
      onClick={() => onPick(node.id)}
      className={`flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
        active
          ? "bg-surface-active text-text"
          : "text-text-secondary hover:bg-surface-hover hover:text-text"
      }`}
    >
      <Icon
        className={`mt-0.5 h-4 w-4 shrink-0 ${meta.className} ${
          spinning ? "animate-spin" : ""
        }`}
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate ui-type-item font-medium">{node.nodeName}</span>
          <span className={`shrink-0 ui-type-sub ${meta.className}`}>
                     {t(meta.labelKey)}
          </span>
        </span>
        <span className="mt-0.5 block truncate ui-type-note text-text-muted">
          {node.employeeName ?? t("workflows.runView.genericAssistant")}
          {node.attempt > 1
            ? ` · ${t("workflows.runView.attemptShort", {
                attempt: node.attempt,
              })}`
            : ""}{" "}
          ·{" "}
          <Elapsed startedAt={node.startedAt} finishedAt={node.finishedAt} />
        </span>
      </span>
    </button>
  );
});

// ============================================================================
// 历史消息窗口化
//
// 与聊天页的消息窗口同一思路：按渲染成本而不是条数限制首次挂载量。
// 长节点可能留下上百条工具调用与超长正文，一次性全部挂载会把整段正文
// 交给 Markdown 解析，打开节点时明显卡顿。
// ============================================================================

/** 首次最多挂载的正文预算（字符） */
const ATTEMPT_INITIAL_TEXT_BUDGET = 120_000;
/** 首次最多挂载多少条消息 */
const ATTEMPT_INITIAL_MESSAGE_WINDOW = 40;
/** 「载入更早」每次追加的正文预算（字符） */
const ATTEMPT_LOAD_EARLIER_BUDGET = 80_000;
/** 「载入更早」每次最多展开多少条 */
const ATTEMPT_LOAD_EARLIER_STEP = 40;
/** 单个事件折算的正文权重 */
const ATTEMPT_EVENT_WEIGHT = 120;

/** 估算一条消息的渲染成本 */
function attemptMessageWeight(message: Message): number {
  let chars = 0;
  for (const event of message.content) {
    if (event.type === "text" || event.type === "thinking") {
      chars += event.content.length;
    } else if (event.type === "tool_result") {
      chars += event.output.length;
    } else if (event.type === "tool_call") {
      chars += event.kind === "write" ? 2_000 : ATTEMPT_EVENT_WEIGHT * 2;
    } else if (event.type === "subagent_event") {
      const inner = event.event;
      if (inner.type === "text" || inner.type === "thinking") {
        chars += inner.content.length;
      } else {
        chars += ATTEMPT_EVENT_WEIGHT;
      }
    }
  }
  return chars + message.content.length * ATTEMPT_EVENT_WEIGHT;
}

/** 最近的窗口起点：从末尾往前累加，直到超出预算 */
function attemptWindowStart(messages: readonly Message[]): number {
  let weight = 0;
  let count = 0;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const next = attemptMessageWeight(messages[i]);
    if (
      count > 0 &&
      (count >= ATTEMPT_INITIAL_MESSAGE_WINDOW ||
        weight + next > ATTEMPT_INITIAL_TEXT_BUDGET)
    ) {
      break;
    }
    weight += next;
    count += 1;
  }
  return Math.max(0, messages.length - count);
}

/** 「载入更早」：从当前窗口继续往前，直到用完本次预算 */
function attemptEarlierStart(
  messages: readonly Message[],
  start: number,
): number {
  let weight = 0;
  let count = 0;
  let index = start - 1;
  for (; index >= 0; index -= 1) {
    const next = attemptMessageWeight(messages[index]);
    if (
      count > 0 &&
      (count >= ATTEMPT_LOAD_EARLIER_STEP ||
        weight + next > ATTEMPT_LOAD_EARLIER_BUDGET)
    ) {
      break;
    }
    weight += next;
    count += 1;
  }
  return Math.max(0, index + 1);
}

function AttemptMessages({
  messages,
  sessionId,
  resetKey,
}: {
  messages: Message[];
  sessionId: string | null;
  /** 节点 / 运行标识：变化时把窗口重置回最近一段 */
  resetKey: string;
}) {
  const t = useT();
  const [messageWindow, setMessageWindow] = useState<{
    key: string;
    start: number;
  }>(() => ({
    key: resetKey,
    start: attemptWindowStart(messages),
  }));
  const defaultStart = useMemo(
    () => attemptWindowStart(messages),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [resetKey, messages.length],
  );
  // 切换节点 / 运行后，首帧就使用新消息列表的窗口，避免沿用旧起点
  const baseStart =
    messageWindow.key === resetKey ? messageWindow.start : defaultStart;
  const start = Math.min(
    Math.max(baseStart, 0),
    Math.max(0, messages.length - 1),
  );
  const visibleMessages = useMemo(
    () => messages.slice(start),
    [messages, start],
  );

  // 节点或运行变化时重置窗口（例如从短节点切到长节点）
  useEffect(() => {
    setMessageWindow({ key: resetKey, start: attemptWindowStart(messages) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  const loadEarlier = () => {
    setMessageWindow((current) => {
      const base =
        current.key === resetKey
          ? current.start
          : attemptWindowStart(messages);
      return { key: resetKey, start: attemptEarlierStart(messages, base) };
    });
  };

  return (
    <>
      {start > 0 && (
        <div className="flex justify-center">
          <Button variant="ghost" size="xs" onClick={loadEarlier}>
            {t("workflows.runView.loadEarlierMessages")}
          </Button>
        </div>
      )}
      {visibleMessages.map((message) => (
        <MessageGroup
          key={message.id}
          events={message.content}
          isUser={message.role === "user"}
          sessionId={sessionId}
        />
      ))}
    </>
  );
}

// ============================================================================
// 节点详情
// ============================================================================

type NodeDetailTab =
  | "conversation"
  | "result"
  | "artifacts"
  | "notices"
  | "execution";

function NodeDetailPanel({
  runId,
  node,
  detail,
  loading,
  live,
  canResume,
  resuming = false,
  onResume,
}: {
  runId: string;
  node: WorkflowNodeRun;
  detail: WorkflowNodeRunDetail | null;
  loading: boolean;
  /** 节点执行中的实时事件流；不在运行时为 null */
  live: AgentEvent[] | null;
  /** 运行已结束时可从该节点继续 */
  canResume: boolean;
  /** 正在提交续跑请求（按钮显示 loading，避免重复点击） */
  resuming?: boolean;
  onResume: () => void;
}) {
  const t = useT();
  const [tab, setTab] = useState<NodeDetailTab>("conversation");
  const [preview, setPreview] = useState<{
    path: string;
    content: string;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState<string | null>(null);
  // 切换节点时回到对话页，避免停在“结果/产物”看到空内容
  useEffect(() => {
    setTab("conversation");
    setPreview(null);
  }, [node.id]);
  const meta = NODE_STATUS[node.status];
  const attempts = detail?.attempts ?? [];
  const files = detail?.files ?? [];
  const notices = detail?.notices ?? [];
  const hasConversation =
    attempts.some((attempt) => attempt.messages.length > 0) ||
    (live?.length ?? 0) > 0;

  const openFile = async (relativePath: string) => {
    const ok = await ipc.openWorkflowNodeFile(runId, node.id, relativePath);
    if (!ok) toast.error(t("workflows.runView.openFileFailed"));
  };

  const openDir = async () => {
    const ok = await ipc.openWorkflowNodeArtifacts(runId, node.id);
    if (!ok) toast.error(t("workflows.runView.openDirFailed"));
  };

  const previewFile = async (relativePath: string) => {
    setPreviewLoading(relativePath);
    try {
      const content = await ipc.readWorkflowNodeFile(
        runId,
        node.id,
        relativePath,
      );
      if (content === null) {
        toast.error(t("workflows.runView.previewFailed"));
      } else {
        setPreview({ path: relativePath, content });
      }
    } finally {
      setPreviewLoading(null);
    }
  };

  const tabs: Array<{ id: NodeDetailTab; label: string; count?: number }> = [
    { id: "conversation", label: t("workflows.runView.tabConversation") },
    { id: "result", label: t("workflows.runView.tabResult") },
    {
      id: "artifacts",
      label: t("workflows.runView.tabArtifacts"),
      count: files.length,
    },
    ...(notices.length > 0
      ? [
          {
            id: "notices" as const,
            label: t("workflows.runView.tabNotices"),
            count: notices.length,
          },
        ]
      : []),
    { id: "execution", label: t("workflows.runView.tabExecution") },
  ];

  return (
    <div className="space-y-3">
      {/* 基本信息 */}
      <section className="rounded-xl border border-border bg-surface-2/50 p-3.5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className={`flex items-center gap-1.5 ui-type-item font-medium ${meta.className}`}>
                     {t(meta.labelKey)}
          </span>
          <span className="ui-type-note text-text-secondary">
            {t("workflows.runView.executor", {
              name:
                node.employeeName ?? t("workflows.runView.genericAssistant"),
            })}
          </span>
          <span className="ui-type-note text-text-secondary">
            {t("workflows.runView.agent", { id: node.agentId ?? "—" })}
          </span>
          <span className="ui-type-note text-text-secondary">
            {t("workflows.runView.attemptRound", {
              attempt: node.attempt,
              round: node.round,
            })}
          </span>
        </div>

        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 ui-type-note text-text-muted">
          <span>
            {t("workflows.runView.startedAt", {
              time: formatDateTime(node.startedAt),
            })}
          </span>
          <span>
            {t("workflows.runView.finishedAt", {
              time: formatDateTime(node.finishedAt),
            })}
          </span>
          <span>
            {t("workflows.runView.duration")}
            <Elapsed startedAt={node.startedAt} finishedAt={node.finishedAt} />
          </span>
        </div>

        {node.decision && (
          <p
            className={`mt-2 rounded-lg px-2.5 py-2 ui-type-note ${
              node.decision === "approved"
                ? "bg-success/10 text-success"
                : "bg-error-bg text-error"
            }`}
          >
            {node.decision === "approved"
              ? t("workflows.runView.decidedApproved")
              : t("workflows.runView.decidedRejected")}
            {node.decidedAt ? ` · ${formatDateTime(node.decidedAt)}` : ""}
            {node.decisionNote ? ` · ${node.decisionNote}` : ""}
          </p>
        )}

        {node.error && (
          <p className="mt-2 rounded-lg bg-error-bg px-2.5 py-2 ui-type-note text-error">
            {node.error}
          </p>
        )}

        {canResume && node.nodeType === "employee" && (
          <div className="mt-3">
            <Button
              variant="ghost"
              size="sm"
              className=""
              icon={<RotateCw className="h-3.5 w-3.5" />}
              onClick={onResume}
              loading={resuming}
              disabled={resuming}
              title={t("workflows.runView.rerunNodeTitle")}
            >
              {t("workflows.runView.rerunNode")}
            </Button>
          </div>
        )}
      </section>

      <SegmentedTabs options={tabs} value={tab} onChange={setTab} />

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 ui-type-body text-text-muted">
          <Spinner className="h-4 w-4" />
          {t("workflows.runView.loadingNodeDetail")}
        </div>
      ) : tab === "conversation" ? (
        !hasConversation ? (
          <p className="py-10 text-center ui-type-note text-text-muted">
            {t("workflows.runView.noConversation")}
          </p>
        ) : (
          <div className="space-y-3">
            {attempts.map((attempt) => (
              <section
                key={`${attempt.attempt}-${attempt.round}`}
                className="overflow-hidden rounded-xl border border-border bg-surface-2/40"
              >
                <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2 ui-type-note">
                  <span className="font-medium text-text-secondary">
                    {t("workflows.runView.attemptRoundLong", {
                      attempt: attempt.attempt,
                      round: attempt.round,
                    })}
                    <span className="ml-2 ui-type-sub text-text-muted">
                      {attempt.kind === "revise"
                        ? t("workflows.runView.kindRevise")
                        : attempt.kind === "retry"
                          ? t("workflows.runView.kindRetry")
                          : t("workflows.runView.kindInitial")}
                    </span>
                  </span>
                  <span className="truncate ui-type-code-sm text-text-muted">
                    {attempt.sessionId
                      ? t("workflows.runView.sessionId", {
                          id: attempt.sessionId.slice(0, 8),
                        })
                      : t("workflows.runView.noSession")}
                  </span>
                </div>
                <div className="space-y-3 p-3">
                  {attempt.messages.length === 0 ? (
                    <p className="ui-type-note text-text-muted">
                      {t("workflows.runView.noAttemptConversation")}
                    </p>
                  ) : (
                    <AttemptMessages
                      messages={attempt.messages}
                      sessionId={attempt.sessionId}
                      resetKey={`${runId}:${node.id}`}
                    />
                  )}
                </div>
              </section>
            ))}

            {live && live.length > 0 && (
              <section className="overflow-hidden rounded-xl border border-accent/30 bg-accent-soft/20">
                <div className="border-b border-accent/20 px-3 py-2 ui-type-label text-accent">
                  {t("workflows.runView.liveExecution")}
                </div>
                <div className="p-3">
                  <MessageGroup
                    events={live}
                    isUser={false}
                    streaming
                    sessionId={node.sessionId}
                  />
                </div>
              </section>
            )}
          </div>
        )
      ) : tab === "result" ? (
        detail?.result?.trim() ? (
          <div className="rounded-xl border border-border bg-surface-2/50 p-4">
            <MarkdownRenderer content={detail.result} />
          </div>
        ) : (
          <p className="py-10 text-center ui-type-note text-text-muted">
            {t("workflows.runView.noResultFile")}
          </p>
        )
      ) : tab === "artifacts" ? (
        <div className="overflow-hidden rounded-xl border border-border bg-surface-2/50">
          <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
            <span className="ui-type-label text-text-secondary">
              {t("workflows.runView.artifactFiles", { count: files.length })}
            </span>
            <Button
              variant="ghost"
              size="xs"
              className="rounded-full"
              icon={<FolderOpen className="h-3.5 w-3.5" />}
              onClick={() => void openDir()}
            >
              {t("workflows.runView.openDir")}
            </Button>
          </div>
          {files.length === 0 ? (
            <p className="px-3 py-8 text-center ui-type-note text-text-muted">
              {t("workflows.runView.noArtifactFiles")}
            </p>
          ) : (
            <div className="divide-y divide-border">
              {files.map((file) => (
                <div
                  key={file.relativePath}
                  className="flex items-center gap-3 px-3 py-2"
                >
                  <FileText className="h-4 w-4 shrink-0 text-text-muted" />
                  <div className="min-w-0 flex-1">
                    <p
                      className="truncate ui-type-body text-text"
                      title={file.relativePath}
                    >
                      {file.relativePath}
                    </p>
                    <p className="ui-type-code-sm text-text-muted">
                      {formatBytes(file.size)}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="xs"
                    className="shrink-0"
                    loading={previewLoading === file.relativePath}
                    onClick={() => void previewFile(file.relativePath)}
                  >
                    {t("workflows.runView.preview")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    className="shrink-0"
                    onClick={() => void openFile(file.relativePath)}
                  >
                    {t("workflows.runView.open")}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : tab === "notices" ? (
        <div className="space-y-2">
          {notices.map((notice, index) => (
            <div
              key={`${notice.type}-${index}`}
              className={`rounded-xl border px-3 py-2.5 ui-type-note ${
                notice.level === "error"
                  ? "border-error/30 bg-error-bg text-error"
                  : notice.level === "warning"
                    ? "border-accent/30 bg-accent-soft/40 text-text-secondary"
                    : "border-border bg-surface-2/50 text-text-secondary"
              }`}
            >
              <div className="mb-1 flex items-center justify-between gap-2 ui-type-sub text-text-muted">
                <span>
                  {notice.type === "node_retry"
                    ? t("workflows.runView.noticeRetry")
                    : notice.type === "approval_decided"
                      ? t("workflows.runView.noticeApproval")
                      : t("workflows.runView.noticeInfo")}
                </span>
                <span className="tabular-nums">
                  {formatDateTime(notice.createdAt)}
                </span>
              </div>
              <p className="whitespace-pre-wrap">{notice.message}</p>
            </div>
          ))}
        </div>
      ) : (
        <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-xl border border-border bg-surface-2/50 p-4 ui-type-note text-text-secondary">
          {detail?.execution || t("workflows.runView.noExecutionInfo")}
        </pre>
      )}

      <Dialog
        open={preview !== null}
        onClose={() => setPreview(null)}
        title={
          preview
            ? t("workflows.runView.previewTitleWithPath", {
                path: preview.path,
              })
            : t("workflows.runView.preview")
        }
        width="xl"
      >
        <pre className="max-h-[65vh] overflow-auto whitespace-pre-wrap rounded-lg bg-surface-2/40 p-3 ui-type-code text-text-secondary">
          {preview?.content}
        </pre>
      </Dialog>
    </div>
  );
}
