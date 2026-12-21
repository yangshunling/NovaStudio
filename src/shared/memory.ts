/**
 * 记忆作用域与分类常量（主进程 / 渲染进程共用）
 *
 * - 作用域：global（全局记忆）、project（项目 / 工作区记忆）、
 *   employee（数字员工记忆）
 * - 全局记忆分类：6+1，同时作为抽取模型的偏好分析维度
 * - 项目记忆分类：6+1，作为项目记忆抽取维度（output 为项目主题相关的产出规范，
 *   与全局的跨项目通用产出偏好共享同一个 kind id）
 * - 员工记忆分类：4+1，作为员工记忆抽取维度
 */

import type {
  GlobalMemoryKind,
  MemoryKind,
  MemoryScopeKind,
  ProjectMemoryKind,
} from "./types/memory.ts";

const MEMORY_SCOPE_KINDS: readonly MemoryScopeKind[] = [
  "global",
  "employee",
  "project",
];

export interface MemoryScope {
  kind: MemoryScopeKind;
  id: string;
}

export const GLOBAL_SCOPE: MemoryScope = { kind: "global", id: "" };

export const GLOBAL_MEMORY_KINDS: readonly GlobalMemoryKind[] = [
  "identity",
  "communication",
  "collaboration",
  "feedback",
  "output",
  "environment",
  "other",
];

export const PROJECT_MEMORY_KINDS: readonly ProjectMemoryKind[] = [
  "convention",
  "output",
  "decision",
  "pitfall",
  "fact",
  "term",
  "other",
];

export const EMPLOYEE_MEMORY_KINDS: readonly MemoryKind[] = [
  "preference",
  "convention",
  "pitfall",
  "fact",
  "other",
];

/** 各作用域允许的分类 */
export const MEMORY_KINDS_BY_SCOPE: Record<
  MemoryScopeKind,
  readonly MemoryKind[]
> = {
  global: GLOBAL_MEMORY_KINDS,
  employee: ["preference", "convention", "pitfall", "fact", "other"],
  project: PROJECT_MEMORY_KINDS,
};

/** 单条记忆内容上限（字符数，按 code point 计） */
export const MEMORY_CONTENT_MAX_LENGTH = 200;

/** 注入系统提示词的默认条数上限与字符预算（全局记忆） */
export const MEMORY_PROMPT_MAX_ITEMS = 15;
export const MEMORY_PROMPT_CHAR_BUDGET = 1400;

/** 项目记忆注入预算（与全局互不挤占） */
export const MEMORY_PROMPT_MAX_ITEMS_PROJECT = 12;
export const MEMORY_PROMPT_CHAR_BUDGET_PROJECT = 1200;

/** 员工记忆注入预算（与项目 / 全局互不挤占） */
export const MEMORY_PROMPT_MAX_ITEMS_EMPLOYEE = 10;
export const MEMORY_PROMPT_CHAR_BUDGET_EMPLOYEE = 1000;

export function isMemoryScopeKind(value: unknown): value is MemoryScopeKind {
  return (
    typeof value === "string" &&
    (MEMORY_SCOPE_KINDS as readonly string[]).includes(value)
  );
}

/** 是否为指定作用域允许的分类 */
export function isMemoryKindForScope(
  scopeKind: MemoryScopeKind,
  value: unknown,
): value is MemoryKind {
  return (
    typeof value === "string" &&
    (MEMORY_KINDS_BY_SCOPE[scopeKind] as readonly string[]).includes(value)
  );
}
