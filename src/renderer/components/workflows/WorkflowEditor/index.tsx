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
} from "react";
import { ipc } from "../../../lib/ipc";
import { newId } from "../../../lib/utils";
import { toast } from "../../../stores/toast";
import { confirmDialog } from "../../../stores/confirm";
import { useChatStore } from "../../../stores/chat";
import { useUnsavedGuard } from "../../../lib/unsaved-guard";
import { Page } from "../../ui/Page";
import { defaultNodeConfig } from "../defaults";
import type {
  DigitalEmployee,
  Project,
  Workflow,
  WorkflowEdge,
  WorkflowNode,
  WorkflowNodeType,
} from "@shared/types";
import { clamp } from "@shared/math";
import { errorMessage } from "@shared/error";
import { useT } from "../../../i18n";
import { useAppSettingsStore } from "../../../hooks/useAppSettings";
import { freePosition, graphKey, normalizeWfName, autoLayoutNodes } from "./utils";
import type { SavedSnapshot } from "./utils";
import { EditorHeader } from "./EditorHeader";
import { EditorSidebar } from "./EditorSidebar";
import { EditorCanvasPane } from "./EditorCanvasPane";
import { useGraphHistory } from "./useGraphHistory";
import { useGraphValidation } from "./useGraphValidation";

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
  const { canUndo, canRedo, undo, redo } = useGraphHistory(
    nodes,
    edges,
    setNodes,
    setEdges,
  );
  const [saving, setSaving] = useState(false);
  /** 同步防重入：双击保存 / 保存中按 Ctrl+S 不再并发写库 */
  const savingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [fitRequest, setFitRequest] = useState(0);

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

  const { validation, nodeIssues, locateIssue } = useGraphValidation(
    nodes,
    edges,
    employees,
    locale,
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
    setNodes((current) => autoLayoutNodes(nodes, edges, current));
    setFitRequest((value) => value + 1);
  };

  /** 写库但不决定是否退出编辑器；保存按钮与运行前自动保存共用 */
  const persist = useCallback(async (): Promise<Workflow | null> => {
    if (savingRef.current) return null;
    savingRef.current = true;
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
      savingRef.current = false;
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
      // 工作流页常驻挂载、切页只隐藏：隐藏时不能抢其它页面的 Ctrl+S / Ctrl+Z
      if (useChatStore.getState().viewMode !== "workflow") return;
      if (document.querySelector('[role="dialog"]')) return;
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
        <EditorHeader
          name={name}
          onNameChange={setName}
          nameMeasureRef={nameMeasureRef}
          nameWidth={nameWidth}
          dirty={dirty}
          workspaces={workspaces}
          workspaceId={workspaceId}
          onWorkspaceChange={setWorkspaceId}
          error={error}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={undo}
          onRedo={redo}
          onAutoLayout={autoLayout}
          saving={saving}
          onSave={() => void save()}
          onBack={back}
        />

        <div className="relative flex min-h-0 flex-1">
          {/* 左侧：节点面板 + 数字员工 */}
          <EditorSidebar employees={employees} onAddNode={addNode} />

          {/* 右侧：画布 + 节点配置浮层 */}
          <EditorCanvasPane
            nodes={nodes}
            edges={edges}
            employees={employees}
            selectedNodeId={selectedNodeId}
            selectedNodeIds={selectedNodeIds}
            selectedEdgeId={selectedEdgeId}
            centerOnNode={centerOnNode}
            fitRequest={fitRequest}
            nodeIssues={nodeIssues}
            validation={validation}
            locateIssue={locateIssue}
            onFocusNode={focusNodeFromIssue}
            onSelectNode={selectNode}
            onSelectNodes={(ids) => {
              setSelectedNodeIds(ids);
              setSelectedNodeId(ids[ids.length - 1] ?? null);
            }}
            onSelectEdge={(id) => {
              setSelectedEdgeId(id);
              if (id) {
                setSelectedNodeId(null);
                setSelectedNodeIds([]);
              }
            }}
            onChange={handleChange}
            selectedNode={selectedNode}
            onPatchNode={patchNode}
            onDeleteNode={deleteNode}
            onClearSelection={() => {
              // 同时清空多选集合：否则配置面板关闭后仍有一批“看不见的选中节点”，
              // 按 Delete 会把它们一起删掉
              setSelectedNodeId(null);
              setSelectedNodeIds([]);
            }}
          />
        </div>
    </Page>
  );
}
