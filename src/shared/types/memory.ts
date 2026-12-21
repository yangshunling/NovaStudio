/**
 * 记忆领域模型
 *
 * 作用域：global（全局记忆）、project（项目 / 工作区记忆）、
 * employee（数字员工记忆）。
 */

export type MemoryScopeKind = "global" | "employee" | "project";

/** 全局记忆分类（6+1） */
export type GlobalMemoryKind =
  | "identity"
  | "communication"
  | "collaboration"
  | "feedback"
  | "output"
  | "environment"
  | "other";

/** 项目记忆分类（含项目专属的产出规范） */
export type ProjectMemoryKind =
  | "convention"
  | "output"
  | "decision"
  | "pitfall"
  | "fact"
  | "term"
  | "other";

/** 员工记忆分类 */
type EmployeeMemoryKind =
  | "preference"
  | "convention"
  | "pitfall"
  | "fact"
  | "other";

export type MemoryKind =
  | GlobalMemoryKind
  | ProjectMemoryKind
  | EmployeeMemoryKind;

type MemoryStatus = "active" | "archived";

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

/** 某作用域下的记忆统计（仅 active） */
export interface MemoryScopeStat {
  total: number;
  pinned: number;
  /** 自动抽取（source = extract / consolidate）条数 */
  auto: number;
}

/** 记忆管理页总览统计：全局 + 各项目 / 员工作用域 */
export interface MemoryStats {
  global: MemoryScopeStat;
  projects: Record<string, MemoryScopeStat>;
  employees: Record<string, MemoryScopeStat>;
}

/** 手动新建记忆时提交的草稿 */
export interface MemoryDraft {
  kind: MemoryKind;
  content: string;
  importance: number;
  pinned: boolean;
}

/**
 * 编辑记忆时提交的草稿。
 * pinned 为可选：缺省表示「保持当前置顶状态不变」，避免编辑弹窗里的旧快照
 * 把期间通过列表 / 归档改过的置顶状态覆盖回去。
 */
export interface MemoryDraftUpdate {
  kind: MemoryKind;
  content: string;
  importance: number;
  pinned?: boolean;
}
