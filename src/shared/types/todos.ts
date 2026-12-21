// ============================================================================
// 待办事项
// ============================================================================

/** 优先级：只做三档，避免把个人清单做成任务系统 */
export type TodoPriority = "low" | "normal" | "high";

/** 一条个人待办 */
export interface TodoItem {
  id: string;
  title: string;
  /** 备注，可为空；列表里只展示一行摘要 */
  note: string;
  priority: TodoPriority;
  /**
   * 截止时间（本地时间）：只选日期时为当天 0 点；选了具体时间时包含时分。
   * 无截止日期为 null。
   */
  dueAt: number | null;
  /** 自定义标签，去重后保存 */
  tags: string[];
  done: boolean;
  completedAt: number | null;
  /** 手动排序值；越小越靠前 */
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

/** 可编辑字段；新建与更新共用 */
export interface TodoDraft {
  title: string;
  note: string;
  priority: TodoPriority;
  dueAt: number | null;
  tags: string[];
}
