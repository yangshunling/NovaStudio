/**
 * 工作流节点配置的统一模型（主进程 / 渲染进程共用）
 *
 * 默认值、取值范围与生效值钳制集中在这里：
 * 编辑器表单、仓库读取归一化、图校验警告、运行时执行策略都引用同一份常量，
 * 避免「允许 5 次重试」这类规则散落在多个文件里各写一遍。
 */

import { clamp } from "./math.ts";
import type { WorkflowNode, WorkflowNodeConfig } from "./types";

export const MAX_RETRIES_MIN = 1;
export const MAX_RETRIES_MAX = 5;
export const MAX_REVISIONS_MIN = 0;
export const MAX_REVISIONS_MAX = 3;

export const DEFAULT_MAX_RETRIES = 1;
export const DEFAULT_MAX_REVISIONS = 1;

/** 单个节点尝试保留的实时事件上限（主进程快照与渲染层缓冲共用） */
export const LIVE_EVENT_LIMIT = 20_000;

/** 新建节点的默认配置：失败即停 + 自动通过 */
export const DEFAULT_NODE_CONFIG: Readonly<WorkflowNodeConfig> = {
  employeeId: null,
  taskDetail: "",
  failureStrategy: "stop",
  maxRetries: DEFAULT_MAX_RETRIES,
  maxRevisions: DEFAULT_MAX_REVISIONS,
  reviewMode: "auto",
};

export function defaultNodeConfig(): WorkflowNodeConfig {
  return { ...DEFAULT_NODE_CONFIG };
}

/** 归一化最大重试次数：非法值回退默认，范围 1-5 */
export function normalizeMaxRetries(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return DEFAULT_MAX_RETRIES;
  }
  return clamp(Math.round(raw), MAX_RETRIES_MIN, MAX_RETRIES_MAX);
}

/** 归一化最大修改轮数：非法值回退默认，范围 0-3 */
export function normalizeMaxRevisions(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return DEFAULT_MAX_REVISIONS;
  }
  return clamp(Math.round(raw), MAX_REVISIONS_MIN, MAX_REVISIONS_MAX);
}

/** 节点实际生效的自动重试次数（非 retry 策略为 0） */
export function effectiveMaxRetries(node: Pick<WorkflowNode, "config">): number {
  if (node.config.failureStrategy !== "retry") return 0;
  return normalizeMaxRetries(node.config.maxRetries);
}

/** 节点实际生效的人工审核修改轮数 */
export function effectiveMaxRevisions(
  node: Pick<WorkflowNode, "config">,
): number {
  return normalizeMaxRevisions(node.config.maxRevisions);
}
