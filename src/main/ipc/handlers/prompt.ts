/**
 * 提示词 IPC
 *
 * 常用提示词的增删改查，与工作区 / 会话没有依赖关系。
 * 正文按用户原样保存（保留内部的换行与缩进），只校验非空。
 */

import { getDbContext } from "../../db/default-context";
import { createPrompt, deletePrompt, listPrompts, reorderPrompts, updatePrompt } from "../../db/repositories/prompts";
import { handle } from "../register";
import type { PromptDraft } from "../../../shared/types";
import { t } from "../../i18n";

const MAX_TITLE_LENGTH = 120;
const MAX_CONTENT_LENGTH = 200_000;

function normalizeDraft(draft: PromptDraft): PromptDraft {
  const title = (draft.title ?? "").trim();
  if (!title) throw new Error(t("assets.prompts.err.titleEmpty"));
  if (title.length > MAX_TITLE_LENGTH) {
    throw new Error(
      t("assets.prompts.err.titleTooLong", { max: MAX_TITLE_LENGTH }),
    );
  }

  const content = draft.content ?? "";
  if (!content.trim()) throw new Error(t("assets.prompts.err.contentEmpty"));
  if (content.length > MAX_CONTENT_LENGTH) {
    throw new Error(t("assets.prompts.err.contentTooLong"));
  }

  return {
    title,
    content,
    favorite: Boolean(draft.favorite),
  };
}

export function registerPromptHandlers(): void {
  handle("prompts:list", () => listPrompts(getDbContext()));

  handle("prompts:create", ({ draft }) => createPrompt(getDbContext(), normalizeDraft(draft)));

  handle("prompts:reorder", ({ ids }) => {
    if (!Array.isArray(ids) || ids.length === 0) {
      throw new Error(t("assets.prompts.err.reorderInvalid"));
    }
    return reorderPrompts(getDbContext(), ids);
  });

  handle("prompts:update", ({ id, draft }) =>
    updatePrompt(getDbContext(), id, normalizeDraft(draft)),
  );

  handle("prompts:delete", ({ id }) => deletePrompt(getDbContext(), id));
}
