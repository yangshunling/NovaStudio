/**
 * Issues 看板 — 四列看板式 Issue 管理
 *
 * 列 1「待指派」：录入自然语言 Issue，绑定工作区后创建，不执行；指派数字员工后才开始执行
 * 列 2「执行中」：已指派的 Issue 由主进程执行器立即执行（无定时轮询），可停止、不可删除
 * 列 3「需处理」：失败 / 被停止的 Issue，独立成列等待手动重试
 * 列 4「已完成」：成功执行完毕，可删除 / 重试 / 查看详情
 *
 * UI 参考 Linear / GitHub Projects 的看板设计：
 * - 四列横向并排，窄窗口横向滚动
 * - 卡片式 Issue，状态以顶部状态点与操作徽标表达
 * - 列头带计数徽章
 *
 * 子组件拆分：
 * - BoardColumn（看板列）
 * - IssueCard（Issue 卡片）
 * - IssueCreateModal（Issue 创建弹框）
 * - IssueAssignModal（Issue 指派浮层）
 * - IssueDetailDrawer（Issue 详情抽屉）
 */

import { useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  Check,
  CircleDashed,
  Clock,
  ListChecks,
  ListTodo,
  Plus,
  RefreshCw,
} from "lucide-react";
import { useIssueStore } from "../../stores/issues";
import { useChatStore } from "../../stores/chat";
import { confirmDialog } from "../../stores/confirm";
import { useEmployeesCatalog } from "../../hooks/useEmployeesCatalog";
import { usePendingActions } from "../../hooks/usePendingActions";
import { Page, PageHeader } from "../ui/Page";
import { Button } from "../ui/Button";
import { TextButton } from "../ui/TextButton";
import { ErrorState, LoadingState } from "../ui/EmptyState";
import { BoardColumn } from "./BoardColumn";
import { IssueCreateModal } from "./IssueCreateModal";
import { IssueAssignModal } from "./IssueAssignModal";
import { IssueDetailDrawer } from "./IssueDetailDrawer";
import type { Issue } from "@shared/types";
import { Spinner } from "../ui/Spinner";
import { useT } from "../../i18n";
import { issueColumnOf } from "@shared/issue-policy";

// ============================================================================
// Issues 看板主组件
// ============================================================================

/** 完成 / 待处理列可能无限增长，先各显示 30 条，按需加载更多 */
const COLUMN_PAGE_SIZE = 30;

/** 删除退场兜底时长：过渡事件未触发（如窗口隐藏）时仍按时执行删除 */
const DELETE_EXIT_FALLBACK_MS = 400;

interface BoardColumnConfig {
  key: string;
  title: string;
  count: number;
  issues: Issue[];
  icon: ReactNode;
  tone: "pending" | "running" | "attention" | "done";
  emptyHint: string;
  footer?: ReactNode;
}

