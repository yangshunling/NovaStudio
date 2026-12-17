/**
 * 记忆领域模型
 *
 * v1 只启用全局作用域；scopeKind / scopeId 为后续员工 / 项目（工作区）记忆预留。
 */

export type MemoryScopeKind = "global" | "employee" | "project";

export type MemoryKind =
  | "identity"
  | "communication"
  | "collaboration"
  | "feedback"
  | "output"
  | "environment"
  | "other";

export type MemoryStatus = "active" | "archived";

export type MemorySource = "manual" | "extract" | "consolidate";

export interface MemoryItem {
  id: string;
  scopeKind: MemoryScopeKind;
  scopeId: string;
  kind: MemoryKind;
  content: string;
  importance: number;
  pinned: boolean;
  status: MemoryStatus;
  source: MemorySource;
  sourceSessionId: string | null;
  sourceSessionTitle: string | null;
  sourceMessageId: string | null;
  sourceEmployeeId: string | null;
  confidence: number;
  createdAt: number;
  updatedAt: number;
  lastUsedAt: number | null;
  useCount: number;
}

/** 手动新建 / 编辑记忆时提交的草稿 */
export interface MemoryDraft {
  kind: MemoryKind;
  content: string;
  importance: number;
  pinned: boolean;
}
