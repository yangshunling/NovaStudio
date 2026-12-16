/**
 * 工作流编辑器
 *
 * 布局：
 * - 左侧上半：节点面板（开始 / 结束 / 节点），点击即加入画布
 * - 左侧下半：数字员工列表，点击即加入一个已绑定该员工的执行节点
 * - 右侧：可拖拽 / 缩放的画布；选中节点后在其右上角浮出配置面板
 *
 * 编辑中的图只存在组件状态里，点「保存」才写回 SQLite；
 * 离开前若有未保存修改会二次确认，避免静默丢失。
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CircleStop,
  Flag,
  Info,
  LayoutGrid,
  Play,
  Plus,
  Redo2,
  RotateCw,
  Save,
  SkipForward,
  Trash2,
  Undo2,
  UserCheck,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { ipc } from "../../lib/ipc";
import { newId } from "../../lib/utils";
import { toast } from "../../stores/toast";
import { confirmDialog } from "../../stores/confirm";
import { EmployeeAvatar } from "../employees/EmployeeAvatar";
import { DEFAULT_ASSISTANT } from "../../lib/employee-switch";
import { useUnsavedGuard } from "../../lib/unsaved-guard";
import claudeAvatarUrl from "../../assets/claude.png";
import { Button } from "../ui/Button";
import { Page } from "../ui/Page";
import { Select } from "../ui/Select";
import { WorkflowCanvas, WF_NODE_W } from "./WorkflowCanvas";
import { defaultNodeConfig } from "./defaults";
import {
  GraphValidationError,
  validateGraph,
} from "@shared/workflow-graph";
import type {
  DigitalEmployee,
  Project,
  Workflow,
  WorkflowEdge,
  WorkflowFailureStrategy,
  WorkflowNode,
  WorkflowNodeType,
  WorkflowReviewMode,
} from "@shared/types";
import { clamp } from "@shared/math";
import { errorMessage } from "@shared/error";
import { inputClass } from "../ui/Field";
import { t as translateNow, useT } from "../../i18n";
import type { TranslationKey } from "@shared/i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";

const INPUT_CLASS = inputClass({ density: "compact" });

/**
 * 数字小输入框：视觉与 INPUT_CLASS 一致，但不撑满宽度。
 * 宽度在生成类名时就已排除 w-full，不依赖 Tailwind 的产出顺序。
 */
const COMPACT_INPUT_CLASS = `${inputClass({
  width: "auto",
  density: "compact",
})} text-center`;

const COL_W = 300;
const ROW_H = 160;

