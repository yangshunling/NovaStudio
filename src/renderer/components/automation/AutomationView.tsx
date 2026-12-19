/**
 * 自动化看板 — 三列看板式任务管理
 *
 * 列 1「待执行」：录入自然语言任务，绑定项目 + Agent，可删除；等待被轮询器拾取
 * 列 2「执行中」：主进程轮询器自动拾取 pending 任务并发执行，可停止、不可删除
 * 列 3「需处理」：失败 / 被停止的任务，独立成列等待手动重试
 * 列 4「已完成」：成功执行完毕，可删除 / 重试 / 查看详情
 *
 * UI 参考 Linear / GitHub Projects 的看板设计：
 * - 竖直列布局，三列横向并排
 * - 卡片式任务，hover 显示操作按钮
 * - 状态色编码（pending=muted, running=accent pulse, completed=success, failed=error）
 * - 列头带计数徽章
 *
 * 子组件拆分：
 * - BoardColumn（看板列）
 * - TaskCard（任务卡片）
 * - TaskCreateModal（任务创建弹框）
 * - TaskDetailDrawer（任务详情抽屉）
 */

import { useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CircleDashed,
  Clock,
  ListChecks,
  Plus,
  RefreshCw,
} from "lucide-react";
import { useAutomationStore } from "../../stores/automation";
import { useChatStore } from "../../stores/chat";
import { confirmDialog } from "../../stores/confirm";
import { useEmployeesCatalog } from "../../hooks/useEmployeesCatalog";
import { Page, PageHeader } from "../ui/Page";
import { Button } from "../ui/Button";
import { TextButton } from "../ui/TextButton";
import { ErrorState, LoadingState } from "../ui/EmptyState";
import { BoardColumn } from "./BoardColumn";
import { TaskCreateModal } from "./TaskCreateModal";
import { TaskDetailDrawer } from "./TaskDetailDrawer";
import type { AutomationTask } from "@shared/types";
import { Spinner } from "../ui/Spinner";
import { useT } from "../../i18n";

// ============================================================================
// 自动化看板主组件
// ============================================================================

