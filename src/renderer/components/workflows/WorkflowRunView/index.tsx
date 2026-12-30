/**
 * 工作流运行详情
 *
 * 左侧：本次运行的全部节点，点击切换。
 * 右侧：选中节点的状态 + 完整对话过程（不再展示结果、输入、诊断与事件日志）。
 * 最右：本次运行工作区的文件树，带 Git 变更标记，始终展示不可收起。
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { FileText } from "lucide-react";
import { ipc } from "../../../lib/ipc";
import { Button } from "../../ui/Button";
import { TextButton } from "../../ui/TextButton";
import { EmptyState, LoadingState } from "../../ui/EmptyState";
import { Page } from "../../ui/Page";
import { StatusDot } from "../../ui/StatusDot";
import { useChatStore } from "../../../stores/chat";
import { ACTIVE_RUN_STATUSES } from "../../../lib/workflow/status";
import { normalizeMaxRevisions } from "@shared/workflow-config";
import type {
  FileEntry,
  WorkflowNodeRun,
  WorkflowNodeRunDetail,
} from "@shared/types";
import { useT } from "../../../i18n";
import {
  mergeLiveNodeBatch,
  mergeLiveSnapshot,
  type LiveMap,
  type LivePayload,
} from "./live";
import { useRunDetail } from "./useRunDetail";
import { useRunScroll } from "./useRunScroll";
import { RunHeader } from "./RunHeader";
import { AwaitingApprovals } from "./AwaitingApprovals";
import { RunFilePane } from "./RunFilePane";
import { NodeListItem } from "./NodeListItem";
import { NodeDetailPanel } from "./NodeDetailPanel";

export function WorkflowRunView({
  runId,
  onBack,
}: {
  runId: string;
  onBack: () => void;
}) {
  const t = useT();
  const {
    detail,
    loading,
    error,
    staleError,
    refreshing,
    busy,
    approvalNotes,
    setApprovalNotes,
    decidingActions,
    manualRefresh,
    decide,
    rejectNode,
    resumeRun,
    cancelRun,
  } = useRunDetail(runId);
  /** 文件树里点开的文件，用内置弹窗预览（运行详情没有文件标签栏） */
  const [previewFile, setPreviewFile] = useState<FileEntry | null>(null);
  const projects = useChatStore((s) => s.projects);

  const [selectedNodeRunId, setSelectedNodeRunId] = useState<string | null>(null);
  const [nodeDetail, setNodeDetail] = useState<WorkflowNodeRunDetail | null>(null);
  const [nodeDetailLoading, setNodeDetailLoading] = useState(false);
  /** nodeRunId → 运行中的实时对话；节点结束后不再展示，以落库消息为准 */
  const [liveMap, setLiveMap] = useState<LiveMap>({});

  const nodes: WorkflowNodeRun[] = detail?.nodes ?? [];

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

  const {
    scrollRef,
    detailAnchorRef,
    following,
    handleScroll,
    scrollToLatest,
    setPendingDetailScroll,
  } = useRunScroll(selectedLiveEvents, nodeDetail, selectedNodeRunId);

  /** 文件树点击文件的稳定回调：避免实时事件刷新时让 WorkspacePanel 失效 */
  const openPreviewFile = useCallback((entry: FileEntry) => {
    setPreviewFile(entry);
  }, []);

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
    return normalizeMaxRevisions(config?.maxRevisions);
  };
  const remainingRevisions = (target: WorkflowNodeRun): number =>
    Math.max(0, maxRevisionsFor(target) - ((target.round ?? 1) - 1));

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
        <RunHeader
          run={run}
          rejectedNode={rejectedNode}
          staleError={staleError}
          progressLabel={progressLabel}
          refreshing={refreshing}
          busy={busy}
          canResumeRun={canResumeRun}
          onBack={onBack}
          onRefresh={() => void manualRefresh()}
          onCancel={() => void cancelRun()}
          onResume={() => void resumeRun()}
        />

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
              <AwaitingApprovals
                awaitingNodes={awaitingNodes}
                selectedNodeRunId={selectedNodeRunId}
                approvalNotes={approvalNotes}
                decidingActions={decidingActions}
                remainingRevisions={remainingRevisions}
                onNoteChange={(nodeId, value) =>
                  setApprovalNotes((current) => ({
                    ...current,
                    [nodeId]: value,
                  }))
                }
                onViewFull={(nodeId) => {
                  pickNode(nodeId);
                  setPendingDetailScroll((value) => value + 1);
                }}
                onDecide={(target, action) => void decide(target, action)}
                onReject={(target) => void rejectNode(target)}
              />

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
              <TextButton
                tone="plain"
                onClick={scrollToLatest}
                icon={<StatusDot status="active" size="xs" />}
                className="ui-glass-strong ui-ring ui-depth absolute bottom-4 right-4 z-20 gap-1.5 rounded-full px-3 py-1.5 text-text-secondary hover:text-text"
              >
                {t("workflows.runView.pausedFollow")}
              </TextButton>
            )}
          </div>

          <RunFilePane
            workspaceProject={workspaceProject}
            active={active}
            previewFile={previewFile}
            onOpenFile={openPreviewFile}
            onClosePreview={() => setPreviewFile(null)}
          />
        </div>
    </Page>
  );
}
