import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  DigitalEmployee,
  MemoryItem,
  MemoryKind,
  Project,
} from "@shared/types";
import type { TFunction } from "../../../i18n";
import { ipc } from "../../../lib/ipc";
import { toMessage } from "../../../lib/utils";
import { useIpcSubscription } from "../../../hooks/useIpcSubscription";
import { useDebouncedValue } from "../../../hooks/useDebouncedValue";
import { toast } from "../../../stores/toast";
import {
  LOCATE_HIGHLIGHT_MS,
  RECENT_LIMIT,
  SEARCH_DEBOUNCE_MS,
  matchesQuery,
  sortMemories,
  statOf,
  type MemoryViewKey,
  type RecentEntry,
} from "./shared";

export function useMemoryData(t: TFunction, view: MemoryViewKey) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [employees, setEmployees] = useState<DigitalEmployee[]>([]);
  const [globalItems, setGlobalItems] = useState<MemoryItem[]>([]);
  const [projectItems, setProjectItems] = useState<MemoryItem[]>([]);
  const [employeeItems, setEmployeeItems] = useState<MemoryItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [globalQuery, setGlobalQuery] = useState("");
  const [globalKind, setGlobalKind] = useState<MemoryKind | "all">("all");
  const [projectQuery, setProjectQuery] = useState("");
  const [projectScope, setProjectScope] = useState<string>("all");
  const [projectKind, setProjectKind] = useState<MemoryKind | "all">("all");
  const [employeeQuery, setEmployeeQuery] = useState("");
  const [employeeScope, setEmployeeScope] = useState<string>("all");
  const [employeeKind, setEmployeeKind] = useState<MemoryKind | "all">("all");

  /** 待定位的记忆 id（从总览「最近更新」跳转而来） */
  const [focusItemId, setFocusItemId] = useState<string | null>(null);
  /** 正在短暂高亮的记忆 id */
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  // 搜索防抖：清空时立即生效，输入时等停顿后再过滤
  const debouncedGlobalQuery = useDebouncedValue(globalQuery, SEARCH_DEBOUNCE_MS);
  const debouncedProjectQuery = useDebouncedValue(projectQuery, SEARCH_DEBOUNCE_MS);
  const debouncedEmployeeQuery = useDebouncedValue(employeeQuery, SEARCH_DEBOUNCE_MS);
  const appliedGlobalQuery = globalQuery.trim() === "" ? "" : debouncedGlobalQuery;
  const appliedProjectQuery = projectQuery.trim() === "" ? "" : debouncedProjectQuery;
  const appliedEmployeeQuery = employeeQuery.trim() === "" ? "" : debouncedEmployeeQuery;

  const projectById = useMemo(
    () => new Map(projects.map((project) => [project.id, project])),
    [projects],
  );
  const employeeById = useMemo(
    () => new Map(employees.map((employee) => [employee.id, employee])),
    [employees],
  );

  /** 请求序号：并发刷新时只接受最新一次请求的响应 */
  const loadSeqRef = useRef(0);

  const loadAll = useCallback(async (initial: boolean): Promise<void> => {
    const seq = loadSeqRef.current + 1;
    loadSeqRef.current = seq;
    try {
      const [nextProjects, nextEmployees, nextGlobal, nextProjectsMem, nextEmployeeMem] =
        await Promise.all([
          ipc.listProjects(),
          ipc.listEmployees(),
          ipc.listAllMemories({ scopeKind: "global" }),
          ipc.listAllMemories({ scopeKind: "project" }),
          ipc.listAllMemories({ scopeKind: "employee" }),
        ]);
      // 旧响应晚到：丢弃，避免覆盖更新的数据
      if (seq !== loadSeqRef.current) return;
      setProjects(nextProjects);
      setEmployees(nextEmployees);
      setGlobalItems(nextGlobal);
      setProjectItems(nextProjectsMem);
      setEmployeeItems(nextEmployeeMem);
      setError(null);
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      const message = toMessage(err);
      if (initial) setError(message);
      else toast.error(message);
    } finally {
      if (initial && seq === loadSeqRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll(true);
  }, [loadAll]);

  // 主进程推送：自动归档等外部变更后刷新；本页自己的手动操作已就地更新，跳过避免双刷
  useIpcSubscription("memory:changed", (payload) => {
    if (payload.origin === "manual") return;
    void loadAll(false);
  });

  // 从总览「最近更新」跳到目标视图后，滚动定位到对应卡片并短暂高亮
  useEffect(() => {
    if (!focusItemId || view === "overview") return;
    const frame = window.requestAnimationFrame(() => {
      const selector = `[data-memory-id="${focusItemId}"]`;
      const el = document.querySelector<HTMLElement>(selector);
      if (el) {
        const reduceMotion = window.matchMedia(
          "(prefers-reduced-motion: reduce)",
        ).matches;
        el.scrollIntoView({
          block: "center",
          behavior: reduceMotion ? "auto" : "smooth",
        });
        setHighlightedId(focusItemId);
      }
      setFocusItemId(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusItemId, view]);

  useEffect(() => {
    if (!highlightedId) return;
    const timer = window.setTimeout(
      () => setHighlightedId(null),
      LOCATE_HIGHLIGHT_MS,
    );
    return () => window.clearTimeout(timer);
  }, [highlightedId]);

  // 当前筛选的工作区 / 员工被删除时回到「全部」
  useEffect(() => {
    if (projectScope !== "all" && !projectById.has(projectScope)) {
      setProjectScope("all");
    }
  }, [projectById, projectScope]);

  useEffect(() => {
    if (employeeScope !== "all" && !employeeById.has(employeeScope)) {
      setEmployeeScope("all");
    }
  }, [employeeById, employeeScope]);

  const refresh = useCallback(async (): Promise<void> => {
    setRefreshing(true);
    try {
      await loadAll(false);
    } finally {
      setRefreshing(false);
    }
  }, [loadAll]);

  // ---- 统计 ----
  const globalStat = useMemo(() => statOf(globalItems), [globalItems]);
  const projectStat = useMemo(() => statOf(projectItems), [projectItems]);
  const employeeStat = useMemo(() => statOf(employeeItems), [employeeItems]);
  const totalCount =
    globalStat.total + projectStat.total + employeeStat.total;
  const projectsWithMemory = useMemo(
    () => new Set(projectItems.map((item) => item.scopeId)).size,
    [projectItems],
  );
  const employeesWithMemory = useMemo(
    () => new Set(employeeItems.map((item) => item.scopeId)).size,
    [employeeItems],
  );

  // ---- 总览：最近更新的记忆（最多 20 条） ----
  const recentEntries = useMemo(() => {
    const entries: RecentEntry[] = [];
    for (const item of globalItems) {
      entries.push({
        item,
        scopeKind: "global",
        viewKey: "global",
        label: t("memory.scope.section.global"),
      });
    }
    for (const item of projectItems) {
      const name = projectById.get(item.scopeId)?.name ?? "";
      entries.push({
        item,
        scopeKind: "project",
        viewKey: "projects",
        label: t("memory.overview.recentProject", { name }),
      });
    }
    for (const item of employeeItems) {
      const name = employeeById.get(item.scopeId)?.name ?? "";
      entries.push({
        item,
        scopeKind: "employee",
        viewKey: "employees",
        label: t("memory.overview.recentEmployee", { name }),
      });
    }
    entries.sort((a, b) => b.item.updatedAt - a.item.updatedAt);
    return entries.slice(0, RECENT_LIMIT);
  }, [employeeById, employeeItems, globalItems, projectById, projectItems, t]);

  // ---- 各视图过滤结果 ----
  const filteredGlobal = useMemo(
    () =>
      sortMemories(
        globalItems.filter(
          (item) =>
            (globalKind === "all" || item.kind === globalKind) &&
            matchesQuery(item, appliedGlobalQuery),
        ),
      ),
    [globalItems, globalKind, appliedGlobalQuery],
  );
  const filteredProjects = useMemo(
    () =>
      sortMemories(
        projectItems.filter(
          (item) =>
            (projectScope === "all" || item.scopeId === projectScope) &&
            (projectKind === "all" || item.kind === projectKind) &&
            matchesQuery(item, appliedProjectQuery),
        ),
      ),
    [projectItems, projectKind, appliedProjectQuery, projectScope],
  );
  const filteredEmployees = useMemo(
    () =>
      sortMemories(
        employeeItems.filter(
          (item) =>
            (employeeScope === "all" || item.scopeId === employeeScope) &&
            (employeeKind === "all" || item.kind === employeeKind) &&
            matchesQuery(item, appliedEmployeeQuery),
        ),
      ),
    [employeeItems, employeeKind, appliedEmployeeQuery, employeeScope],
  );

  // ---- 本地列表维护（useCallback 保持引用稳定，配合 MemoryCard memo） ----
  const replaceMemory = useCallback((updated: MemoryItem) => {
    const patch = (list: MemoryItem[]) =>
      list.map((item) => (item.id === updated.id ? updated : item));
    setGlobalItems(patch);
    setProjectItems(patch);
    setEmployeeItems(patch);
  }, []);
  const removeMemoryLocal = useCallback((id: string) => {
    const drop = (list: MemoryItem[]) =>
      list.filter((item) => item.id !== id);
    setGlobalItems(drop);
    setProjectItems(drop);
    setEmployeeItems(drop);
  }, []);

  return {
    projects,
    employees,
    globalItems,
    setGlobalItems,
    projectItems,
    setProjectItems,
    employeeItems,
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
  };
}