interface GraphSnapshot {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

/** 失败策略的文案与解释；执行引擎按同一套语义实现 */
const FAILURE_OPTIONS: ReadonlyArray<{
  value: WorkflowFailureStrategy;
  labelKey: TranslationKey;
  hintKey: TranslationKey;
  icon: LucideIcon;
}> = [
  {
    value: "stop",
    labelKey: "workflows.editor.failure.stop.label",
    hintKey: "workflows.editor.failure.stop.hint",
    icon: CircleStop,
  },
  {
    value: "skip",
    labelKey: "workflows.editor.failure.skip.label",
    hintKey: "workflows.editor.failure.skip.hint",
    icon: SkipForward,
  },
  {
    value: "retry",
    labelKey: "workflows.editor.failure.retry.label",
    hintKey: "workflows.editor.failure.retry.hint",
    icon: RotateCw,
  },
];

/** 审核门禁的文案与解释 */
const REVIEW_OPTIONS: ReadonlyArray<{
  value: WorkflowReviewMode;
  labelKey: TranslationKey;
  hintKey: TranslationKey;
  icon: LucideIcon;
}> = [
  {
    value: "auto",
    labelKey: "workflows.editor.review.auto.label",
    hintKey: "workflows.editor.review.auto.hint",
    icon: Zap,
  },
  {
    value: "manual",
    labelKey: "workflows.editor.review.manual.label",
    hintKey: "workflows.editor.review.manual.hint",
    icon: UserCheck,
  },
];

const LABEL_CLASS = "mb-1.5 block ui-type-label text-text-secondary";
const SECTION_TITLE_CLASS = "mb-2 ui-type-body font-medium text-text";

/** 从节点当前占位里找一个空槽，避免新增节点互相压住 */
function freePosition(nodes: WorkflowNode[]): { x: number; y: number } {
  for (let i = 0; i < 200; i++) {
    const position = {
      x: 120 + (i % 3) * COL_W,
      y: 140 + Math.floor(i / 3) * ROW_H,
    };
    const occupied = nodes.some(
      (node) =>
        Math.abs(node.position.x - position.x) < 40 &&
        Math.abs(node.position.y - position.y) < 40,
    );
    if (!occupied) return position;
  }
  return { x: 120, y: 140 };
}

/** 已保存基线：dirty 由此比较得出，撤销回已保存状态时不再显示「未保存」 */
interface SavedSnapshot {
  name: string;
  workspaceId: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

function normalizeWfName(value: string): string {
  return value.trim() || translateNow("workflows.editor.unnamed");
}

function graphKey(snapshot: { nodes: WorkflowNode[]; edges: WorkflowEdge[] }): string {
  return JSON.stringify({ nodes: snapshot.nodes, edges: snapshot.edges });
}

interface WorkflowEditorProps {
  workflow: Workflow;
  /** 全部工作区：用于给「未归属」的历史工作流重新指定归属 */
  workspaces: Project[];
  employees: DigitalEmployee[];
  onBack: () => void;
  /** 保存后只更新列表、不退出编辑器 */
  onDraftSaved: (workflow: Workflow) => void;
}

export function WorkflowEditor({
  workflow,
  workspaces,
  employees,
  onBack,
  onDraftSaved,
}: WorkflowEditorProps) {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const [name, setName] = useState(workflow.name);
  /** 工作区归属可在编辑器里修改（主要服务「未归属」的历史工作流） */
  const [workspaceId, setWorkspaceId] = useState(workflow.workspaceId);
  const [nodes, setNodes] = useState<WorkflowNode[]>(workflow.graph.nodes);
  const [edges, setEdges] = useState<WorkflowEdge[]>(workflow.graph.edges);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [centerOnNode, setCenterOnNode] = useState<{
    id: string;
    nonce: number;
  } | null>(null);

  /**
   * 保存基线：dirty 由当前内容与基线比较得出。
   * 撤销回到已保存内容时徽标自动消失；名称 / 工作区变化也计入未保存。
   */
  const [savedSnapshot, setSavedSnapshot] = useState<SavedSnapshot>(() => ({
    name: normalizeWfName(workflow.name),
    workspaceId: workflow.workspaceId,
    nodes: workflow.graph.nodes,
    edges: workflow.graph.edges,
  }));
  const dirty = useMemo(
    () =>
      normalizeWfName(name) !== savedSnapshot.name ||
      workspaceId !== savedSnapshot.workspaceId ||
      graphKey({ nodes, edges }) !== graphKey(savedSnapshot),
    [name, workspaceId, nodes, edges, savedSnapshot],
  );

  // === 画布历史（撤销 / 重做） ===
  const undoStack = useRef<GraphSnapshot[]>([]);
  const redoStack = useRef<GraphSnapshot[]>([]);
  const lastCommitted = useRef<GraphSnapshot>({ nodes, edges });
  const historyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const skipCommit = useRef(false);
  const [, setHistoryVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fitRequest, setFitRequest] = useState(0);
  /** 撤销 / 重做按钮可用态与快捷键保持一致：有未提交改动时也可撤销 */
  const canUndo =
    undoStack.current.length > 0 ||
    lastCommitted.current.nodes !== nodes ||
    lastCommitted.current.edges !== edges;
  const canRedo =
    historyTimer.current === null && redoStack.current.length > 0;

  // 名称输入框按实际文字宽度伸缩，让「未保存」徽标紧贴名称
  const nameMeasureRef = useRef<HTMLSpanElement>(null);
  const [nameWidth, setNameWidth] = useState(() =>
    clamp(name.length * 16 + 2, 64, 384),
  );

  useLayoutEffect(() => {
    const el = nameMeasureRef.current;
    if (!el) return;
    setNameWidth(
      clamp(Math.ceil(el.getBoundingClientRect().width) + 2, 64, 384),
    );
  }, [name]);

  const selectedNode = useMemo(
    () => nodes.find((node) => node.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
  );

  /*
   * 与主进程共用同一套图校验：保存前就能看到问题，而不是等启动运行时
   * 才收到一条会被很快关掉的 toast。
   */
  const validation = useMemo(() => {
    const employeeMap = new Map(
      employees.map((employee) => [employee.id, employee]),
    );
    try {
      const result = validateGraph({ nodes, edges }, employeeMap, locale);
      return { issues: [] as string[], warnings: result.warnings };
    } catch (err) {
      if (err instanceof GraphValidationError) {
        return { issues: err.issues, warnings: err.warnings };
      }
      return {
        issues: [errorMessage(err)],
        warnings: [] as string[],
      };
    }
  }, [nodes, edges, employees, locale]);

  /**
   * 校验信息里带节点名 / 节点 id 的，直接标到画布节点上。
   * 校验器目前返回纯文本问题；这里建立「问题 → 节点」映射，
   * 让画布高亮与提示条点击定位共用同一份结果。
   */
  const nodeIssues = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const issue of validation.issues) {
      let matched = false;
      for (const node of nodes) {
        if (node.name && issue.includes(node.name)) {
          (map[node.id] ??= []).push(issue);
          matched = true;
        }
      }
      if (!matched) {
        for (const node of nodes) {
          if (issue.includes(node.id)) {
            (map[node.id] ??= []).push(issue);
          }
        }
      }
    }
    return map;
  }, [validation.issues, nodes]);

  /** 从一条校验问题反查要定位的节点 id；找不到返回 null */
  const locateIssue = useCallback(
    (issue: string): string | null => {
      const byName = nodes.filter(
        (node) => node.name && issue.includes(node.name),
      );
      if (byName.length > 0) {
        // 同名时取名字最长的，避免前缀相同的节点被误匹配
        return [...byName].sort((a, b) => b.name.length - a.name.length)[0].id;
      }
      const byId = nodes.find((node) => node.id && issue.includes(node.id));
      return byId?.id ?? null;
    },
    [nodes],
  );

  const focusNodeFromIssue = useCallback(
    (nodeId: string) => {
      if (!nodes.some((node) => node.id === nodeId)) return;
      setSelectedEdgeId(null);
      setSelectedNodeId(nodeId);
      setSelectedNodeIds([nodeId]);
      setCenterOnNode({ id: nodeId, nonce: Date.now() });
    },
    [nodes],
  );

  const handleChange = useCallback(
    (nextNodes: WorkflowNode[], nextEdges: WorkflowEdge[]) => {
      setNodes(nextNodes);
      setEdges(nextEdges);
    },
    [],
  );

