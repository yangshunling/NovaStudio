/** 尚未创建会话时的草稿桶 key；UUID 会话 id 不会与之冲突 */
export const NEW_SESSION_DRAFT_KEY = "__new__";

/** 会话历史单页条数：与渲染层的首屏预算配合，200 条通常足够覆盖一屏上下文 */
export const SESSION_PAGE_SIZE = 200;
