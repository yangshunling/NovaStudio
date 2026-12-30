/**
 * 工作流图校验与拓扑排序（主进程与渲染进程共用）
 *
 * 设计约定：
 * - 校验失败直接抛出 GraphValidationError，调用方一次拿到全部问题；
 * - 校验结果是结构化 GraphIssue（i18n key + 参数 + 关联节点 id），
 *   展示文案由调用方按当前语言格式化，不在共享层固化文本；
 * - 执行引擎按 DAG 并行调度（并发上限 MAX_PARALLEL_NODES），
 *   汇合语义为 AND；分支会同时执行，不是串行 —— 这一点以 warnings
 *   的形式明确告诉用户，避免画布预期与运行结果不一致；
 * - 错误是「不能运行」的问题，警告是「能运行但可能不符合预期」的问题。
 */

import type { DigitalEmployee, WorkflowGraph, WorkflowNode } from "./types";
import {
  MAX_RETRIES_MAX,
  MAX_RETRIES_MIN,
  MAX_REVISIONS_MAX,
  MAX_REVISIONS_MIN,
} from "./workflow-config.ts";
import {
  translate,
  type Locale,
  type TranslationKey,
} from "./i18n/index.ts";

/** 一条结构化的图校验问题 / 警告 */
export interface GraphIssue {
  /** 文案 key（由调用方按当前语言翻译） */
  key: TranslationKey;
  /** 文案插值参数 */
  params?: Record<string, string | number>;
  /** 关联的节点 id；用于画布高亮与「定位到节点」 */
  nodeId?: string;
}

interface ValidatedGraph {
  /** 执行节点（不含开始 / 结束），已按拓扑序排列 */
  order: WorkflowNode[];
  /** nodeId → 直接前驱 nodeId 列表（仅执行节点） */
  predecessors: Map<string, string[]>;
  /** 不阻断运行、但需要提示用户的问题 */
  warnings: GraphIssue[];
}

export class GraphValidationError extends Error {
  readonly issues: GraphIssue[];
  readonly warnings: GraphIssue[];

  constructor(
    issues: GraphIssue[],
    warnings: GraphIssue[] = [],
    locale: Locale = "zh-CN",
  ) {
    super(formatGraphIssues(issues, locale).join("\n"));
    this.name = "GraphValidationError";
    this.issues = issues;
    this.warnings = warnings;
  }
}

/** 按语言格式化单条校验问题 */
export function formatGraphIssue(
  issue: GraphIssue,
  locale: Locale = "zh-CN",
): string {
  return translate(locale, issue.key, issue.params);
}

/** 按语言格式化一组校验问题 */
export function formatGraphIssues(
  issues: readonly GraphIssue[],
  locale: Locale = "zh-CN",
): string[] {
  return issues.map((issue) => formatGraphIssue(issue, locale));
}