export function IssuesView() {
  const t = useT();
  const issues = useIssueStore((s) => s.issues);
  const loading = useIssueStore((s) => s.loading);
  const error = useIssueStore((s) => s.error);
  const loadIssues = useIssueStore((s) => s.loadIssues);
  const deleteIssue = useIssueStore((s) => s.deleteIssue);
  const retryIssue = useIssueStore((s) => s.retryIssue);
  const stopIssue = useIssueStore((s) => s.stopIssue);
  const projects = useChatStore((s) => s.projects);

  // Issue 卡片 / 详情要显示数字员工头像与名称；员工数据由该页首次进入时拉取
  useEmployeesCatalog();

  const [showCreate, setShowCreate] = useState(false);
  const [detailIssue, setDetailIssue] = useState<Issue | null>(null);
  /** 正在编辑的待指派 Issue（打开编辑弹框） */
  const [editIssue, setEditIssue] = useState<Issue | null>(null);
  /** 正在指派数字员工的 Issue（记录卡片标签锚点，浮层贴着它弹出） */
  const [assignTarget, setAssignTarget] = useState<{
    issue: Issue;
    anchor: HTMLElement;
  } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  /** Issue卡片操作忙态：每条Issue独立，防止重复点击 */
  const {
    pending: pendingByIssue,
    pendingRef,
    begin: beginIssueAction,
    end: endIssueAction,
  } = usePendingActions<"retry" | "stop" | "delete">();

  const runIssueAction = async (
    id: string,
    kind: "retry" | "stop" | "delete",
    action: () => Promise<unknown>,
  ) => {
    if (!beginIssueAction(id, kind)) return;
    try {
      await action();
    } finally {
      endIssueAction(id);
    }
  };

  const handleRetry = (id: string) => {
    void runIssueAction(id, "retry", () => retryIssue(id));
  };

  const handleStop = async (id: string) => {
    if (pendingRef.current[id]) return;
    const confirmed = await confirmDialog({
      title: t("issues.stopConfirm.title"),
      message: t("issues.stopConfirm.message"),
      confirmLabel: t("issues.stopConfirm.confirm"),
      tone: "danger",
    });
    if (!confirmed) return;
    void runIssueAction(id, "stop", () => stopIssue(id));
  };

  /** 正在播放退场动画的 Issue：卡片先淡出收拢，动画结束后才真正删除 */
  const [leavingIds, setLeavingIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const leaveTimersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const finalizeDelete = (id: string) => {
    const timer = leaveTimersRef.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      leaveTimersRef.current.delete(id);
    }
    if (pendingRef.current[id]) return;
    void runIssueAction(id, "delete", () => deleteIssue(id)).finally(() => {
      // 删除失败时清掉退场态，卡片原地恢复展开
      setLeavingIds((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    });
  };

  const handleDelete = (id: string) => {
    if (pendingRef.current[id] || leavingIds.has(id)) return;
    setLeavingIds((prev) => new Set(prev).add(id));
    leaveTimersRef.current.set(
      id,
      setTimeout(() => finalizeDelete(id), DELETE_EXIT_FALLBACK_MS),
    );
  };

  const handleAssign = (id: string, anchor: HTMLElement) => {
    const target = issues.find((issue) => issue.id === id);
    if (target) setAssignTarget({ issue: target, anchor });
  };

  const handleEdit = (issue: Issue) => {
    setEditIssue(issue);
  };

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await loadIssues();
    } catch {
      // 错误已写入 store，由页面错误态 / 保留快照呈现
    } finally {
      setRefreshing(false);
    }
  };

  const pending = issues.filter(
    (issue) => issueColumnOf(issue) === "pending",
  );
  const running = issues.filter(
    (issue) => issueColumnOf(issue) === "running",
  );
  // 待处理列：执行完成待验证（review）与失败 / 被停止（failed）
  const attention = issues.filter(
    (issue) => issueColumnOf(issue) === "attention",
  );
  const done = issues.filter(
    (issue) => issueColumnOf(issue) === "completed",
  );

  /** 完成 / 待处理列可能无限增长，先各显示 30 条，按需加载更多 */
  const [doneLimit, setDoneLimit] = useState(COLUMN_PAGE_SIZE);
  const [attentionLimit, setAttentionLimit] = useState(COLUMN_PAGE_SIZE);
  const visibleDone = done.slice(0, doneLimit);
  const visibleAttention = attention.slice(0, attentionLimit);
  const moreButtonClass =
    "w-full rounded-lg border border-dashed border-border py-2 ui-type-note text-text-muted transition-colors hover:border-border-strong hover:text-text-secondary";
  // 列头转圈只反映"真的有进程在跑"
  const hasRunning = running.length > 0;

  const loadMoreFooter = (
    total: number,
    limit: number,
    onMore: () => void,
  ): ReactNode =>
    total > limit ? (
      <TextButton
        tone="plain"
        size="sm"
        className={`${moreButtonClass} justify-center`}
        onClick={onMore}
      >
        {t("issues.loadMore", { count: total - limit })}
      </TextButton>
    ) : undefined;

  const columns: BoardColumnConfig[] = [
    {
      key: "pending",
      title: t("issues.column.pending"),
      count: pending.length,
      issues: pending,
      icon: <Clock className="h-3.5 w-3.5" />,
      tone: "pending",
      emptyHint: t("issues.empty.pending"),
    },
    {
      key: "running",
      title: t("issues.column.running"),
      count: running.length,
      issues: running,
      // 没有 Issue 在跑时不用静止的转圈图标：那看起来像卡住的加载态
      icon: hasRunning ? (
        <Spinner className="h-4 w-4" />
      ) : (
        <CircleDashed className="h-3.5 w-3.5" />
      ),
      tone: "running",
      emptyHint: t("issues.empty.running"),
    },
    {
      key: "attention",
      title: t("issues.column.failed"),
      count: attention.length,
      issues: visibleAttention,
      icon: <ListTodo className="h-3.5 w-3.5" />,
      tone: "attention",
      emptyHint: t("issues.empty.failed"),
      footer: loadMoreFooter(attention.length, attentionLimit, () =>
        setAttentionLimit((value) => value + COLUMN_PAGE_SIZE),
      ),
    },
    {
      key: "done",
      title: t("issues.column.done"),
      count: done.length,
      issues: visibleDone,
      icon: <Check className="h-3.5 w-3.5" />,
      tone: "done",
      emptyHint: t("issues.empty.done"),
      footer: loadMoreFooter(done.length, doneLimit, () =>
        setDoneLimit((value) => value + COLUMN_PAGE_SIZE),
      ),
    },
  ];

  /*
   * detailIssue 是打开抽屉时的对象快照；Issue状态更新只替换 issues 里的对象。
   * 直接从最新列表里取同 id 的Issue，否则抽屉会永远停在打开时的 running 状态。
   */
  const liveDetailIssue = detailIssue
    ? (issues.find((issue) => issue.id === detailIssue.id) ?? detailIssue)
    : null;

  return (
    <>
      <Page>
        <PageHeader
          title={t("issues.title")}
          hue="blue"
          count={issues.length}
          countSuffix={t("issues.countSuffix")}
          icon={<ListChecks className="h-4 w-4" />}
          actions={
            <>
              <Button
                variant="ghost"
                size="sm"
                icon={<RefreshCw className="h-4 w-4" />}
                loading={refreshing}
                disabled={refreshing}
                onClick={() => void handleRefresh()}
                               title={t("issues.refreshTitle")}
              >
                {t("issues.refresh")}
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => setShowCreate(true)}
              >
 {t("issues.newIssue")}
              </Button>
            </>
          }
        />

        {/* 四列看板：列是独立圆角卡片，窄窗口横向滚动 */}
        <div className="relative z-10 flex min-h-0 flex-1 gap-3 overflow-x-auto p-3">
          {loading && issues.length === 0 ? (
                       <LoadingState
              text={t("issues.loading")}
              className="flex-1"
            />
          ) : error && issues.length === 0 ? (
            <ErrorState
              title={t("issues.loadFailed")}
              message={error}
              onRetry={() => {
                void loadIssues().catch(() => {
                  // 错误已写入 store，由上面的错误态展示
                });
              }}
              className="flex-1"
            />
          ) : (
            columns.map(({ key, ...column }) => (
              <BoardColumn
                key={key}
                {...column}
                projects={projects}
                onDelete={handleDelete}
                onRetry={handleRetry}
                onStop={handleStop}
                onAssign={handleAssign}
                onEdit={handleEdit}
                onViewDetail={setDetailIssue}
                pendingByIssue={pendingByIssue}
                leavingIds={leavingIds}
                onLeaveEnd={finalizeDelete}
              />
            ))
          )}
        </div>
      </Page>


      {/* 创建弹框 */}
      {showCreate && <IssueCreateModal onClose={() => setShowCreate(false)} />}

      {/* 编辑弹框（仅待指派 Issue） */}
      {editIssue && (
        <IssueCreateModal
          issue={editIssue}
          onClose={() => setEditIssue(null)}
        />
      )}

      {/* 指派弹框 */}
      {assignTarget && (
        <IssueAssignModal
          issue={assignTarget.issue}
          anchor={assignTarget.anchor}
          onClose={() => setAssignTarget(null)}
        />
      )}

      {/* 详情抽屉 */}
      {liveDetailIssue && (
        <IssueDetailDrawer
          issue={liveDetailIssue}
          onClose={() => setDetailIssue(null)}
        />
      )}
    </>
  );
}
