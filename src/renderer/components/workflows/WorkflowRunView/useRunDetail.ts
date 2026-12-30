import { useCallback, useEffect, useRef, useState } from "react";
import { ipc } from "../../../lib/ipc";
import { registerWorkflowRunLoader } from "../../../lib/workflow-run-sync";
import { toast } from "../../../stores/toast";
import { confirmDialog } from "../../../stores/confirm";
import { ACTIVE_RUN_STATUSES } from "../../../lib/workflow/status";
import { useChatStore } from "../../../stores/chat";
import type {
  WorkflowNodeRun,
  WorkflowRunDetail,
  WorkflowRunStatus,
} from "@shared/types";
import { errorMessage } from "@shared/error";
import { useT } from "../../../i18n";

export function useRunDetail(runId: string) {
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
      isVisible: () => useChatStore.getState().viewMode === "workflow",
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

  return {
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
  };
}
