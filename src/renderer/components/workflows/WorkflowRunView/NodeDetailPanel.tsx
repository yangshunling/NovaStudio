import { useEffect, useState } from "react";
import { FileText, FolderOpen, RotateCw } from "lucide-react";
import { ipc } from "../../../lib/ipc";
import { formatBytes } from "../../../lib/utils";
import { toast } from "../../../stores/toast";
import { MessageGroup } from "../../chat/MessageList";
import { formatDateTime } from "@shared/time";
import { MarkdownRenderer } from "../../ui/MarkdownRenderer";
import { Button } from "../../ui/Button";
import { Elapsed } from "../../ui/Elapsed";
import { Dialog } from "../../ui/Dialog";
import { NODE_STATUS } from "../../../lib/workflow/status";
import type {
  AgentEvent,
  WorkflowNodeRun,
  WorkflowNodeRunDetail,
} from "@shared/types";
import { Spinner } from "../../ui/Spinner";
import { SegmentedTabs } from "../../ui/SegmentedTabs";
import { useT } from "../../../i18n";
import { AttemptMessages } from "./AttemptMessages";

// ============================================================================
// 节点详情
// ============================================================================

type NodeDetailTab =
  | "conversation"
  | "result"
  | "artifacts"
  | "notices"
  | "execution";

export function NodeDetailPanel({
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
