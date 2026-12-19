/**
 * 记忆管理 — 全局记忆 + 项目记忆 + 员工记忆
 *
 * 版面：
 * - 左侧固定导航：总览 / 全局记忆 / 项目记忆 / 员工记忆（不随工作区、员工数量增长）
 * - 总览：三类作用域卡片 + 最近更新的记忆（最多 20 条）
 * - 各记忆视图统一结构：顶部总览卡片 → 搜索框 + 下拉筛选 → 单行记忆卡片列表
 * - 项目 / 员工记忆在「全部」下拉下跨工作区 / 跨员工聚合展示，卡片带作用域标签
 */

import { useCallback, useState } from "react";
import { Brain, Info, Plus } from "lucide-react";
import type { MemoryItem, MemoryScopeKind } from "@shared/types";
import { useT } from "../../../i18n";
import { useAppSettingsStore } from "../../../hooks/useAppSettings";
import { ipc } from "../../../lib/ipc";
import { toMessage } from "../../../lib/utils";
import { toast } from "../../../stores/toast";
import { useMemoryStatusStore } from "../../../stores/memoryStatus";
import { confirmDialog } from "../../../stores/confirm";
import { Page, PageBody, PageHeader } from "../../ui/Page";
import { Button } from "../../ui/Button";
import { RefreshButton } from "../../ui/RefreshButton";
import { Spinner } from "../../ui/Spinner";
import { ErrorState, LoadingState } from "../../ui/EmptyState";
import { MemoryCard } from "./MemoryCard";
import { OverviewPanel } from "./Overview";
import { ScopeView } from "./ScopeView";
import { EditorDialog } from "./EditorDialog";
import { MemoryRail } from "./Rail";
import { useMemoryData } from "./useMemoryData";
import { useMemoryEditor } from "./useMemoryEditor";
import { MEMORY_CONTENT_WIDTH_CLASS, type MemoryViewKey } from "./shared";

// ============================================================================
// 主视图
// ============================================================================

