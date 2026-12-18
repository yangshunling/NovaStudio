import type { WorkflowEdge, WorkflowNode } from "@shared/types";
import { t as translateNow } from "../../../i18n";
import { WF_NODE_W } from "../WorkflowCanvas";
import { COL_W, ROW_H } from "./constants";

interface GraphSnapshot {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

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

/** 按入度分层做一次从左到右的自动排版 */
function autoLayoutNodes(
  nodes: WorkflowNode[],
  edges: WorkflowEdge[],
  current: WorkflowNode[],
): WorkflowNode[] {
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

  return current.map((node) => {
    const level = levels.get(node.id) ?? 0;
    const row = (byLevel.get(level) ?? []).indexOf(node.id);
    return {
      ...node,
      position: {
        x: 120 + level * (WF_NODE_W + 96),
        y: 140 + row * ROW_H,
      },
    };
  });
}

export type { GraphSnapshot, SavedSnapshot };
export { freePosition, normalizeWfName, graphKey, autoLayoutNodes };
