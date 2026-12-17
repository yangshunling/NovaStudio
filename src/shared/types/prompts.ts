// ============================================================================
// 提示词
// ============================================================================

/**
 * 一条常用提示词。
 *
 * 与应用内其它实体完全独立：只做「收藏 → 查找 → 复用」这条链路，
 * 后续需要接到会话输入框时再按 id 取正文即可。
 */
export interface PromptItem {
  id: string;
  title: string;
  content: string;
  /** 收藏的提示词排在列表最前面 */
  favorite: boolean;
  createdAt: number;
  updatedAt: number;
}

/** 可编辑字段；新建与更新共用 */
export interface PromptDraft {
  title: string;
  content: string;
  favorite: boolean;
}
