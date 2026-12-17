/**
 * 待办事项 IPC
 *
 * 个人清单的增删改查，与工作区 / 工作流没有任何关系。
 * 每次写操作后推送未完成数量，侧栏角标据此更新。
 */

import { getDbContext } from "../../db/default-context";
import { clearCompletedTodos, countPendingTodos, createTodo, deleteTodo, listTodos, reorderTodos, setTodoDone, updateTodo } from "../../db/repositories/todos";
import { handle } from "../register";
import { push } from "../push";
import type { TodoDraft, TodoPriority } from "../../../shared/types";
import { t } from "../../i18n";

/** 单条待办最多保留的标签数，避免标签墙 */
const MAX_TAGS = 8;
const MAX_TITLE_LENGTH = 200;
const MAX_NOTE_LENGTH = 5000;

/** 去掉 # 前缀、空标签与大小写重复项，顺序保持用户输入顺序 */
function normalizeTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const raw of value) {
    if (typeof raw !== "string") continue;
    const tag = raw.trim().replace(/^#+/, "");
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= MAX_TAGS) break;
  }
  return tags;
}

function normalizeDraft(draft: TodoDraft): TodoDraft {
  const title = (draft.title ?? "").trim();
  if (!title) throw new Error(t("todos.error.titleEmpty"));
  if (title.length > MAX_TITLE_LENGTH) {
    throw new Error(t("todos.error.titleTooLong", { max: MAX_TITLE_LENGTH }));
  }

  const priority: TodoPriority =
    draft.priority === "high" || draft.priority === "low"
      ? draft.priority
      : "normal";

  return {
    title,
    note: (draft.note ?? "").trim().slice(0, MAX_NOTE_LENGTH),
    priority,
    dueAt:
      typeof draft.dueAt === "number" && Number.isFinite(draft.dueAt)
        ? draft.dueAt
        : null,
    tags: normalizeTags(draft.tags),
  };
}

/** 写操作后同步侧栏角标 */
function notifyCount(): void {
  push("todos:changed", { pending: countPendingTodos(getDbContext()) });
}

export function registerTodoHandlers(): void {
  handle("todos:list", () => listTodos(getDbContext()));

  handle("todos:create", ({ draft }) => {
    const item = createTodo(getDbContext(), normalizeDraft(draft));
    notifyCount();
    return item;
  });

  handle("todos:update", ({ id, draft }) => {
    const item = updateTodo(getDbContext(), id, normalizeDraft(draft));
    if (item) notifyCount();
    return item;
  });

  handle("todos:toggle", ({ id, done }) => {
    const item = setTodoDone(getDbContext(), id, Boolean(done));
    if (item) notifyCount();
    return item;
  });

  handle("todos:delete", ({ id }) => {
    const deleted = deleteTodo(getDbContext(), id);
    if (deleted) notifyCount();
    return deleted;
  });

  handle("todos:clearCompleted", () => {
    const count = clearCompletedTodos(getDbContext());
    if (count > 0) notifyCount();
    return count;
  });

  // 排序不改变完成状态，无需推送角标
  handle("todos:reorder", ({ ids }) => reorderTodos(getDbContext(), ids));
}