  // 变更停止 350ms 后记一次历史，拖拽过程不会产生几十个撤销点
  useEffect(() => {
    if (skipCommit.current) {
      skipCommit.current = false;
      lastCommitted.current = { nodes, edges };
      return;
    }
    // 一旦产生新改动，之前的重做链立即失效
    if (redoStack.current.length > 0) {
      redoStack.current = [];
      setHistoryVersion((value) => value + 1);
    }
    if (historyTimer.current) clearTimeout(historyTimer.current);
    historyTimer.current = setTimeout(() => {
      /*
       * 必须先断开句柄：undo()/redo() 用 `historyTimer.current` 判断
       * 「是否还有未提交改动」。只 clearTimeout 不置空的话，定时器触发后
       * 句柄仍然为真，撤销会永远走「未提交」分支，重做永远提前返回。
       */
      historyTimer.current = null;
      const current = { nodes, edges };
      const last = lastCommitted.current;
      if (last.nodes === nodes && last.edges === edges) return;
      if (JSON.stringify(last) === JSON.stringify(current)) {
        lastCommitted.current = current;
        return;
      }
      undoStack.current.push(last);
      if (undoStack.current.length > 100) undoStack.current.shift();
      redoStack.current = [];
      lastCommitted.current = current;
      setHistoryVersion((value) => value + 1);
    }, 350);
    return () => {
      if (historyTimer.current) {
        clearTimeout(historyTimer.current);
        historyTimer.current = null;
      }
    };
  }, [nodes, edges]);

  const undo = useCallback(() => {
    if (historyTimer.current) {
      // 当前改动还没提交：撤销就是回到上一次已提交的快照，
      // 不能直接弹栈，否则会多退一步。
      clearTimeout(historyTimer.current);
      historyTimer.current = null;
      redoStack.current.push({ nodes, edges });
      skipCommit.current = true;
      setNodes(lastCommitted.current.nodes);
      setEdges(lastCommitted.current.edges);
      setHistoryVersion((value) => value + 1);
      return;
    }
    const previous = undoStack.current.pop();
    if (!previous) return;
    redoStack.current.push({ nodes, edges });
    skipCommit.current = true;
    setNodes(previous.nodes);
    setEdges(previous.edges);
    lastCommitted.current = previous;
    setHistoryVersion((value) => value + 1);
  }, [nodes, edges]);

  const redo = useCallback(() => {
    // 有未提交改动时重做没有意义（新改动已经清空重做链）
    if (historyTimer.current) return;
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push({ nodes, edges });
    skipCommit.current = true;
    setNodes(next.nodes);
    setEdges(next.edges);
    lastCommitted.current = next;
    setHistoryVersion((value) => value + 1);
  }, [nodes, edges]);

  /** 单击选中；Shift / Ctrl 追加选择 */
  const selectNode = useCallback(
    (id: string | null, additive = false) => {
      if (!id) {
        setSelectedNodeId(null);
        setSelectedNodeIds([]);
        return;
      }
      if (additive) {
        const exists = selectedNodeIds.includes(id);
        const next = exists
          ? selectedNodeIds.filter((item) => item !== id)
          : [...selectedNodeIds, id];
        setSelectedNodeIds(next);
        setSelectedNodeId(exists ? (next[next.length - 1] ?? null) : id);
        return;
      }
      setSelectedNodeId(id);
      setSelectedNodeIds([id]);
    },
    [selectedNodeIds],
  );

  // 节点被删除 / 撤销掉后，清掉已经不存在的选中项
  useEffect(() => {
    setSelectedNodeIds((current) => {
      const next = current.filter((id) => nodes.some((node) => node.id === id));
      return next.length === current.length ? current : next;
    });
    setSelectedNodeId((current) =>
      current && nodes.some((node) => node.id === current) ? current : null,
    );
  }, [nodes]);

  const addNode = (type: WorkflowNodeType, employee?: DigitalEmployee) => {
    const id = newId();
    const employeeCount = nodes.filter((n) => n.type === "employee").length;
    const node: WorkflowNode = {
      id,
      type,
      name:
        type === "start"
          ? t("workflows.editor.nodeName.start")
          : type === "end"
            ? t("workflows.editor.nodeName.end")
            : employee?.name ??
              t("workflows.editor.nodeName.default", {
                index: employeeCount + 1,
              }),
      position: freePosition(nodes),
      config: {
        ...defaultNodeConfig(),
        employeeId: employee?.id ?? null,
      },
    };
    setNodes((current) => [...current, node]);
    setSelectedNodeId(id);
    setSelectedNodeIds([id]);
    setSelectedEdgeId(null);
  };

  const patchNode = (
    id: string,
    patch: Partial<Pick<WorkflowNode, "name">>,
    configPatch?: Partial<WorkflowNode["config"]>,
  ) => {
    setNodes((current) =>
      current.map((node) =>
        node.id === id
          ? { ...node, ...patch, config: { ...node.config, ...configPatch } }
          : node,
      ),
    );
  };

  const deleteNode = (id: string) => {
    setNodes((current) => current.filter((node) => node.id !== id));
    setEdges((current) =>
      current.filter((edge) => edge.source !== id && edge.target !== id),
    );
    setSelectedNodeIds((current) => current.filter((item) => item !== id));
    setSelectedNodeId((current) => (current === id ? null : current));
  };

  /** 按入度分层做一次从左到右的自动排版 */
  const autoLayout = () => {
    const incoming = new Map<string, number>();
    nodes.forEach((node) => incoming.set(node.id, 0));
    edges.forEach((edge) =>
      incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1),
    );

    const levels = new Map<string, number>();
    const queue = nodes
      .filter((node) => (incoming.get(node.id) ?? 0) === 0)
      .map((node) => node.id);
    queue.forEach((id) => levels.set(id, 0));

