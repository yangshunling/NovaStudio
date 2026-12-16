/**
 * 工作流工作台
 *
 * 两级导航：
 * - 左：工作区列表（复用项目：一个根目录 + 名字）
 * - 右：当前工作区下的工作流卡片；点击卡片进入编辑器
 *
 * 工作流必须归属于一个工作区，运行时的 cwd 与产物目录都由工作区决定。
 * 「未归属」是历史数据的兜底分组：旧工作流没有 workspace_id 时展示在这里。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { MENU_WIDTH, MenuItem, MenuPanel, MenuSeparator } from "../ui/Menu";
import {
  ChevronRight, Copy, Folder, FolderKanban, GripVertical, History, PenLine, Play, Plus, SquarePen, Trash2, Workflow as WorkflowIcon, Zap } from "lucide-react";
import { ipc } from "../../lib/ipc";
import { newId, timeAgo, toMessage } from "../../lib/utils";
import { useLoad } from "../../hooks/useLoad";
import { useFilteredList } from "../../hooks/useFilteredList";
import { useContextMenu } from "../../hooks/useContextMenu";
import { moveKey, useListReorder } from "../../hooks/useListReorder";
import { useChatStore } from "../../stores/chat";
import { useEmployeesStore } from "../../stores/employees";
import { toast } from "../../stores/toast";
import { confirmDialog } from "../../stores/confirm";
import { Dialog, DialogActions } from "../ui/Dialog";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { Field, TextArea, TextInput } from "../ui/Field";
import {
  EmptyBlock,
  EmptyState,
  ErrorState,
  FilterEmpty,
  LoadingState,
} from "../ui/EmptyState";
import { Page, PageHeader } from "../ui/Page";
import { SearchInput } from "../ui/SearchInput";
import { ListItem, ListPane } from "../ui/ListPane";
import { SortMenuItems } from "../ui/SortMenuItems";
import {
  CARD_DESCRIPTION,
  CARD_FOOTER,
  CARD_SHELL,
  CARD_TITLE,
  cardIconTile,
} from "../ui/cardStyles";
import { NoWorkspaceState } from "../ui/NoWorkspaceState";
import { WorkflowEditor } from "./WorkflowEditor";
import { WorkflowRunView } from "./WorkflowRunView";
import { WorkflowRunHistoryView } from "./WorkflowRunHistoryView";
import { defaultNodeConfig } from "./defaults";
import { RUN_STATUS } from "../../lib/workflow/status";
import {
  refreshWorkflowRuns,
  registerWorkflowRunLoader,
} from "../../lib/workflow-run-sync";
import { describeTriggerSchedule } from "@shared/trigger-schedule";
import { MAX_ACTIVE_RUNS_PER_WORKFLOW } from "@shared/workflow-run";
import {
  GraphValidationError,
  validateGraph,
} from "@shared/workflow-graph";
import { errorMessage } from "@shared/error";
import type {
  DigitalEmployee,
  Project,
  Workflow,
  WorkflowGraph,
  WorkflowRun,
  WorkflowTrigger,
  WorkflowTriggerBinding,
} from "@shared/types";
import { Spinner } from "../ui/Spinner";

/** 未归属分组的伪工作区 id；真实工作区 id 都是 uuid，不会冲突 */
const ORPHAN_ID = "__orphan__";

/** 新建运行弹窗的默认实例标识：先给一个可改的起点，避免列表里全是同名的“手动运行” */
function defaultRunLabel(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `手动运行 · ${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
    now.getHours(),
  )}:${pad(now.getMinutes())}`;
}

/**
 * 运行前前端预检：与主进程共用同一套图校验。
 * 员工目录尚未加载完成时跳过（避免把“还没加载到”误判成员工不存在）。
 */
function collectGraphIssues(
  workflow: Workflow,
  employees: DigitalEmployee[],
  employeesLoaded: boolean,
): string[] {
  if (!employeesLoaded) return [];
  const employeeMap = new Map(employees.map((item) => [item.id, item]));
  try {
    validateGraph(workflow.graph, employeeMap);
    return [];
  } catch (err) {
    if (err instanceof GraphValidationError) return err.issues;
    return [errorMessage(err)];
  }
}

/** 右键菜单尺寸：用于贴近视口边缘时收拢位置 */
const WORKFLOW_MENU_HEIGHT = 340;

/** 左侧工作区右键菜单尺寸：置顶 / 上移 / 下移（与「工作区」页的排序项一致） */
const WORKSPACE_MENU_HEIGHT = 120;

/** 工作流页右键菜单对象：工作流卡片或左侧工作区 */
type WorkflowPageMenu =
  | { kind: "workflow"; workflow: Workflow }
  | { kind: "workspace"; workspace: Project };

/** 新建工作流时预置开始 / 结束两个锚点，画布不至于空得没有参照 */
function seedGraph(): WorkflowGraph {
  return {
    nodes: [
      {
        id: newId(),
        type: "start",
        name: "开始",
        position: { x: 120, y: 140 },
        config: defaultNodeConfig(),
      },
      {
        id: newId(),
        type: "end",
        name: "结束",
        position: { x: 720, y: 140 },
        config: defaultNodeConfig(),
      },
    ],
    edges: [],
  };
}

