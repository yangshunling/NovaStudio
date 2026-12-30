import type { WorkflowEdge, WorkflowNode } from "@shared/types";
import { buildAdjacency } from "@shared/workflow-graph";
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
): WorkflowNode[] {
  const outgoing = buildAdjacency({ nodes, edges });
  const indegree = new Map<string, number>();
  nodes.forEach((node) => indegree.set(node.id, 0));
  edges.forEach((edge) => {
    if (indegree.has(edge.target)) {
      indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
    }
  });

  const levels = new Map<string, number>();
  const queue = nodes
    .filter((node) => (indegree.get(node.id) ?? 0) === 0)
    .map((node) => node.id);
  queue.forEach((id) => levels.set(id, 0));

  // Kahn 拓扑分层：节点在全部前驱出队后才入队，保证层级取到最大前驱层级 +1
  const pending = new Map(indegree);
  let guard = 0;
  while (queue.length > 0 && guard++ < 2000) {
    const id = queue.shift()!;
    const level = levels.get(id) ?? 0;
    for (const next of outgoing.get(id) ?? []) {
      levels.set(next, Math.max(level + 1, levels.get(next) ?? 0));
      const remaining = (pending.get(next) ?? 1) - 1;
      pending.set(next, remaining);
      if (remaining === 0) queue.push(next);
    }
  }

  const byLevel = new Map<number, string[]>();
  nodes.forEach((node) => {
    const level = levels.get(node.id) ?? 0;
    const list = byLevel.get(level);
    if (list) list.push(node.id);
    else byLevel.set(level, [node.id]);
  });

  return nodes.map((node) => {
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