    let guard = 0;
    while (queue.length > 0 && guard++ < 2000) {
      const id = queue.shift()!;
      const level = levels.get(id) ?? 0;
      edges
        .filter((edge) => edge.source === id)
        .forEach((edge) => {
          const next = Math.max(level + 1, levels.get(edge.target) ?? 0);
          levels.set(edge.target, next);
          if (!queue.includes(edge.target)) queue.push(edge.target);
        });
    }

    const byLevel = new Map<number, string[]>();
    nodes.forEach((node) => {
      const level = levels.get(node.id) ?? 0;
      byLevel.set(level, [...(byLevel.get(level) ?? []), node.id]);
    });

    setNodes((current) =>
      current.map((node) => {
        const level = levels.get(node.id) ?? 0;
        const row = (byLevel.get(level) ?? []).indexOf(node.id);
        return {
          ...node,
          position: {
            x: 120 + level * (WF_NODE_W + 96),
            y: 140 + row * ROW_H,
          },
        };
      }),
    );
    setFitRequest((value) => value + 1);
  };

  /** 写库但不决定是否退出编辑器；保存按钮与运行前自动保存共用 */
  const persist = useCallback(async (): Promise<Workflow | null> => {
    setSaving(true);
    setError(null);
    try {
      const updated = await ipc.updateWorkflow(workflow.id, {
        workspaceId,
        name: name.trim() || t("workflows.editor.unnamed"),
        description: workflow.description,
        graph: { nodes, edges },
      });
      if (!updated) {
        setError(t("workflows.editor.saveMissing"));
        return null;
      }
      setSavedSnapshot({
        name: normalizeWfName(name),
        workspaceId,
        nodes,
        edges,
      });
      return updated;
    } catch (err) {
      setError(errorMessage(err));
      return null;
    } finally {
      setSaving(false);
    }
  }, [workflow.id, workspaceId, workflow.description, name, nodes, edges]);

  const save = useCallback(async () => {
    const updated = await persist();
    // 保存留在编辑器：用户通常要连续调整多个节点，不应每保存一次就退出
    if (updated) {
      onDraftSaved(updated);
      // 允许保存草稿，但明确告知当前图还不能运行
      if (validation.issues.length > 0) {
        toast.success(
          t("workflows.editor.savedDraftIssues", {
            count: validation.issues.length,
          }),
          4000,
        );
      } else {
        toast.success(t("workflows.editor.saved"));
      }
    }
  }, [persist, onDraftSaved, validation.issues.length, t]);

  /*
   * 关窗保护：只登记，不拦截。
   * 是否真的退出由主进程弹原生确认框决定（见 main/lifecycle/unsaved.ts），
   * 渲染层不再注册 beforeunload —— 那会被 Electron 静默吞掉。
   */
  useUnsavedGuard({
    id: `workflow:${workflow.id}`,
    label: t("workflows.editor.unsavedLabel", {
      name: name.trim() || t("workflows.editor.unnamed"),
    }),
    dirty,
    save: async () => Boolean(await persist()),
    /*
     * 工作流页常驻挂载（见 App.tsx），切走侧栏只隐藏、不卸载，
     * 草稿还在，切页不需要确认；关窗仍会走协议提示。
     */
    blocksNavigation: false,
  });

  const back = async () => {
    if (dirty) {
      const confirmed = await confirmDialog({
        title: t("workflows.editor.discardTitle"),
        message: t("workflows.editor.discardMessage"),
        confirmLabel: t("workflows.editor.discardConfirm"),
        cancelLabel: t("workflows.editor.discardCancel"),
        tone: "danger",
      });
      if (!confirmed) return;
    }
    onBack();
  };

  // Ctrl/Cmd + S 保存；Ctrl/Cmd + Z 撤销；Ctrl/Cmd + Shift + Z / Y 重做
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === "s") {
        event.preventDefault();
        void save();
        return;
      }
      if (key === "z" || key === "y") {
        const tag = (document.activeElement?.tagName ?? "").toLowerCase();
        // 输入框里保留浏览器自己的文本撤销
        if (tag === "input" || tag === "textarea") return;
        event.preventDefault();
        if (key === "y" || event.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, undo, redo]);

  return (
    <Page>
        {/* 顶栏：返回 / 名称 / 保存 */}
        <header className="ui-glass relative z-10 flex h-[var(--c-layout-header)] shrink-0 items-center gap-3 border-b border-border px-4">
          <Button
            variant="ghost"
            size="sm"
            icon={<ArrowLeft className="h-4 w-4" />}
            onClick={back}
            title={t("workflows.editor.backTitle")}
          >
            {t("workflows.editor.back")}
          </Button>

          <span className="h-5 w-px shrink-0 bg-border" />

          {/* 名称与状态徽标成组，徽标紧跟名称，不随剩余空间漂移 */}
          <div className="relative flex min-w-0 shrink-0 items-center gap-2">
            {/* 用同字号的隐藏文本量出真实宽度；输入框再按这个宽度收缩 */}
            <span
              ref={nameMeasureRef}
              aria-hidden
              className="ui-type-title pointer-events-none invisible absolute whitespace-pre"
            >
              {name || t("workflows.editor.unnamed")}
            </span>

            <input
              value={name}
              onChange={(event) => {
                setName(event.target.value);
              }}
              placeholder={t("workflows.editor.unnamed")}
              style={{ width: nameWidth }}
              className="ui-type-title min-w-0 bg-transparent text-text outline-none placeholder:text-text-muted"
            />

            {dirty && (
              <span
                title={t("workflows.editor.unsavedTitle")}
                className="inline-flex shrink-0 items-center gap-1.5 ui-type-sub text-accent"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                {t("workflows.editor.unsavedBadge")}
              </span>
            )}
          </div>

          {workspaces.length > 0 ? (
            <Select
              value={
                workspaces.some((item) => item.id === workspaceId)
                  ? workspaceId
                  : ""
              }
              onChange={(next) => {
                setWorkspaceId(next);
              }}
              title={t("workflows.editor.workspaceSelectTitle")}
              className="ui-ring h-8 shrink-0 rounded-lg bg-input-bg px-2.5 ui-type-note text-text transition-colors focus:border-input-border-focus"
              options={[
                {
                  value: "",
                  label: t("workflows.editor.workspaceUnassignedSelect"),
                },
                ...workspaces.map((item) => ({
                  value: item.id,
                  label: item.name,
                })),
              ]}
            />
          ) : (
            <span className="shrink-0 ui-type-note text-error">
              {t("workflows.editor.workspaceUnassignedNoWorkspace")}
            </span>
          )}

          <div className="min-w-0 flex-1" />

          {error && (
            <span className="truncate ui-type-note text-error" title={error}>
              {error}
            </span>
          )}

          <Button
            variant="ghost"
            size="sm"
            className="shrink-0 rounded-full text-text-muted"
            icon={<Undo2 className="h-4 w-4" />}
            onClick={undo}
            disabled={!canUndo}
            title={t("workflows.editor.undoTitle")}
            aria-label={t("workflows.editor.undo")}
          />
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0 rounded-full text-text-muted"
            icon={<Redo2 className="h-4 w-4" />}
            onClick={redo}
            disabled={!canRedo}
            title={t("workflows.editor.redoTitle")}
            aria-label={t("workflows.editor.redo")}
          />

          <Button
            variant="ghost"
            size="sm"
            className="shrink-0 rounded-full"
            icon={<LayoutGrid className="h-4 w-4" />}
            onClick={autoLayout}
            title={t("workflows.editor.autoLayoutTitle")}
          >
            {t("workflows.editor.autoLayout")}
          </Button>

          <Button
            variant="ghost"
            size="sm"
            className="shrink-0 rounded-full"
            loading={saving}
            icon={<Save className="h-4 w-4" />}
            onClick={() => void save()}
          >
            {t("common.save")}
          </Button>

        </header>

        <div className="relative flex min-h-0 flex-1">
          {/* 左侧：节点面板 + 数字员工 */}
          <aside className="flex w-[280px] shrink-0 flex-col border-r border-border bg-[var(--c-panel-bg)]">
            <div className="p-4">
              <p className="mb-3 px-1 ui-type-note font-medium text-text-muted">
                {t("workflows.editor.nodesSection")}
              </p>
              <div className="space-y-2">
                <PaletteItem
                  icon={<Play className="h-4 w-4" />}
                  title={t("workflows.editor.palette.startTitle")}
                  description={t("workflows.editor.palette.startDesc")}
                  onClick={() => addNode("start")}
                />
                <PaletteItem
                  icon={<Flag className="h-4 w-4" />}
                  title={t("workflows.editor.palette.endTitle")}
                  description={t("workflows.editor.palette.endDesc")}
                  onClick={() => addNode("end")}
                />
                <PaletteItem
                  icon={<Bot className="h-4 w-4" />}
                  title={t("workflows.editor.palette.nodeTitle")}
                  description={t("workflows.editor.palette.nodeDesc")}
                  onClick={() => addNode("employee")}
                />
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col border-t border-border">
              <div className="flex items-center justify-between px-4 pb-2 pt-4">
                <p className="ui-type-note font-medium text-text-muted">
                  {t("workflows.editor.employeesSection")}
                </p>
                <span className="ui-type-sub tabular-nums text-text-muted">
                  {employees.length}
                </span>
              </div>
              <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
                {employees.length === 0 ? (
                  <p className="px-1.5 py-2 ui-type-note text-text-muted">
                    {t("workflows.editor.noEmployees")}
                  </p>
                ) : (
                  employees.map((employee) => (
                    <button
                      key={employee.id}
                      type="button"
                      onClick={() => addNode("employee", employee)}
                      title={t("workflows.editor.addEmployeeNode", {
                        name: employee.name,
                      })}
                      className="group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-surface-hover active:scale-[0.99]"
                    >
                      <EmployeeAvatar employee={employee} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate ui-type-item text-text">
                          {employee.name}
                        </span>
                        <span className="block truncate ui-type-note text-text-muted">
                          {employee.role || t("workflows.editor.noRole")}
                        </span>
                      </span>
                      <Plus className="h-4 w-4 shrink-0 text-text-muted opacity-0 transition-opacity group-hover:opacity-100" />
                    </button>
                  ))
                )}
              </div>
            </div>
          </aside>

          {/* 右侧：画布 + 节点配置浮层 */}
          <div className="relative flex min-w-0 flex-1 flex-col">
            <ValidationBanner
              issues={validation.issues}
              warnings={validation.warnings}
              locateIssue={locateIssue}
              onLocate={focusNodeFromIssue}
            />

            <div className="relative min-h-0 flex-1">
              <WorkflowCanvas
                nodes={nodes}
                edges={edges}
                employees={employees}
                selectedNodeId={selectedNodeId}
                selectedNodeIds={selectedNodeIds}
                selectedEdgeId={selectedEdgeId}
                onChange={handleChange}
                onSelectNode={(id, additive) => {
                  selectNode(id, additive);
                  if (id) setSelectedEdgeId(null);
                }}
                onSelectNodes={(ids) => {
                  setSelectedNodeIds(ids);
                  setSelectedNodeId(ids[ids.length - 1] ?? null);
                  setSelectedEdgeId(null);
                }}
                onSelectEdge={(id) => {
                  setSelectedEdgeId(id);
                  if (id) {
                    setSelectedNodeId(null);
                    setSelectedNodeIds([]);
                  }
                }}
                fitRequest={fitRequest}
                centerOnNode={centerOnNode}
                nodeIssues={nodeIssues}
              />

              {selectedNode && (
                <NodeInspector
                  node={selectedNode}
                  employees={employees}
                  onPatch={patchNode}
                  onDelete={deleteNode}
                  onClose={() => {
                    // 同时清空多选集合：否则配置面板关闭后仍有一批“看不见的选中节点”，
                    // 按 Delete 会把它们一起删掉
                    setSelectedNodeId(null);
                    setSelectedNodeIds([]);
                  }}
                />
              )}
            </div>
          </div>
        </div>
    </Page>
  );
}