export function AutomationView() {
  const t = useT();
  const tasks = useAutomationStore((s) => s.tasks);
  const loading = useAutomationStore((s) => s.loading);
  const error = useAutomationStore((s) => s.error);
  const loadTasks = useAutomationStore((s) => s.loadTasks);
  const deleteTask = useAutomationStore((s) => s.deleteTask);
  const retryTask = useAutomationStore((s) => s.retryTask);
  const stopTask = useAutomationStore((s) => s.stopTask);
  const projects = useChatStore((s) => s.projects);
  const agents = useChatStore((s) => s.agents);

  // 任务卡片 / 详情要显示执行人名称；员工数据由该页首次进入时拉取
  useEmployeesCatalog();

  const [showCreate, setShowCreate] = useState(false);
  const [detailTask, setDetailTask] = useState<AutomationTask | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  /** 任务卡片操作忙态：每条任务独立，防止重复点击 */
  const pendingRef = useRef<
    Record<string, "retry" | "stop" | "delete">
  >({});
  const [pendingByTask, setPendingByTask] = useState<
    Record<string, "retry" | "stop" | "delete">
  >({});

  const runTaskAction = async (
    id: string,
    kind: "retry" | "stop" | "delete",
    action: () => Promise<unknown>,
  ) => {
    if (pendingRef.current[id]) return;
    pendingRef.current[id] = kind;
    setPendingByTask((current) => ({ ...current, [id]: kind }));
    try {
      await action();
    } finally {
      delete pendingRef.current[id];
      setPendingByTask((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
    }
  };

  const handleRetry = (id: string) => {
    void runTaskAction(id, "retry", () => retryTask(id));
  };

  const handleStop = async (id: string) => {
    if (pendingRef.current[id]) return;
    const confirmed = await confirmDialog({
      title: t("automation.stopConfirm.title"),
      message: t("automation.stopConfirm.message"),
      confirmLabel: t("automation.stopConfirm.confirm"),
      tone: "danger",
    });
    if (!confirmed) return;
    void runTaskAction(id, "stop", () => stopTask(id));
  };

  const handleDelete = (id: string) => {
    void runTaskAction(id, "delete", () => deleteTask(id));
  };

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await loadTasks();
    } catch {
      // 错误已写入 store，由页面错误态 / 保留快照呈现
    } finally {
      setRefreshing(false);
    }
  };

  const pending = tasks.filter((t) => t.status === "pending");
  const running = tasks.filter((t) => t.status === "running");
  // 失败 / 被停止的任务单独成列：放在「执行中」里会让人误以为还在跑
  const failed = tasks.filter((t) => t.status === "failed");
  const done = tasks.filter((t) => t.status === "completed");

  /** 完成 / 失败列可能无限增长，先各显示 30 条，按需加载更多 */
  const COLUMN_PAGE_SIZE = 30;
  const [doneLimit, setDoneLimit] = useState(COLUMN_PAGE_SIZE);
  const [failedLimit, setFailedLimit] = useState(COLUMN_PAGE_SIZE);
  const visibleDone = done.slice(0, doneLimit);
  const visibleFailed = failed.slice(0, failedLimit);
  const moreButtonClass =
    "w-full rounded-lg border border-dashed border-border py-2 ui-type-note text-text-muted transition-colors hover:border-border-strong hover:text-text-secondary";
  // 列头转圈只反映"真的有进程在跑"
  const hasRunning = tasks.some((t) => t.status === "running");

  /*
   * detailTask 是打开抽屉时的对象快照；任务状态更新只替换 tasks 里的对象。
   * 直接从最新列表里取同 id 的任务，否则抽屉会永远停在打开时的 running 状态。
   */
  const liveDetailTask = detailTask
    ? (tasks.find((task) => task.id === detailTask.id) ?? detailTask)
    : null;

  return (
    <>
      <Page>
        <PageHeader
          title={t("automation.title")}
          hue="blue"
          count={tasks.length}
          countSuffix={t("automation.countSuffix")}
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
                               title={t("automation.refreshTitle")}
              >
                {t("automation.refresh")}
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => setShowCreate(true)}
              >
 {t("automation.newTask")}
              </Button>
            </>
          }
        />

        {/* 四列看板：列是独立圆角卡片，窄窗口横向滚动 */}
        <div className="relative z-10 flex min-h-0 flex-1 gap-stack overflow-x-auto p-page">
          {loading && tasks.length === 0 ? (
                       <LoadingState
              text={t("automation.loading")}
              className="flex-1"
            />
          ) : error && tasks.length === 0 ? (
            <ErrorState
              title={t("automation.loadFailed")}
              message={error}
              onRetry={() => {
                void loadTasks().catch(() => {
                  // 错误已写入 store，由上面的错误态展示
                });
              }}
              className="flex-1"
            />
          ) : (
            <>
            <BoardColumn
 title={t("automation.column.pending")}
              count={pending.length}
              icon={<Clock className="h-3.5 w-3.5" />}
              tone="pending"
              tasks={pending}
              projects={projects}
              agents={agents}
              onDelete={handleDelete}
              onRetry={handleRetry}
              onStop={handleStop}
              onViewDetail={setDetailTask}
              pendingByTask={pendingByTask}
 emptyHint={t("automation.empty.pending")}
            />
            {/* 没有任务在跑时不用静止的转圈图标：那看起来像卡住的加载态 */}
            <BoardColumn
              title={t("automation.column.running")}
              count={running.length}
              icon={
                hasRunning ? (
                  <Spinner className="h-4 w-4" />
                ) : (
                  <CircleDashed className="h-3.5 w-3.5" />
                )
              }
              tone="running"
              tasks={running}
              projects={projects}
              agents={agents}
              onDelete={handleDelete}
              onRetry={handleRetry}
              onStop={handleStop}
              onViewDetail={setDetailTask}
              pendingByTask={pendingByTask}
              emptyHint={t("automation.empty.running")}
            />
            <BoardColumn
              title={t("automation.column.failed")}
              count={failed.length}
              icon={<AlertTriangle className="h-3.5 w-3.5" />}
              tone="failed"
              tasks={visibleFailed}
              projects={projects}
              agents={agents}
              onDelete={handleDelete}
              onRetry={handleRetry}
              onStop={handleStop}
              onViewDetail={setDetailTask}
              pendingByTask={pendingByTask}
              emptyHint={t("automation.empty.failed")}
              footer={
                failed.length > failedLimit ? (
                  <TextButton
                    tone="plain"
                    size="sm"
                    className={`${moreButtonClass} justify-center`}
                    onClick={() => setFailedLimit((value) => value + COLUMN_PAGE_SIZE)}
                  >
                    {t("automation.loadMore", {
                      count: failed.length - failedLimit,
                    })}
                  </TextButton>
                ) : undefined
              }
            />
            <BoardColumn
              title={t("automation.column.done")}
              count={done.length}
              icon={<Check className="h-3.5 w-3.5" />}
              tone="done"
              tasks={visibleDone}
              projects={projects}
              agents={agents}
              onDelete={handleDelete}
              onRetry={handleRetry}
              onStop={handleStop}
              onViewDetail={setDetailTask}
              pendingByTask={pendingByTask}
              emptyHint={t("automation.empty.done")}
              footer={
                done.length > doneLimit ? (
                  <TextButton
                    tone="plain"
                    size="sm"
                    className={`${moreButtonClass} justify-center`}
                    onClick={() => setDoneLimit((value) => value + COLUMN_PAGE_SIZE)}
                  >
                    {t("automation.loadMore", {
                      count: done.length - doneLimit,
                    })}
                  </TextButton>
                ) : undefined
              }
            />
            </>
          )}
        </div>
      </Page>


      {/* 创建弹框 */}
      {showCreate && <TaskCreateModal onClose={() => setShowCreate(false)} />}

      {/* 详情抽屉 */}
      {liveDetailTask && (
        <TaskDetailDrawer
          task={liveDetailTask}
          onClose={() => setDetailTask(null)}
        />
      )}
    </>
  );
}
