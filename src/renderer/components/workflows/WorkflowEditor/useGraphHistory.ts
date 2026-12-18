import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { WorkflowEdge, WorkflowNode } from "@shared/types";
import type { GraphSnapshot } from "./utils";

/**
 * 画布历史（撤销 / 重做）：变更停止 350ms 后记一次历史，拖拽过程不会产生几十个撤销点。
 */
function useGraphHistory(
  nodes: WorkflowNode[],
  edges: WorkflowEdge[],
  setNodes: Dispatch<SetStateAction<WorkflowNode[]>>,
  setEdges: Dispatch<SetStateAction<WorkflowEdge[]>>,
) {
  const undoStack = useRef<GraphSnapshot[]>([]);
  const redoStack = useRef<GraphSnapshot[]>([]);
  const lastCommitted = useRef<GraphSnapshot>({ nodes, edges });
  const historyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const skipCommit = useRef(false);
  const [, setHistoryVersion] = useState(0);
  /** 撤销 / 重做按钮可用态与快捷键保持一致：有未提交改动时也可撤销 */
  const canUndo =
    undoStack.current.length > 0 ||
    lastCommitted.current.nodes !== nodes ||
    lastCommitted.current.edges !== edges;
  const canRedo =
    historyTimer.current === null && redoStack.current.length > 0;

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
  }, [nodes, edges, setNodes, setEdges]);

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
  }, [nodes, edges, setNodes, setEdges]);

  return { canUndo, canRedo, undo, redo };
}

export { useGraphHistory };