export function MemoryView() {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const memoryBuilding = useMemoryStatusStore((s) => s.building);
  const activeArchives = useMemoryStatusStore((s) => s.activeSessions);

  const [view, setView] = useState<MemoryViewKey>("overview");

  const {
    projects,
    employees,
    setGlobalItems,
    setProjectItems,
    setEmployeeItems,
    loading,
    refreshing,
    error,
    globalQuery,
    setGlobalQuery,
    globalKind,
    setGlobalKind,
    projectQuery,
    setProjectQuery,
    projectScope,
    setProjectScope,
    projectKind,
    setProjectKind,
    employeeQuery,
    setEmployeeQuery,
    employeeScope,
    setEmployeeScope,
    employeeKind,
    setEmployeeKind,
    setFocusItemId,
    highlightedId,
    projectById,
    employeeById,
    loadAll,
    refresh,
    globalStat,
    projectStat,
    employeeStat,
    totalCount,
    projectsWithMemory,
    employeesWithMemory,
    recentEntries,
    filteredGlobal,
    filteredProjects,
    filteredEmployees,
    replaceMemory,
    removeMemoryLocal,
  } = useMemoryData(t, view);

  const {
    editing,
    draft,
    setDraft,
    targetKind,
    targetScopeId,
    setTargetScopeId,
    saving,
    targetMissing,
    openCreate,
    openEdit,
    closeDialog,
    changeTargetKind,
    save,
  } = useMemoryEditor({
    t,
    view,
    projectScope,
    employeeScope,
    projects,
    employees,
    projectById,
    employeeById,
    replaceMemory,
    setGlobalItems,
    setProjectItems,
    setEmployeeItems,
  });

  const [refreshingSnapshots, setRefreshingSnapshots] = useState(false);

  const refreshSnapshots = useCallback(async () => {
    if (refreshingSnapshots) return;
    setRefreshingSnapshots(true);
    try {
      const count = await ipc.refreshMemorySnapshots();
      toast.success(t("memory.toast.snapshotsRefreshed", { count }));
    } catch (err) {
      toast.error(toMessage(err));
    } finally {
      setRefreshingSnapshots(false);
    }
  }, [refreshingSnapshots, t]);

  const resetFilters = () => {
    if (view === "global") {
      setGlobalQuery("");
      setGlobalKind("all");
    } else if (view === "projects") {
      setProjectQuery("");
      setProjectScope("all");
      setProjectKind("all");
    } else if (view === "employees") {
      setEmployeeQuery("");
      setEmployeeScope("all");
      setEmployeeKind("all");
    }
  };

  const togglePin = useCallback(
    async (item: MemoryItem) => {
      try {
        const updated = await ipc.setMemoryPinned(item.id, !item.pinned);
        if (updated) {
          replaceMemory(updated);
          toast.success(
            t(updated.pinned ? "memory.toast.pinned" : "memory.toast.unpinned"),
          );
        }
      } catch (err) {
        toast.error(toMessage(err));
      }
    },
    [replaceMemory, t],
  );

  const remove = useCallback(
    async (item: MemoryItem) => {
      const ok = await confirmDialog({
        title: t("memory.confirm.deleteTitle"),
        message: t("memory.confirm.deleteMessage", { content: item.content }),
        tone: "danger",
        confirmLabel: t("common.delete"),
      });
      if (!ok) return;
      try {
        const deleted = await ipc.deleteMemory(item.id);
        if (!deleted) throw new Error(t("memory.error.deleteFailed"));
        removeMemoryLocal(item.id);
        toast.success(t("memory.toast.deleted"));
      } catch (err) {
        toast.error(toMessage(err));
      }
    },
    [removeMemoryLocal, t],
  );

  const handlePin = useCallback(
    (item: MemoryItem) => {
      void togglePin(item);
    },
    [togglePin],
  );
  const handleDelete = useCallback(
    (item: MemoryItem) => {
      void remove(item);
    },
    [remove],
  );

  // ---- 通用渲染片段 ----
  const renderMemoryCard = (
    item: MemoryItem,
    scopeKind: MemoryScopeKind,
  ) => {
    let scopeName: string | undefined;
    let scopeHint: string | undefined;
    if (scopeKind === "project") {
      const project = projectById.get(item.scopeId);
      scopeName = project?.name ?? "";
      scopeHint = project?.cwd ?? "";
    } else if (scopeKind === "employee") {
      const employee = employeeById.get(item.scopeId);
      scopeName = employee?.name ?? "";
      scopeHint = employee?.role ?? employee?.description ?? "";
    }
    return (
      <MemoryCard
        key={item.id}
        item={item}
        scopeKind={scopeKind}
        scopeName={scopeName}
        scopeHint={scopeHint}
        t={t}
        locale={locale}
        highlighted={highlightedId === item.id}
        onPin={handlePin}
        onEdit={openEdit}
        onDelete={handleDelete}
      />
    );
  };

  /** 总览点击某条最近记忆：切到对应作用域视图、清掉该视图筛选并定位到该卡片 */
  const openRecentEntry = (entry: {
    item: MemoryItem;
    viewKey: MemoryViewKey;
  }) => {
    if (entry.viewKey === "global") {
      setGlobalQuery("");
      setGlobalKind("all");
    } else if (entry.viewKey === "projects") {
      setProjectQuery("");
      setProjectScope("all");
      setProjectKind("all");
    } else {
      setEmployeeQuery("");
      setEmployeeScope("all");
      setEmployeeKind("all");
    }
    setView(entry.viewKey);
    setFocusItemId(entry.item.id);
  };

  /** 快照生效说明 + 刷新入口：让记忆改动能立即作用于已开始的会话 */
  const renderSnapshotHint = () => (
    <div className={`${MEMORY_CONTENT_WIDTH_CLASS} mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg border border-border bg-surface-2/60 px-3 py-2`}>
      <span className="flex min-w-0 items-start gap-2 ui-type-note text-text-muted">
        <Info
          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-text-faint"
          aria-hidden
        />
        <span>{t("memory.snapshot.hint")}</span>
      </span>
      <Button
        variant="ghost"
        size="sm"
        loading={refreshingSnapshots}
        onClick={() => void refreshSnapshots()}
      >
        {t("memory.snapshot.refresh")}
      </Button>
    </div>
  );

  return (
    <Page>
      <PageHeader
        title={t("memory.pageTitle")}
        hue="blue"
        icon={<Brain className="h-4 w-4" />}
        count={totalCount}
        countSuffix={t("memory.countSuffix")}
        subtitle={t("memory.pageSubtitle")}
        actions={
          <>
            {memoryBuilding && (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 rounded-md border border-accent/30 bg-accent-soft px-2 py-1 ui-type-note text-accent"
              >
                <Spinner className="h-3 w-3" />
                {activeArchives > 1
                  ? t("memory.building.count", { count: activeArchives })
                  : t("memory.building")}
              </span>
            )}
            <RefreshButton
              loading={refreshing}
              onClick={() => void refresh()}
              size="sm"
              tone="muted"
              iconClassName="h-3.5 w-3.5"
            />
            <Button
              variant="primary"
              icon={<Plus className="h-4 w-4" />}
              onClick={openCreate}
            >
              {t("memory.action.new")}
            </Button>
          </>
        }
      />

      <PageBody scroll={false} noPadding>
        <div className="flex h-full min-h-0">
          <MemoryRail
            t={t}
            view={view}
            onSelectView={setView}
            totalCount={totalCount}
            globalStat={globalStat}
            projectStat={projectStat}
            employeeStat={employeeStat}
            projects={projects}
            employees={employees}
            projectsWithMemory={projectsWithMemory}
            employeesWithMemory={employeesWithMemory}
          />

          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-section">
            {loading ? (
              <LoadingState className="h-full" />
            ) : error ? (
              <ErrorState message={error} onRetry={() => void loadAll(true)} />
            ) : (
              <>
                {renderSnapshotHint()}
                {view === "overview" ? (
                  <OverviewPanel
                    t={t}
                    locale={locale}
                    globalStat={globalStat}
                    projectStat={projectStat}
                    employeeStat={employeeStat}
                    projects={projects}
                    employees={employees}
                    projectsWithMemory={projectsWithMemory}
                    employeesWithMemory={employeesWithMemory}
                    recentEntries={recentEntries}
                    onSelectView={setView}
                    onOpenRecent={openRecentEntry}
                    onCreate={openCreate}
                  />
                ) : (
                  <ScopeView
                    t={t}
                    view={view}
                    globalStat={globalStat}
                    projectStat={projectStat}
                    employeeStat={employeeStat}
                    filteredGlobal={filteredGlobal}
                    filteredProjects={filteredProjects}
                    filteredEmployees={filteredEmployees}
                    projects={projects}
                    employees={employees}
                    globalQuery={globalQuery}
                    setGlobalQuery={setGlobalQuery}
                    globalKind={globalKind}
                    setGlobalKind={setGlobalKind}
                    projectQuery={projectQuery}
                    setProjectQuery={setProjectQuery}
                    projectScope={projectScope}
                    setProjectScope={setProjectScope}
                    projectKind={projectKind}
                    setProjectKind={setProjectKind}
                    employeeQuery={employeeQuery}
                    setEmployeeQuery={setEmployeeQuery}
                    employeeScope={employeeScope}
                    setEmployeeScope={setEmployeeScope}
                    employeeKind={employeeKind}
                    setEmployeeKind={setEmployeeKind}
                    resetFilters={resetFilters}
                    openCreate={openCreate}
                    renderMemoryCard={renderMemoryCard}
                  />
                )}
              </>
            )}
          </div>
        </div>
      </PageBody>

      <EditorDialog
        t={t}
        editing={editing}
        draft={draft}
        setDraft={setDraft}
        targetKind={targetKind}
        targetScopeId={targetScopeId}
        setTargetScopeId={setTargetScopeId}
        saving={saving}
        projectById={projectById}
        employeeById={employeeById}
        projects={projects}
        employees={employees}
        targetMissing={targetMissing}
        onChangeTargetKind={changeTargetKind}
        onClose={closeDialog}
        onSave={() => void save()}
      />
    </Page>
  );
}
