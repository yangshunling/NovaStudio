/**
 * 记忆作用域与分类常量（主进程 / 渲染进程共用）
 *
 * - 作用域：global（v1 启用）、employee、project（工作区，后续扩展）
 * - 全局记忆分类：6+1，同时作为抽取模型的偏好分析维度
 */

import type { MemoryKind, MemoryScopeKind } from "./types/memory.ts";

export const MEMORY_SCOPE_KINDS: readonly MemoryScopeKind[] = [
  "global",
  "employee",
  "project",
];

export interface MemoryScope {
  kind: MemoryScopeKind;
  id: string;
}

export const GLOBAL_SCOPE: MemoryScope = { kind: "global", id: "" };

export const GLOBAL_MEMORY_KINDS: readonly MemoryKind[] = [
  "identity",
  "communication",
  "collaboration",
  "feedback",
  "output",
  "environment",
  "other",
];

/**
 * 各作用域允许的分类。
 * 员工 / 项目分类为后续扩展预留，v1 仅启用 global。
 */
export const MEMORY_KINDS_BY_SCOPE: Record<
  MemoryScopeKind,
  readonly string[]
> = {
  global: GLOBAL_MEMORY_KINDS,
  employee: ["preference", "convention", "pitfall", "fact", "other"],
  project: ["fact", "convention", "decision", "pitfall", "term", "other"],
};

/** 单条记忆内容上限（字符数，按 code point 计） */
export const MEMORY_CONTENT_MAX_LENGTH = 200;

/** 注入系统提示词的默认条数上限与字符预算 */
export const MEMORY_PROMPT_MAX_ITEMS = 15;
export const MEMORY_PROMPT_CHAR_BUDGET = 1400;

export function isMemoryScopeKind(value: unknown): value is MemoryScopeKind {
  return (
    typeof value === "string" &&
    (MEMORY_SCOPE_KINDS as readonly string[]).includes(value)
  );
}

export function isMemoryKind(value: unknown): value is MemoryKind {
  return (
    typeof value === "string" &&
    (GLOBAL_MEMORY_KINDS as readonly string[]).includes(value)
  );
}

export function scopeKey(kind: MemoryScopeKind, id: string): string {
  return `${kind}:${id}`;
}