/** 去掉完全相同的结构化问题（key + params + nodeId） */
function dedupeIssues(issues: GraphIssue[]): GraphIssue[] {
  const seen = new Set<string>();
  const out: GraphIssue[] = [];
  for (const issue of issues) {
    const key = `${issue.key}\u0000${issue.nodeId ?? ""}\u0000${JSON.stringify(
      issue.params ?? {},
    )}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(issue);
  }
  return out;
}

/** 从一组起点沿邻接表做 BFS，返回可达集合 */
function collectReachable(
  startIds: Iterable<string>,
  adjacency: Map<string, string[]>,
): Set<string> {
  const seen = new Set<string>();
  const stack = [...startIds];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const next of adjacency.get(id) ?? []) stack.push(next);
  }
  return seen;
}

/** 构建邻接表：source → 直接后继 id 列表 */
export function buildAdjacency(graph: WorkflowGraph): Map<string, string[]> {
  const outgoing = new Map<string, string[]>();
  for (const node of graph.nodes) outgoing.set(node.id, []);
  for (const edge of graph.edges) {
    outgoing.get(edge.source)?.push(edge.target);
  }
  return outgoing;
}

/** 收集从给定起点出发的可达节点集合（包含起点自身） */
export function collectDescendants(
  graph: WorkflowGraph,
  startIds: Iterable<string>,
): Set<string> {
  const outgoing = buildAdjacency(graph);
  return collectReachable(startIds, outgoing);
}

/** 画布连线被拒绝的结构性原因（文案由调用方按语言映射） */
export type EdgeBlockReason =
  | "self"
  | "missing"
  | "startIncoming"
  | "endOutgoing"
  | "duplicate"
  | "cycle";

/**
 * 判断能否新增 source → target 连线；允许返回 null。
 * 与运行时校验共享同一套图规则，画布与执行引擎不会再各写一份。
 */
export function edgeBlockReason(
  graph: WorkflowGraph,
  sourceId: string,
  targetId: string,
  excludeEdgeId?: string,
): EdgeBlockReason | null {
  if (sourceId === targetId) return "self";
  const source = graph.nodes.find((node) => node.id === sourceId);
  const target = graph.nodes.find((node) => node.id === targetId);
  if (!source || !target) return "missing";
  if (target.type === "start") return "startIncoming";
  if (source.type === "end") return "endOutgoing";
  if (
    graph.edges.some(
      (edge) =>
        edge.id !== excludeEdgeId &&
        edge.source === sourceId &&
        edge.target === targetId,
    )
  ) {
    return "duplicate";
  }
  // 成环检测：若 target 已能沿现有边走到 source，再加 source → target 会成环
  const outgoing = new Map<string, string[]>();
  for (const edge of graph.edges) {
    if (edge.id === excludeEdgeId) continue;
    const list = outgoing.get(edge.source);
    if (list) list.push(edge.target);
    else outgoing.set(edge.source, [edge.target]);
  }
  if (collectReachable([targetId], outgoing).has(sourceId)) return "cycle";
  return null;
}

export function validateGraph(
  graph: WorkflowGraph,
  employees: Map<string, DigitalEmployee>,
  locale: Locale = "zh-CN",
): ValidatedGraph {
  const issues: GraphIssue[] = [];
  const warnings: GraphIssue[] = [];

  // ---- 节点 id 唯一性 ----
  const byId = new Map<string, WorkflowNode>();
  for (const node of graph.nodes) {
    if (byId.has(node.id)) {
      issues.push({
        key: "workflows.graph.duplicateNodeId",
        params: { id: node.id },
        nodeId: node.id,
      });
    } else byId.set(node.id, node);
  }

  // ---- 连线：端点、自连、重复、起止节点方向 ----
  const edgeIds = new Set<string>();
  const pairs = new Set<string>();
  for (const edge of graph.edges) {
    if (edgeIds.has(edge.id)) {
      issues.push({
        key: "workflows.graph.duplicateEdgeId",
        params: { id: edge.id },
      });
    }
    edgeIds.add(edge.id);

    const source = byId.get(edge.source);
    const target = byId.get(edge.target);
    if (!source || !target) {
      issues.push({
        key: "workflows.graph.edgeMissingNode",
        params: { id: edge.id },
      });
      continue;
    }
    if (edge.source === edge.target) {
      issues.push({
        key: "workflows.graph.selfLoop",
        params: { name: source.name },
        nodeId: source.id,
      });
    }

    const pair = `${edge.source}\u0000${edge.target}`;
    if (pairs.has(pair)) {
      issues.push({
        key: "workflows.graph.duplicateEdge",
        params: { source: source.name, target: target.name },
        nodeId: target.id,
      });
    }
    pairs.add(pair);

    if (target.type === "start") {
      issues.push({
        key: "workflows.graph.startHasIncoming",
        params: { id: edge.id },
        nodeId: target.id,
      });
    }
    if (source.type === "end") {
      issues.push({
        key: "workflows.graph.endHasOutgoing",
        params: { id: edge.id },
        nodeId: source.id,
      });
    }
  }

  // ---- 起止节点 ----
  const starts = graph.nodes.filter((node) => node.type === "start");
  if (starts.length !== 1) {
    issues.push({
      key: "workflows.graph.startCount",
      params: { count: starts.length },
      nodeId: starts.length === 1 ? starts[0].id : undefined,
    });
  }
  const ends = graph.nodes.filter((node) => node.type === "end");
  if (ends.length === 0) {
    issues.push({ key: "workflows.graph.missingEnd" });
  } else if (ends.length > 1) {
    issues.push({
      key: "workflows.graph.endCount",
      params: { count: ends.length },
    });
  }

  // ---- 邻接表 + 入度 ----
  const outgoing = new Map<string, string[]>();
  const incoming = new Map<string, string[]>();
  const indegree = new Map<string, number>();
  for (const node of graph.nodes) {
    outgoing.set(node.id, []);
    incoming.set(node.id, []);
    indegree.set(node.id, 0);
  }
  for (const edge of graph.edges) {
    if (!byId.has(edge.source) || !byId.has(edge.target)) continue;
    outgoing.get(edge.source)!.push(edge.target);
    incoming.get(edge.target)!.push(edge.source);
    indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
  }

  // ---- Kahn 拓扑排序；排不完说明有环 ----
  const queue = graph.nodes
    .filter((node) => (indegree.get(node.id) ?? 0) === 0)
    .map((node) => node.id);
  const sorted: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    sorted.push(id);
    for (const next of outgoing.get(id) ?? []) {
      const remaining = (indegree.get(next) ?? 1) - 1;
      indegree.set(next, remaining);
      if (remaining === 0) queue.push(next);
    }
  }
  if (sorted.length !== graph.nodes.length) {
    issues.push({ key: "workflows.graph.cycle" });
  }

  // ---- 从开始节点可达性 ----
  if (starts.length === 1) {
    const reachable = collectReachable([starts[0].id], outgoing);
    for (const node of graph.nodes) {
      if (!reachable.has(node.id)) {
        issues.push({
          key: "workflows.graph.unreachableFromStart",
          params: { name: node.name },
          nodeId: node.id,
        });
      }
    }
    for (const end of ends) {
      if (!reachable.has(end.id)) {
        issues.push({
          key: "workflows.graph.endUnreachableFromStart",
          params: { name: end.name },
          nodeId: end.id,
        });
      }
    }
  }

  // ---- 每个执行节点必须能走到结束节点 ----
  // 反向邻接：从结束节点反向 BFS，得到所有能到达结束节点的节点
  const canReachEnd = collectReachable(
    ends.map((node) => node.id),
    incoming,
  );

  const executable = sorted
    .map((id) => byId.get(id))
    .filter((node): node is WorkflowNode => !!node && node.type === "employee");

  for (const node of executable) {
    if (ends.length > 0 && !canReachEnd.has(node.id)) {
      issues.push({
        key: "workflows.graph.cannotReachEnd",
        params: { name: node.name },
        nodeId: node.id,
      });
    }

    /*
     * employeeId 为空表示「通用助手」：不绑定员工，按 Agent 全局配置执行。
     * 只有显式选了员工却找不到 / 已停用时才是阻断问题。
     */
    if (!node.config.employeeId) continue;
    const employee = employees.get(node.config.employeeId);
    if (!employee) {
      issues.push({
        key: "workflows.graph.employeeMissing",
        params: { name: node.name },
        nodeId: node.id,
      });
      continue;
    }
    if (!employee.enabled) {
      issues.push({
        key: "workflows.graph.employeeDisabled",
        params: { name: node.name, employee: employee.name },
        nodeId: node.id,
      });
    }
  }

  if (executable.length === 0) {
    issues.push({ key: "workflows.graph.noExecutableNodes" });
  }

  // ---- 不阻断运行、但会让结果不符合直觉的配置 ----
  for (const node of graph.nodes) {
    const outs = outgoing.get(node.id) ?? [];
    if (outs.length > 1) {
      warnings.push({
        key: "workflows.graph.parallelDownstream",
        params: { name: node.name, count: outs.length },
        nodeId: node.id,
      });
    }
    const ins = incoming.get(node.id) ?? [];
    if (node.type === "employee" && ins.length > 1) {
      warnings.push({
        key: "workflows.graph.parallelUpstream",
        params: { name: node.name, count: ins.length },
        nodeId: node.id,
      });
    }
  }
  for (const node of executable) {
    if (node.config.failureStrategy === "retry") {
      const retries = node.config.maxRetries;
      if (
        !Number.isFinite(retries) ||
        retries < MAX_RETRIES_MIN ||
        retries > MAX_RETRIES_MAX
      ) {
        warnings.push({
          key: "workflows.graph.retriesRange",
          params: { name: node.name, retries },
          nodeId: node.id,
        });
      }
    }
    if (node.config.reviewMode === "manual") {
      const revisions = node.config.maxRevisions;
      if (
        !Number.isFinite(revisions) ||
        revisions < MAX_REVISIONS_MIN ||
        revisions > MAX_REVISIONS_MAX
      ) {
        warnings.push({
          key: "workflows.graph.revisionsRange",
          params: { name: node.name, revisions },
          nodeId: node.id,
        });
      }
    }
    if (!node.config.taskDetail.trim()) {
      warnings.push({
        key: "workflows.graph.emptyTaskDetail",
        params: { name: node.name },
        nodeId: node.id,
      });
    }
  }

  if (issues.length > 0) {
    throw new GraphValidationError(issues, warnings, locale);
  }

  const predecessors = new Map<string, string[]>();
  for (const node of executable) {
    predecessors.set(
      node.id,
      (incoming.get(node.id) ?? []).filter(
        (id) => byId.get(id)?.type === "employee",
      ),
    );
  }

  return {
    order: executable,
    predecessors,
    warnings: dedupeIssues(warnings),
  };
}