// ============================================================================
// 左侧节点面板项
// ============================================================================

function PaletteItem({
  icon,
  title,
  description,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full items-center gap-3 rounded-lg border border-border bg-surface-2/40 px-3 py-2 text-left transition-colors hover:border-border-strong hover:bg-surface-2"
    >
      <span className="grid h-8 w-8 shrink-0 place-items-center text-text-muted">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block ui-type-item font-medium text-text">{title}</span>
        <span className="block truncate ui-type-note text-text-muted">
          {description}
        </span>
      </span>
      <Plus className="h-4 w-4 shrink-0 text-text-muted opacity-0 transition-opacity group-hover:opacity-100" />
    </button>
  );
}

// ============================================================================
// 节点配置浮层
// ============================================================================

function NodeInspector({
  node,
  employees,
  onPatch,
  onDelete,
  onClose,
}: {
  node: WorkflowNode;
  employees: DigitalEmployee[];
  onPatch: (
    id: string,
    patch: Partial<Pick<WorkflowNode, "name">>,
    configPatch?: Partial<WorkflowNode["config"]>,
  ) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const employee = employees.find((item) => item.id === node.config.employeeId);
  const typeLabel =
    node.type === "start"
      ? t("workflows.editor.inspector.typeStart")
      : node.type === "end"
        ? t("workflows.editor.inspector.typeEnd")
        : employee
          ? t("workflows.editor.inspector.typeEmployee")
          : t("workflows.editor.inspector.typeExecute");
  /** 执行人下拉的本地过滤词：员工较多时直接在 Select 上方筛选 */
  const [employeeQuery, setEmployeeQuery] = useState("");
  useEffect(() => {
    setEmployeeQuery("");
  }, [node.id]);
  const query = employeeQuery.trim().toLowerCase();
  const matchEmployee = (name: string, role: string, id: string) =>
    !query ||
    name.toLowerCase().includes(query) ||
    role.toLowerCase().includes(query) ||
    id === node.config.employeeId;
  const showDefaultOption = matchEmployee(
    DEFAULT_ASSISTANT.name,
    DEFAULT_ASSISTANT.detail,
    "",
  );
  const employeeOptions = [
    ...(showDefaultOption
      ? [
          {
            value: "",
            label: DEFAULT_ASSISTANT.name,
            description: DEFAULT_ASSISTANT.detail,
            icon: (
              <img
                src={claudeAvatarUrl}
                alt=""
                width={18}
                height={18}
                draggable={false}
                className="rounded-full object-cover"
              />
            ),
          },
        ]
      : []),
    ...employees
      .filter((item) =>
        matchEmployee(
          item.name,
          item.role ||
            (item.enabled
              ? t("workflows.editor.inspector.roleEmployee")
              : t("workflows.editor.inspector.roleDisabled")),
          item.id,
        ),
      )
      .map((item) => ({
        value: item.id,
        label: item.name,
        description:
          item.role ||
          (item.enabled
            ? t("workflows.editor.inspector.roleEmployee")
            : t("workflows.editor.inspector.roleDisabled")),
        icon: <EmployeeAvatar employee={item} size={18} />,
      })),
  ];
  const taskDetailEmpty = node.config.taskDetail.trim() === "";

  return (
    <aside
      // 浮层永远盖在画布之上；阻止指针事件外流，避免任何画布手势误触
      onPointerDown={(event) => event.stopPropagation()}
      style={{ maxHeight: "calc(100% - 32px)" }}
      className="ui-glass-strong ui-ring ui-panel-in absolute right-4 top-4 z-30 flex w-side-panel flex-col overflow-y-auto rounded-xl p-4"
    >
      <div className="mb-4 flex items-center gap-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center text-text-muted">
          {node.type === "start" ? (
            <Play className="h-4 w-4" />
          ) : node.type === "end" ? (
            <Flag className="h-4 w-4" />
          ) : (
            <Bot className="h-4 w-4" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate ui-type-item font-medium text-text">
            {typeLabel}
          </p>
          <p className="truncate ui-type-note text-text-muted">
            {node.name || t("workflows.editor.inspector.unnamedNode")}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          title={t("workflows.editor.inspector.collapse")}
          className="rounded-lg p-1.5 text-text-muted transition-colors hover:bg-surface-hover hover:text-text active:scale-95"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <label className={LABEL_CLASS}>
        {t("workflows.editor.inspector.nodeName")}
      </label>
      <input
        value={node.name}
        onChange={(event) => onPatch(node.id, { name: event.target.value })}
        className={INPUT_CLASS}
      />

      {node.type === "employee" ? (
        <>
          <div className="mt-4 border-t border-border pt-4">
            <label className={LABEL_CLASS}>
              {t("workflows.editor.inspector.executor")}
            </label>
            {employees.length > 3 && (
              <input
                value={employeeQuery}
                onChange={(event) => setEmployeeQuery(event.target.value)}
                placeholder={t("workflows.editor.inspector.searchExecutorPlaceholder")}
                aria-label={t("workflows.editor.inspector.searchExecutor")}
                className={`${INPUT_CLASS} mb-2`}
              />
            )}
            <Select
              value={node.config.employeeId ?? ""}
              onChange={(next) =>
                onPatch(node.id, {}, { employeeId: next || null })
              }
              className={INPUT_CLASS}
              options={employeeOptions}
              placeholder={
                employeeOptions.length === 0
                  ? t("workflows.editor.inspector.noMatchingExecutor")
                  : t("workflows.editor.inspector.selectExecutor")
              }
            />

            {node.config.employeeId && !employee && (
              <p className="mt-2 rounded-lg bg-error-bg px-3 py-2 ui-type-note text-error">
                {t("workflows.editor.inspector.employeeMissing")}
              </p>
            )}
            {employee && !employee.enabled && (
              <p className="mt-2 rounded-lg bg-error-bg px-3 py-2 ui-type-note text-error">
                {t("workflows.editor.inspector.employeeDisabled", {
                  name: employee.name,
                })}
              </p>
            )}
            {!node.config.employeeId && (
              <p className="mt-2 ui-type-note text-text-muted">
                {t("workflows.editor.inspector.genericAssistantHint")}
              </p>
            )}
          </div>

          <div className="mt-4 border-t border-border pt-4">
            <label className={SECTION_TITLE_CLASS} htmlFor={`task-detail-${node.id}`}>
              {t("workflows.editor.inspector.taskDetail")}
              <span className="ml-0.5 text-error">*</span>
            </label>
            <textarea
              id={`task-detail-${node.id}`}
              value={node.config.taskDetail}
              aria-invalid={taskDetailEmpty ? true : undefined}
              onChange={(event) =>
                onPatch(node.id, {}, { taskDetail: event.target.value })
              }
              rows={6}
              placeholder={t("workflows.editor.inspector.taskDetailPlaceholder")}
              className={`${INPUT_CLASS} resize-none cursor-text ${
                taskDetailEmpty ? "border-error" : ""
              }`}
            />
            {taskDetailEmpty && (
              <p className="mt-1.5 ui-type-note text-error">
                {t("workflows.editor.inspector.taskDetailEmpty")}
              </p>
            )}
            <p className="mt-2 ui-type-note text-text-muted">
              {t("workflows.editor.inspector.taskDetailHelp")}
            </p>
          </div>

          {/* 失败策略：节点失败后的走向 */}
          <div className="mt-4 border-t border-border pt-4">
            <p className={SECTION_TITLE_CLASS}>
              {t("workflows.editor.inspector.failureStrategy")}
            </p>
            <Segmented
              value={node.config.failureStrategy}
              options={FAILURE_OPTIONS.map((item) => ({
                value: item.value,
                label: t(item.labelKey),
                icon: item.icon,
              }))}
              onChange={(value) =>
                onPatch(node.id, {}, { failureStrategy: value })
              }
            />
            <p className="mt-2 ui-type-note text-text-muted">
              {
                t(
                  FAILURE_OPTIONS.find(
                    (item) => item.value === node.config.failureStrategy,
                  )?.hintKey ?? "workflows.editor.failure.stop.hint",
                )
              }
            </p>

            {node.config.failureStrategy === "retry" && (
              <div className="mt-3 flex items-start justify-between gap-2 rounded-lg bg-surface-hover/60 px-3 py-2">
                <label
                  htmlFor={`retries-${node.id}`}
                  className="pt-1.5 ui-type-note text-text-secondary"
                >
                  {t("workflows.editor.inspector.maxRetries")}
                </label>
                <IntegerField
                  id={`retries-${node.id}`}
                  value={node.config.maxRetries}
                  min={1}
                  max={5}
                  suffix={t("workflows.editor.inspector.retriesUnit")}
                  onChange={(next) => onPatch(node.id, {}, { maxRetries: next })}
                />
              </div>
            )}
          </div>

          {/* 审核门禁：执行完成后是否需要人工确认产物 */}
          <div className="mt-4 border-t border-border pt-4">
            <p className={SECTION_TITLE_CLASS}>
              {t("workflows.editor.inspector.reviewGate")}
            </p>
            <Segmented
              value={node.config.reviewMode}
              options={REVIEW_OPTIONS.map((item) => ({
                value: item.value,
                label: t(item.labelKey),
                icon: item.icon,
              }))}
              onChange={(value) => onPatch(node.id, {}, { reviewMode: value })}
            />
            <p className="mt-2 ui-type-note text-text-muted">
              {
                t(
                  REVIEW_OPTIONS.find(
                    (item) => item.value === node.config.reviewMode,
                  )?.hintKey ?? "workflows.editor.review.auto.hint",
                )
              }
            </p>

            {node.config.reviewMode === "manual" && (
              <div className="mt-3 flex items-start justify-between gap-2 rounded-lg bg-surface-hover/60 px-3 py-2">
                <label
                  htmlFor={`revisions-${node.id}`}
                  className="pt-1.5 ui-type-note text-text-secondary"
                >
                  {t("workflows.editor.inspector.maxRevisions")}
                </label>
                <IntegerField
                  id={`revisions-${node.id}`}
                  value={node.config.maxRevisions ?? 1}
                  min={0}
                  max={3}
                  suffix={t("workflows.editor.inspector.revisionsUnit")}
                  onChange={(next) =>
                    onPatch(node.id, {}, { maxRevisions: next })
                  }
                />
              </div>
            )}
          </div>
        </>
      ) : (
        <p className="mt-4 rounded-lg bg-surface-hover/60 px-3 py-2.5 ui-type-note text-text-muted">
          {t("workflows.editor.inspector.startEndNote")}
        </p>
      )}

      <button
        type="button"
        onClick={() => onDelete(node.id)}
        className="mt-4 flex items-center justify-center gap-2 rounded-lg border border-error/25 bg-error-bg px-3 py-2 ui-type-body font-medium text-error transition-colors hover:bg-error/10 active:scale-[0.99]"
      >
        <Trash2 className="h-4 w-4" />
        {t("workflows.editor.inspector.deleteNode")}
      </button>
    </aside>
  );
}

// ============================================================================
// 整数输入：越界 / 非整数就地提示，不静默钳制
// ============================================================================

function IntegerField({
  id,
  value,
  min,
  max,
  suffix,
  onChange,
}: {
  id: string;
  value: number;
  min: number;
  max: number;
  suffix: string;
  onChange: (value: number) => void;
}) {
  const t = useT();
  const [text, setText] = useState(String(value));
  const [error, setError] = useState<string | null>(null);

  // 外部值变化（撤销 / 切换节点）时同步输入框
  useEffect(() => {
    setText(String(value));
    setError(null);
  }, [value]);

  const handleChange = (raw: string) => {
    setText(raw);
    if (raw.trim() === "") {
      setError(t("workflows.editor.integer.rangeInt", { min, max }));
      return;
    }
    const num = Number(raw);
    if (!Number.isFinite(num) || !Number.isInteger(num)) {
      setError(t("workflows.editor.integer.integer"));
      return;
    }
    if (num < min || num > max) {
      setError(t("workflows.editor.integer.outOfRange", { min, max }));
      return;
    }
    setError(null);
    onChange(num);
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-1.5">
        <input
          id={id}
          type="number"
          min={min}
          max={max}
          value={text}
          aria-invalid={error ? true : undefined}
          onChange={(event) => handleChange(event.target.value)}
          className={`${COMPACT_INPUT_CLASS} w-16 shrink-0 ${
            error ? "border-error" : ""
          }`}
        />
        <span className="ui-type-note text-text-muted">{suffix}</span>
      </div>
      {error && (
        <span className="ui-type-sub text-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

// ============================================================================
// 分段选择器（策略 / 门禁共用）
// ============================================================================

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: ReadonlyArray<{ value: T; label: string; icon: LucideIcon }>;
  onChange: (value: T) => void;
}) {
  return (
    <div
      className="grid gap-1 rounded-xl bg-surface-hover p-1"
      style={{
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
      }}
    >
      {options.map((option) => {
        const Icon = option.icon;
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={active}
            className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-2 ui-type-body font-medium transition-colors ${
              active
                ? "bg-surface text-text"
                : "text-text-muted hover:bg-surface/60 hover:text-text"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

// ============================================================================
// 校验提示条
// ============================================================================

function ValidationBanner({
  issues,
  warnings,
  locateIssue,
  onLocate,
}: {
  issues: string[];
  warnings: string[];
  locateIssue?: (issue: string) => string | null;
  onLocate?: (nodeId: string) => void;
}) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  if (issues.length === 0 && warnings.length === 0) return null;

  const hasErrors = issues.length > 0;
  return (
    <section
      className={`shrink-0 border-b border-border px-4 py-2 ${
        hasErrors ? "bg-error-bg" : "bg-surface-2/40"
      }`}
    >
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        className="flex w-full items-center gap-2 text-left"
      >
        {hasErrors ? (
          <AlertTriangle className="h-4 w-4 shrink-0 text-error" />
        ) : (
          <Info className="h-4 w-4 shrink-0 text-text-muted" />
        )}
        <span
          className={`min-w-0 flex-1 truncate ui-type-label ${
            hasErrors ? "text-error" : "text-text-secondary"
          }`}
        >
          {hasErrors
            ? t("workflows.editor.validation.issues", { count: issues.length })
            : t("workflows.editor.validation.warnings", {
                count: warnings.length,
              })}
          {hasErrors && warnings.length > 0
            ? t("workflows.editor.validation.extraWarnings", {
                count: warnings.length,
              })
            : ""}
        </span>
        <span className="shrink-0 ui-type-sub text-text-muted">
          {expanded
            ? t("workflows.editor.validation.collapse")
            : t("workflows.editor.validation.expand")}
        </span>
      </button>

      {expanded && (
        <ul className="mt-2 max-h-40 list-disc space-y-1 overflow-y-auto pl-9 ui-type-note">
          {issues.map((issue, index) => {
            const targetId = locateIssue?.(issue) ?? null;
            return (
              <li key={`issue-${index}`} className="text-error">
                {targetId && onLocate ? (
                  <button
                    type="button"
                    onClick={() => onLocate(targetId)}
                    title={t("workflows.editor.validation.locateTitle")}
                    className="text-left underline decoration-dotted underline-offset-2 hover:decoration-solid"
                  >
                    {issue}
                    <span className="ml-1.5 shrink-0 ui-type-sub opacity-80">
                      {t("workflows.editor.validation.locate")}
                    </span>
                  </button>
                ) : (
                  issue
                )}
              </li>
            );
          })}
          {warnings.map((warning, index) => {
            const targetId = locateIssue?.(warning) ?? null;
            return (
              <li key={`warning-${index}`} className="text-text-muted">
                {targetId && onLocate ? (
                  <button
                    type="button"
                    onClick={() => onLocate(targetId)}
                    title={t("workflows.editor.validation.locateTitle")}
                    className="text-left underline decoration-dotted underline-offset-2 hover:decoration-solid"
                  >
                    {warning}
                  </button>
                ) : (
                  warning
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