export function WorkflowsView() {
  // 工作区列表复用 chat store（与工作区页、会话绑定共用同一份）
  const workspaces = useChatStore((s) => s.projects);
  const loadProjects = useChatStore((s) => s.loadProjects);
  const reorderProjects = useChatStore((s) => s.reorderProjects);
  const employees = useEmployeesStore((s) => s.employees);
  const loadEmployees = useEmployeesStore((s) => s.load);

  // 工作流 + 触发器绑定：一次拉齐，绑定关系用于卡片上的触发器数量标记
  const { data, loading, error, reload, setData } = useLoad(
    async () => {
      const [workflows, triggerBindings] = await Promise.all([
        ipc.listWorkflows(),
        ipc.listTriggerBindings(),
      ]);
      return { workflows, triggerBindings };
    },
    {
      workflows: [] as Workflow[],
      triggerBindings: [] as WorkflowTriggerBinding[],
    },
  );
  const { workflows, triggerBindings } = data;
  const setWorkflows = (
    next: Workflow[] | ((prev: Workflow[]) => Workflow[]),
  ) => setData((prev) => ({
    ...prev,
    workflows: typeof next === "function" ? next(prev.workflows) : next,
  }));
  const setTriggerBindings = (
    next: WorkflowTriggerBinding[] | ((prev: WorkflowTriggerBinding[]) => WorkflowTriggerBinding[]),
  ) => setData((prev) => ({
    ...prev,
    triggerBindings: typeof next === "function" ? next(prev.triggerBindings) : next,
  }));

  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string | null>(
    null,
  );
  const [query, setQuery] = useState("");
  /** 左侧工作区列表搜索：按名称 / 路径筛选 */
  const [workspaceQuery, setWorkspaceQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  /** 正在查看的运行：记录来源工作流，返回时回到编辑器 */
  const [running, setRunning] = useState<{
    runId: string;
    workflowId: string;
  } | null>(null);
  /**
   * 新建运行弹窗。
   *
   * 同一套工作流可以跑很多实例，启动前先让用户填标识与输入；
   * 失败时保留已填内容，不能用一个 toast 把输入冲掉。
   */
  const [runDialog, setRunDialog] = useState<{
    workflow: Workflow;
    label: string;
    input: string;
    error: string | null;
    busy: boolean;
    /** 图校验阻断问题：有值时禁用启动并在弹窗内列出 */
    issues: string[];
  } | null>(null);

  const [renameTarget, setRenameTarget] = useState<Workflow | null>(null);
  const [renameName, setRenameName] = useState("");
  const [renameDescription, setRenameDescription] = useState("");
  const [renameBusy, setRenameBusy] = useState(false);

  /** 正在配置触发器的工作流；null 表示弹框关闭 */
  const [triggerTarget, setTriggerTarget] = useState<Workflow | null>(null);
  const [allTriggers, setAllTriggers] = useState<WorkflowTrigger[]>([]);
  const [selectedTriggerIds, setSelectedTriggerIds] = useState<string[]>([]);
  const [triggerDialogLoading, setTriggerDialogLoading] = useState(false);
  const [triggerSaving, setTriggerSaving] = useState(false);

  /** 当前工作区的运行记录：卡片用它展示运行中 / 最近一次结果 */
  const [runs, setRuns] = useState<WorkflowRun[]>([]);
  const [runsRefresh, setRunsRefresh] = useState(0);
  const runsRef = useRef<WorkflowRun[]>([]);
  runsRef.current = runs;
  /** 运行状态刷新失败只提示一次，避免 2.5 秒轮询反复刷屏 */
  const runsErrorReported = useRef(false);

  const [creatingWorkflow, setCreatingWorkflow] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [busy, setBusy] = useState(false);
  /** 运行记录列表的作用域：工作流级或工作区级 */
  const [historyScope, setHistoryScope] = useState<
    { workflowId: string } | { workspaceId: string } | null
  >(null);

  /** 右键菜单：工作流卡片与左侧工作区共用，同一时间只开一个 */
  const {
    menu: contextMenu,
    closing: contextMenuClosing,
    openAt: openContextMenu,
    close: closeContextMenu,
    ref: contextMenuRef,
  } = useContextMenu<WorkflowPageMenu>(MENU_WIDTH, WORKFLOW_MENU_HEIGHT);

  const openWorkflowMenu = (workflow: Workflow, event: React.MouseEvent) => {
    openContextMenu({ kind: "workflow", workflow }, event);
  };

  /** 首次骨架：等工作区 / 员工也加载完再展示，避免列表先空后跳 */
  const [storesReady, setStoresReady] = useState(false);

  // 工作区 / 员工由各自 store 提供（已加载则不重复拉取）
  useEffect(() => {
    void Promise.all([loadProjects(), loadEmployees()])
      .catch(() => {
        // 各自失败由 store 内部处理
      })
      .finally(() => setStoresReady(true));
  }, [loadProjects, loadEmployees]);

  // 列表变化后校正选中的工作区：被删则回退到第一个
  useEffect(() => {
    setSelectedWorkspaceId((current) =>
      current && workspaces.some((item) => item.id === current)
        ? current
        : (workspaces[0]?.id ?? null),
    );
  }, [workspaces]);

  /** 历史遗留：没有归属任何现有工作流的工作流 */
  const orphanWorkflows = useMemo(
    () =>
      workflows.filter(
        (workflow) =>
          !workspaces.some((workspace) => workspace.id === workflow.workspaceId),
      ),
    [workflows, workspaces],
  );

  const workspaceOptions = useMemo<Project[]>(() => {
    if (orphanWorkflows.length === 0) return workspaces;
    return [
      ...workspaces,
      {
        id: ORPHAN_ID,
        name: "未归属",
        cwd: "",
        createdAt: 0,
        updatedAt: 0,
      },
    ];
  }, [workspaces, orphanWorkflows.length]);

  const filteredWorkspaces = useFilteredList(
    workspaceOptions,
    workspaceQuery,
    (workspace) => [workspace.name, workspace.cwd],
  );
  const searchingWorkspaces = workspaceQuery.trim().length > 0;

  const effectiveWorkspaceId =
    selectedWorkspaceId &&
    workspaceOptions.some((item) => item.id === selectedWorkspaceId)
      ? selectedWorkspaceId
      : (workspaceOptions[0]?.id ?? null);

  const selectedWorkspace =
    workspaceOptions.find((item) => item.id === effectiveWorkspaceId) ?? null;

  /** workflowId → 已绑定的触发器数量 */
  const triggerCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const binding of triggerBindings) {
      map.set(binding.workflowId, (map.get(binding.workflowId) ?? 0) + 1);
    }
    return map;
  }, [triggerBindings]);

  // 工作区切换 / 运行事件 → 拉取该工作区的运行记录；有活跃运行时轮询兜底
  useEffect(() => {
    if (!effectiveWorkspaceId || effectiveWorkspaceId === ORPHAN_ID) {
      setRuns([]);
      return;
    }
    let alive = true;
    // 切换工作区后重新允许提示一次失败，避免上一次的静默状态带到新列表
    runsErrorReported.current = false;

    const load = async () => {
      try {
        const list = await ipc.listWorkspaceRuns(effectiveWorkspaceId);
        if (!alive) return;
        setRuns(list);
        runsErrorReported.current = false;
      } catch {
        // 读取失败时保留上一次快照，但要让用户知道状态可能已过期
        if (alive && !runsErrorReported.current) {
          runsErrorReported.current = true;
          toast.error("运行状态刷新失败，正在显示上次结果", 5000);
        }
      }
    };

    // 订阅 + 兜底轮询统一由 workflow-run-sync 持有
    const off = registerWorkflowRunLoader({
      run: load,
      // 只有工作流页可见且存在活跃运行时才需要兜底
      isActive: () =>
        useChatStore.getState().viewMode === "workflow" &&
        runsRef.current.some(
          (run) =>
            run.status === "running" || run.status === "awaiting_approval",
        ),
    });
    void refreshWorkflowRuns();

    return () => {
      alive = false;
      off();
    };
  }, [effectiveWorkspaceId, runsRefresh]);

  /** workflowId → 最近一次运行；活跃运行优先于更新的已结束运行 */
  const latestRunByWorkflow = useMemo(() => {
    const map = new Map<string, WorkflowRun>();
    const isActive = (run: WorkflowRun) =>
      run.status === "running" || run.status === "awaiting_approval";
    for (const run of runs) {
      const current = map.get(run.workflowId);
      if (!current) {
        map.set(run.workflowId, run);
        continue;
      }
      if (isActive(run) && !isActive(current)) {
        map.set(run.workflowId, run);
        continue;
      }
      if (!isActive(run) && isActive(current)) continue;
      if (run.createdAt > current.createdAt) map.set(run.workflowId, run);
    }
    return map;
  }, [runs]);

  /**
   * workflowId → 活跃实例列表。
   *
   * 卡片不再假设“一个工作流只有一条运行”，同一套工作流可以同时处理多个实例；
   * 这里同时给卡片提供运行中数量与待审核数量。
   */
  const activeRunsByWorkflow = useMemo(() => {
    const map = new Map<string, WorkflowRun[]>();
    for (const run of runs) {
      if (run.status !== "running" && run.status !== "awaiting_approval") {
        continue;
      }
      const list = map.get(run.workflowId) ?? [];
      list.push(run);
      map.set(run.workflowId, list);
    }
    return map;
  }, [runs]);

  /** 弹窗里展示的“当前运行中实例数”，避免打开弹窗后状态看起来像是空的 */
  const runDialogActiveCount = runDialog
    ? (activeRunsByWorkflow.get(runDialog.workflow.id)?.length ?? 0)
    : 0;

  const selectedWorkflows = useMemo(() => {
    if (effectiveWorkspaceId === ORPHAN_ID) return orphanWorkflows;
    return workflows.filter(
      (workflow) => workflow.workspaceId === effectiveWorkspaceId,
    );
  }, [workflows, effectiveWorkspaceId, orphanWorkflows]);

  const filtered = useFilteredList(selectedWorkflows, query, (workflow) => [
    workflow.name,
    workflow.description,
  ]);

  /** 左侧工作区列表：拖动排序与工作区页共用同一份持久化顺序 */
  const { draggingKey, dropTarget, dragProps } = useListReorder({
    keys: workspaces.map((workspace) => workspace.id),
    onReorder: async (ids) => {
      try {
        await reorderProjects(ids);
      } catch (err) {
        toast.error(toMessage(err), 5000);
      }
    },
  });

  /** 右键菜单排序：置顶 / 上移一格 / 下移一格（与「工作区」页一致） */
  const moveWorkspace = async (
    workspace: Project,
    target: "top" | "up" | "down",
  ) => {
    const next = moveKey(
      workspaces.map((item) => item.id),
      workspace.id,
      target,
    );
    if (!next) return;
    try {
      await reorderProjects(next);
    } catch (err) {
      toast.error(toMessage(err), 5000);
    }
  };

  const menuWorkflow =
    contextMenu?.value.kind === "workflow" ? contextMenu.value.workflow : null;
  const menuWorkspace =
    contextMenu?.value.kind === "workspace" ? contextMenu.value.workspace : null;
  const menuWorkspaceIndex = menuWorkspace
    ? workspaces.findIndex((item) => item.id === menuWorkspace.id)
    : -1;

  const editing = workflows.find((workflow) => workflow.id === editingId) ?? null;

  const selectWorkspace = (id: string) => {
    setSelectedWorkspaceId(id);
    setQuery("");
  };

  const openWorkspaceMenu = (workspace: Project, event: React.MouseEvent) => {
    selectWorkspace(workspace.id);
    openContextMenu(
      { kind: "workspace", workspace },
      event,
      WORKSPACE_MENU_HEIGHT,
    );
  };

  /** 工作区的新增 / 删除统一在「工作区」页面完成 */
  const manageWorkspaces = () => useChatStore.getState().setViewMode("workspaces");

  const openCreateWorkflow = () => {
    if (!selectedWorkspace || selectedWorkspace.id === ORPHAN_ID) return;
    setNewName("");
    setNewDescription("");
    setCreatingWorkflow(true);
  };

  const createWorkflow = async () => {
    if (
      !newName.trim() ||
      busy ||
      !selectedWorkspace ||
      selectedWorkspace.id === ORPHAN_ID
    ) {
      return;
    }
    setBusy(true);
    try {
      const workflow = await ipc.createWorkflow({
        workspaceId: selectedWorkspace.id,
        name: newName.trim(),
        description: newDescription.trim(),
        graph: seedGraph(),
      });
      setWorkflows((current) => [workflow, ...current]);
      setCreatingWorkflow(false);
      setEditingId(workflow.id);
    } catch (err) {
      const message = toMessage(err);
      toast.error(`创建工作流失败：${message}`);
    } finally {
      setBusy(false);
    }
  };

  const deleteWorkflow = async (workflow: Workflow) => {
    const confirmed = await confirmDialog({
      title: `删除工作流「${workflow.name}」？`,
      message: [
        "将同时删除它的运行记录、节点会话与 .novastudio 产物。",
        "此操作不可恢复。",
      ].join("\n"),
      confirmLabel: "删除",
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      await ipc.deleteWorkflow(workflow.id);
      setWorkflows((current) => current.filter((item) => item.id !== workflow.id));
      setRunsRefresh((value) => value + 1);
      if (editingId === workflow.id) setEditingId(null);
    } catch (err) {
      toast.error(toMessage(err));
    }
  };

  /** 卡片操作：编辑 / 运行 / 复制 / 重命名 */
  const openEditor = (workflow: Workflow) => {
    setEditingId(workflow.id);
  };

  /** 卡片「运行」：先填实例标识与输入，再启动；打开前先做一次图校验预检 */
  const openRunDialog = (workflow: Workflow) => {
    setRunDialog({
      workflow,
      label: defaultRunLabel(),
      input: "",
      error: null,
      busy: false,
      issues: collectGraphIssues(
        workflow,
        employees,
        useEmployeesStore.getState().loaded,
      ),
    });
  };

  const submitRun = async () => {
    if (!runDialog || runDialog.busy) return;
    // 再次校验（弹窗打开期间员工目录可能刚加载完成）
    const issues = collectGraphIssues(
      runDialog.workflow,
      employees,
      useEmployeesStore.getState().loaded,
    );
    if (issues.length > 0) {
      setRunDialog({ ...runDialog, issues, error: "工作流配置存在阻断问题，修复后才能运行" });
      return;
    }
    setRunDialog({ ...runDialog, busy: true, error: null, issues });
    try {
      const run = await ipc.startWorkflowRun(runDialog.workflow.id, {
        label: runDialog.label.trim() || undefined,
        input: runDialog.input.trim() || undefined,
      });
      const workflowId = runDialog.workflow.id;
      setRunDialog(null);
      // 编排画布只负责编辑；具体实例的状态到运行详情里看
      setRunning({ runId: run.id, workflowId });
    } catch (err) {
      // 失败时保留用户已经填的内容，只在弹窗内提示原因
      setRunDialog((current) =>
        current
          ? { ...current, busy: false, error: toMessage(err) }
          : current,
      );
    }
  };

  /** 卡片操作：选择该工作流由哪些触发器定时启动 */
  const openTriggerDialog = async (workflow: Workflow) => {
    setTriggerTarget(workflow);
    setTriggerDialogLoading(true);
    setSelectedTriggerIds([]);
    try {
      const [list, ids] = await Promise.all([
        ipc.listTriggers(),
        ipc.listWorkflowTriggerIds(workflow.id),
      ]);
      setAllTriggers(list);
      setSelectedTriggerIds(ids);
    } catch (err) {
      toast.error(toMessage(err), 5000);
    } finally {
      setTriggerDialogLoading(false);
    }
  };

  const toggleTriggerSelection = (triggerId: string) => {
    setSelectedTriggerIds((current) =>
      current.includes(triggerId)
        ? current.filter((id) => id !== triggerId)
        : [...current, triggerId],
    );
  };

  const saveWorkflowTriggers = async () => {
    if (!triggerTarget || triggerSaving) return;
    setTriggerSaving(true);
    try {
      await ipc.setWorkflowTriggers(triggerTarget.id, selectedTriggerIds);
      setTriggerBindings(await ipc.listTriggerBindings());
      toast.success(
        selectedTriggerIds.length > 0
          ? `已绑定 ${selectedTriggerIds.length} 个触发器`
          : "已取消全部触发器",
      );
      setTriggerTarget(null);
    } catch (err) {
      toast.error(toMessage(err), 5000);
    } finally {
      setTriggerSaving(false);
    }
  };

  const duplicateWorkflow = async (workflow: Workflow) => {
    try {
      const copy = await ipc.createWorkflow({
        workspaceId: workflow.workspaceId,
        name: `${workflow.name} 副本`,
        description: workflow.description,
        graph: JSON.parse(JSON.stringify(workflow.graph)),
      });
      setWorkflows((current) => [copy, ...current]);
      toast.success("已复制工作流");
    } catch (err) {
      toast.error(toMessage(err));
    }
  };

  const openRename = (workflow: Workflow) => {
    setRenameTarget(workflow);
    setRenameName(workflow.name);
    setRenameDescription(workflow.description);
  };

  const saveRename = async () => {
    if (!renameTarget || !renameName.trim() || renameBusy) return;
    setRenameBusy(true);
    try {
      const updated = await ipc.updateWorkflow(renameTarget.id, {
        workspaceId: renameTarget.workspaceId,
        name: renameName.trim(),
        description: renameDescription.trim(),
        graph: renameTarget.graph,
      });
      if (updated) {
        setWorkflows((current) =>
          current.map((item) => (item.id === updated.id ? updated : item)),
        );
        setRenameTarget(null);
        toast.success("工作流已更新");
      }
    } catch (err) {
      toast.error(toMessage(err));
    } finally {
      setRenameBusy(false);
    }
  };

  if (running) {
    return (
      <WorkflowRunView
        key={running.runId}
        runId={running.runId}
        onBack={() => {
          // 返回运行记录列表；列表作用域仍然保留
          setRunning(null);
          setRunsRefresh((value) => value + 1);
          void reload();
        }}
      />
    );
  }

  if (historyScope) {
    const scopedWorkflow =
      "workflowId" in historyScope
        ? workflows.find((item) => item.id === historyScope.workflowId)
        : null;
    const scopedWorkspace =
      "workspaceId" in historyScope
        ? workspaces.find((item) => item.id === historyScope.workspaceId)
        : null;

    return (
      <WorkflowRunHistoryView
        title={
          scopedWorkflow
            ? `运行记录 · ${scopedWorkflow.name}`
            : `运行记录 · ${scopedWorkspace?.name ?? ""}`
        }
        workflowId={
          "workflowId" in historyScope ? historyScope.workflowId : undefined
        }
        workspaceId={
          "workspaceId" in historyScope ? historyScope.workspaceId : undefined
        }
        onBack={() => {
          const scope = historyScope;
          setHistoryScope(null);
          // 删除 / 重跑后卡片状态需要刷新
          setRunsRefresh((value) => value + 1);
          // 工作流级入口回到该工作流的编辑器
          if ("workflowId" in scope) {
            setEditingId(scope.workflowId);
          }
        }}
        onOpenRun={(runId, workflowId) => setRunning({ runId, workflowId })}
      />
    );
  }

  if (editing) {
    return (
      <WorkflowEditor
        key={editing.id}
        workflow={editing}
        workspaces={workspaces}
        employees={employees}
        onBack={() => setEditingId(null)}
        onDraftSaved={(updated) => {
          setWorkflows((current) =>
            current.map((item) => (item.id === updated.id ? updated : item)),
          );
        }}
      />
    );
  }

  return (
    <Page>
        {loading || !storesReady ? (
          <LoadingState text="正在加载工作区" className="h-full" />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : workspaceOptions.length === 0 ? (
          <NoWorkspaceState
            description="工作区是一个根目录。工作流、运行产物和 Agent 的工作目录都会落在里面。工作区统一在「工作区」页面登记，这里直接选用即可。"
            onManage={manageWorkspaces}
          />
        ) : (
          <div className="flex min-h-0 flex-1">
            {/* 左：工作区列表 */}
            <ListPane
              title="工作区"
              hue="blue"
              action={
                <IconButton
                  icon={<FolderKanban className="h-4 w-4" />}
                  label="管理工作区"
                  tone="muted"
                  onClick={manageWorkspaces}
                />
              }
            >
              <div className="px-1 pb-2">
                <SearchInput
                  size="sm"
                  widthClass="w-full"
                  value={workspaceQuery}
                  onChange={setWorkspaceQuery}
                  placeholder="搜索工作区名称 / 路径"
                />
              </div>
              {filteredWorkspaces.length === 0 ? (
                <FilterEmpty
                  title={`没有匹配「${workspaceQuery.trim()}」的工作区`}
                  onClear={() => setWorkspaceQuery("")}
                />
              ) : (
                filteredWorkspaces.map((workspace) => {
                  const active = workspace.id === effectiveWorkspaceId;
                  const isOrphan = workspace.id === ORPHAN_ID;
                  const dragDisabled = isOrphan || searchingWorkspaces;

                  return (
                    <ListItem
                      key={workspace.id}
                      active={active}
                      icon={<Folder className="h-4 w-4" />}
                      title={workspace.name}
                      subtitle={
                        isOrphan ? "旧数据，待归入工作区" : workspace.cwd
                      }
                      monoSubtitle
                      titleAttr={workspace.cwd}
                      onClick={() => selectWorkspace(workspace.id)}
                      onContextMenu={
                        isOrphan
                          ? undefined
                          : (event) => openWorkspaceMenu(workspace, event)
                      }
                      {...(dragDisabled ? {} : dragProps(workspace.id))}
                      dragging={
                        !dragDisabled && draggingKey === workspace.id
                      }
                      dropPosition={
                        !dragDisabled && dropTarget?.key === workspace.id
                          ? dropTarget.position
                          : null
                      }
                      trailing={
                        dragDisabled ? undefined : (
                          <GripVertical
                            aria-hidden
                            className="pointer-events-none h-3.5 w-3.5 shrink-0 text-text-muted opacity-0 transition-opacity group-hover:opacity-60"
                          />
                        )
                      }
                    />
                  );
                })
              )}
            </ListPane>

            {/* 右：当前工作区的工作流 */}
            <div className="flex min-w-0 flex-1 flex-col">
              <PageHeader
                title={selectedWorkspace?.name ?? "工作流"}
                hue="blue"
                count={selectedWorkflows.length}
                countSuffix=" 个"
                icon={<WorkflowIcon className="h-4 w-4" />}
                subtitle={
                  selectedWorkspace && selectedWorkspace.id !== ORPHAN_ID
                    ? selectedWorkspace.cwd
                    : undefined
                }
                actions={
                  <>
                    <Button
                      onClick={() =>
                        effectiveWorkspaceId &&
                        effectiveWorkspaceId !== ORPHAN_ID &&
                        setHistoryScope({ workspaceId: effectiveWorkspaceId })
                      }
                      disabled={
                        !selectedWorkspace || selectedWorkspace.id === ORPHAN_ID
                      }
                      title="查看该工作区的运行记录"
                      icon={<History className="h-4 w-4" />}
                    >
                      运行记录
                    </Button>

                    <SearchInput
                      value={query}
                      onChange={setQuery}
                      placeholder="搜索名称 / 描述"
                    />

                    <Button
                      variant="primary"
                      onClick={openCreateWorkflow}
                      disabled={
                        !selectedWorkspace || selectedWorkspace.id === ORPHAN_ID
                      }
                      icon={<Plus className="h-4 w-4" />}
                    >
                      新建工作流
                    </Button>
                  </>
                }
              />

              <div className="min-h-0 flex-1 overflow-y-auto p-section">
                {selectedWorkspace?.id === ORPHAN_ID ? (
                  <EmptyState
                    hue="blue"
                    icon={<Folder />}
                    title="工作流还没有归属工作区"
                    description="这些工作流创建于「工作区」功能之前。请先到「工作区」页面登记目录，再把它们重新归入。"
                    action={
                      <Button
                        variant="primary"
                        size="sm"
                        icon={<FolderKanban className="h-4 w-4" />}
                        onClick={manageWorkspaces}
                      >
                        去管理工作区
                      </Button>
                    }
                  />
                ) : selectedWorkflows.length === 0 ? (
                  <EmptyWorkflows />
                ) : filtered.length === 0 ? (
                  <FilterEmpty
                    title={`没有匹配「${query}」的工作流`}
                    onClear={() => setQuery("")}
                  />
                ) : (
                  <div className="ui-stagger grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                    {filtered.map((workflow) => (
                      <WorkflowCard
                        key={workflow.id}
                        workflow={workflow}
                        triggerCount={triggerCounts.get(workflow.id) ?? 0}
                        latestRun={latestRunByWorkflow.get(workflow.id) ?? null}
                        activeRuns={activeRunsByWorkflow.get(workflow.id) ?? []}
                        onOpen={() => openEditor(workflow)}
                        onContextMenu={(event) =>
                          openWorkflowMenu(workflow, event)
                        }
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

      <Dialog
        open={creatingWorkflow}
        onClose={() => setCreatingWorkflow(false)}
        title="新建工作流"
        width="sm"
        description={`将在工作区「${selectedWorkspace?.name}」下创建。创建后进入画布，从左侧点击节点或数字员工，把它们连成一条流水线。`}
      >
        <div className="space-y-3">
          <Field label="名称" required>
            <TextInput
              autoFocus
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void createWorkflow();
              }}
              placeholder="例如：需求分析到代码修改"
            />
          </Field>

          <Field label="说明（可选）">
            <TextArea
              value={newDescription}
              onChange={(event) => setNewDescription(event.target.value)}
              rows={2}
              placeholder="这条流水线解决什么问题"
              className="resize-none"
            />
          </Field>
        </div>

        <DialogActions>
          <Button onClick={() => setCreatingWorkflow(false)}>取消</Button>
          <Button
            variant="primary"
            onClick={() => void createWorkflow()}
            disabled={!newName.trim()}
            loading={busy}
          >
            创建
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={renameTarget !== null}
        onClose={() => setRenameTarget(null)}
        title="编辑工作流信息"
        width="sm"
      >
        <div className="space-y-3">
          <Field label="名称" required>
            <TextInput
              autoFocus
              value={renameName}
              onChange={(event) => setRenameName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void saveRename();
              }}
            />
          </Field>

          <Field label="说明（可选）">
            <TextArea
              value={renameDescription}
              onChange={(event) => setRenameDescription(event.target.value)}
              rows={3}
              placeholder="这条流水线解决什么问题"
              className="resize-none"
            />
          </Field>
        </div>

        <DialogActions>
          <Button onClick={() => setRenameTarget(null)}>取消</Button>
          <Button
            variant="primary"
            onClick={() => void saveRename()}
            disabled={!renameName.trim()}
            loading={renameBusy}
          >
            保存
          </Button>
        </DialogActions>
      </Dialog>

      {/* 工作流 → 绑定触发器 */}
      <Dialog
        open={triggerTarget !== null}
        onClose={() => setTriggerTarget(null)}
        title={triggerTarget ? `触发器 · ${triggerTarget.name}` : "触发器"}
        width="md"
        description="勾选后，触发器到点会自动启动这条工作流。触发器可在左侧「触发器」页面统一创建与编辑，一个触发器也可以绑定多条工作流。"
      >
          {triggerDialogLoading ? (
            <div className="flex h-40 items-center justify-center gap-2 ui-type-body text-text-muted">
              <Spinner className="h-4 w-4" />
              正在加载触发器
            </div>
          ) : allTriggers.length === 0 ? (
            <EmptyBlock
              icon={<Zap />}
              title="还没有触发器"
              description="先创建一个定时规则，再回来把它绑定到这条工作流。"
              action={
                <Button
                  size="sm"
                  variant="primary"
                  icon={<Plus className="h-3.5 w-3.5" />}
                  onClick={() => {
                    setTriggerTarget(null);
                    useChatStore.getState().setViewMode("triggers");
                  }}
                >
                  去创建触发器
                </Button>
              }
            />
          ) : (
            <div className="max-h-[320px] space-y-1.5 overflow-y-auto pr-0.5">
              {allTriggers.map((trigger) => {
                const selected = selectedTriggerIds.includes(trigger.id);
                return (
                  <label
                    key={trigger.id}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 transition-colors ${
                      selected
                        ? "border-accent/40 bg-accent-soft/20"
                        : "border-border bg-surface-2/40 hover:bg-surface-hover"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => toggleTriggerSelection(trigger.id)}
                      className="mt-0.5 h-4 w-4 shrink-0"
                      style={{ accentColor: "var(--c-accent)" }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate ui-type-body font-medium text-text">
                          {trigger.title}
                        </span>
                        {!trigger.enabled && (
                          <span className="shrink-0 ui-type-sub text-text-muted">
                            已停用
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 block truncate ui-type-note text-text-muted">
                        {describeTriggerSchedule(trigger.schedule)}
                        {trigger.description ? ` · ${trigger.description}` : ""}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          <DialogActions>
            <Button onClick={() => setTriggerTarget(null)}>取消</Button>
            <Button
              variant="primary"
              onClick={() => void saveWorkflowTriggers()}
              disabled={triggerDialogLoading}
              loading={triggerSaving}
            >
              保存
            </Button>
          </DialogActions>
      </Dialog>

      {/* 新建运行：同一套工作流可以跑很多实例，启动前先填标识与输入 */}
      <Dialog
        open={runDialog !== null}
        onClose={() => {
          if (!runDialog?.busy) setRunDialog(null);
        }}
        title={
          runDialog ? `运行「${runDialog.workflow.name}」` : "新建运行"
        }
        width="sm"
        description="每次运行都是一个独立实例：同一套工作流可以同时处理多个问题。"
      >
        {runDialog && (
          <div className="space-y-3">
            <Field
              label="实例标识"
              hint="用于在运行记录里区分不同的实例"
            >
              <TextInput
                autoFocus
                value={runDialog.label}
                onChange={(event) =>
                  setRunDialog({ ...runDialog, label: event.target.value })
                }
                onKeyDown={(event) => {
                  if (event.key === "Enter") void submitRun();
                }}
                maxLength={120}
                placeholder="例如：需求 2024-123"
              />
            </Field>

            <Field
              label="运行输入（可选）"
              hint="会注入每个节点的任务提示词，不同实例可以处理不同数据"
            >
              <TextArea
                value={runDialog.input}
                onChange={(event) =>
                  setRunDialog({ ...runDialog, input: event.target.value })
                }
                rows={4}
                maxLength={4000}
                placeholder="需求号、客户号、文件路径或要处理的具体问题…"
                className="resize-none"
              />
            </Field>

            {runDialogActiveCount > 0 && (
              <p className="ui-type-note text-text-muted">
                该工作流当前有 {runDialogActiveCount} /{" "}
                {MAX_ACTIVE_RUNS_PER_WORKFLOW} 个实例正在运行。
              </p>
            )}
            {runDialogActiveCount >= MAX_ACTIVE_RUNS_PER_WORKFLOW && (
              <p className="ui-type-note text-agent-amber">
                已达该工作流的并发上限，请等待其中一个实例结束。
              </p>
            )}
            <p className="ui-type-note text-text-muted">
              多个实例会共用工作区目录，请确保它们不会改同一个文件。
            </p>

            {runDialog.issues.length > 0 && (
              <div
                role="alert"
                className="rounded-lg border border-error/40 bg-error-bg px-3 py-2"
              >
                <p className="ui-type-note font-medium text-error">
                  当前工作流存在 {runDialog.issues.length} 个问题，暂不能运行：
                </p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 ui-type-note text-error">
                  {runDialog.issues.slice(0, 4).map((issue, index) => (
                    <li key={index}>{issue}</li>
                  ))}
                  {runDialog.issues.length > 4 && (
                    <li>…另有 {runDialog.issues.length - 4} 个问题</li>
                  )}
                </ul>
              </div>
            )}

            {runDialog.error && (
              <p className="ui-type-note text-error">{runDialog.error}</p>
            )}
          </div>
        )}

        <DialogActions>
          {runDialog && runDialog.issues.length > 0 && (
            <Button
              className="mr-auto"
              onClick={() => {
                const target = runDialog.workflow;
                setRunDialog(null);
                openEditor(target);
              }}
            >
              去编辑器修复
            </Button>
          )}
          <Button
            onClick={() => setRunDialog(null)}
            disabled={runDialog?.busy}
          >
            取消
          </Button>
          <Button
            variant="primary"
            onClick={() => void submitRun()}
            loading={runDialog?.busy}
            disabled={
              runDialog?.busy ||
              runDialogActiveCount >= MAX_ACTIVE_RUNS_PER_WORKFLOW ||
              (runDialog?.issues.length ?? 0) > 0
            }
          >
            开始运行
          </Button>
        </DialogActions>
      </Dialog>

      {/* 右键菜单：工作流卡片操作 / 左侧工作区排序（与「工作区」页一致） */}
      {contextMenu && (
        <MenuPanel
          x={contextMenu.x}
          y={contextMenu.y}
          menuRef={contextMenuRef}
          closing={contextMenuClosing}
        >
          {menuWorkflow ? (
            <>
              <MenuItem
                icon={SquarePen}
                label="编辑"
                onClick={() => {
                  if (!menuWorkflow) return;
                  closeContextMenu();
                  openEditor(menuWorkflow);
                }}
              />
              <MenuItem
                icon={Play}
                label="运行"
                onClick={() => {
                  if (!menuWorkflow) return;
                  closeContextMenu();
                  openRunDialog(menuWorkflow);
                }}
              />
              <MenuItem
                icon={Zap}
                label="触发器"
                onClick={() => {
                  if (!menuWorkflow) return;
                  closeContextMenu();
                  void openTriggerDialog(menuWorkflow);
                }}
              />
              <MenuItem
                icon={History}
                label="运行记录"
                onClick={() => {
                  if (!menuWorkflow) return;
                  closeContextMenu();
                  setHistoryScope({ workflowId: menuWorkflow.id });
                }}
              />
              <MenuItem
                icon={PenLine}
                label="重命名 / 说明"
                onClick={() => {
                  if (!menuWorkflow) return;
                  closeContextMenu();
                  openRename(menuWorkflow);
                }}
              />
              <MenuItem
                icon={Copy}
                label="复制工作流"
                onClick={() => {
                  if (!menuWorkflow) return;
                  closeContextMenu();
                  void duplicateWorkflow(menuWorkflow);
                }}
              />
              <MenuSeparator />
              <MenuItem
                icon={Trash2}
                label="删除工作流"
                danger
                onClick={() => {
                  if (!menuWorkflow) return;
                  closeContextMenu();
                  void deleteWorkflow(menuWorkflow);
                }}
              />
            </>
          ) : menuWorkspace ? (
            <SortMenuItems
              index={menuWorkspaceIndex}
              count={workspaces.length}
              onMove={(target) => {
                if (!menuWorkspace) return;
                closeContextMenu();
                void moveWorkspace(menuWorkspace, target);
              }}
            />
          ) : null}
        </MenuPanel>
      )}
    </Page>
  );
}

// ============================================================================
// 工作流卡片
// ============================================================================

function WorkflowCard({
  workflow,
  triggerCount,
  latestRun,
  activeRuns,
  onOpen,
  onContextMenu,
}: {
  workflow: Workflow;
  triggerCount: number;
  /** 最近一次运行（含已结束的） */
  latestRun: WorkflowRun | null;
  /** 正在执行的实例；同一套工作流可能同时有多条 */
  activeRuns: WorkflowRun[];
  onOpen: () => void;
  onContextMenu: (event: React.MouseEvent) => void;
}) {
  const nodeCount = workflow.graph.nodes.length;
  const employeeIds = new Set(
    workflow.graph.nodes
      .filter((node) => node.type === "employee" && node.config.employeeId)
      .map((node) => node.config.employeeId),
  );
  const activeCount = activeRuns.length;
  const awaitingCount = activeRuns.filter(
    (run) => run.status === "awaiting_approval",
  ).length;
  // 有活跃实例时优先展示其中一条的状态，避免“运行中 2 条，却显示上次已成功”
  const displayRun = activeRuns[0] ?? latestRun;
  const active = activeCount > 0;
  const runMeta = displayRun ? RUN_STATUS[displayRun.status] : null;
  const RunIcon = runMeta?.icon;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onContextMenu={onContextMenu}
      onKeyDown={(event) => {
        // 只响应卡片本身，不拦截内部操作按钮的键盘事件
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      className={`${CARD_SHELL} border-l-2 border-l-accent/50 cursor-pointer`}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className={cardIconTile("accent")}>
          <WorkflowIcon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1 overflow-hidden">
          <h3 className={CARD_TITLE}>{workflow.name}</h3>
        </div>
        {/* 整卡可点，hover 时给出一个明确的“进入”暗示 */}
        <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-text-muted opacity-0 transition-opacity group-hover:opacity-100" />
      </div>

      <p className={`mt-2.5 ${CARD_DESCRIPTION}`}>
        {workflow.description || "暂无说明"}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 ui-type-note text-text-muted">
        {runMeta && RunIcon && (
          <span className={`flex items-center gap-1 ${runMeta.className}`}>
            <RunIcon className={`h-3 w-3 ${active ? "animate-spin" : ""}`} />
            {runMeta.label}
            <span className="text-text-muted/50">·</span>
          </span>
        )}
        <span>{nodeCount} 个节点</span>
        <span className="text-text-muted/50">·</span>
        <span>{employeeIds.size} 位数字员工</span>
        {triggerCount > 0 && (
          <>
            <span className="text-text-muted/50">·</span>
            <span className="flex items-center gap-1 text-accent">
              <Zap className="h-3 w-3" />
              {triggerCount} 个触发器
            </span>
          </>
        )}
      </div>

      <div className={CARD_FOOTER}>
        <span className="min-w-0 truncate ui-type-note text-text-muted">
          {activeCount > 0
            ? `${activeCount} 个运行中${
                awaitingCount > 0 ? ` · ${awaitingCount} 待审核` : ""
              }`
            : latestRun
              ? `最近运行 ${timeAgo(latestRun.createdAt)}`
              : "尚未运行"}
        </span>
        <span className="shrink-0 ui-type-note text-text-muted/70">
          右键查看更多
        </span>
      </div>
    </div>
  );
}

// ============================================================================
// 空态
// ============================================================================

function EmptyWorkflows() {
  return (
    <EmptyState
      hue="blue"
      icon={<WorkflowIcon />}
      title="把数字员工串成流水线"
      description="一个工作流由开始、执行节点和结束组成，执行节点可指定数字员工或通用助手。在画布上连线，就能定义任务在团队之间的流转顺序。"
    />
  );
}
