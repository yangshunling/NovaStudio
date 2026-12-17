/**
 * 记忆管理 IPC（v1 全局作用域）
 *
 * 手动增删改查 + 置顶 / 恢复。所有写入都在宿主侧校验（分类、长度、
 * 敏感信息、内容哈希去重），事务落库后重建 ~/.novastudio/memory/global.md
 * 并推送 memory:changed。
 *
 * 作用域从第一天就按 (scopeKind, scopeId) 传参；v1 只接受 global / ''，
 * 后续员工 / 项目记忆沿用同一组通道。
 */

import { getDbContext } from "../../db/default-context";
import {
  createMemory,
  deleteMemory,
  findActiveByHash,
  getMemory,
  listMemories,
  setMemoryPinned,
  updateMemory,
} from "../../db/repositories/memories";
import { materializeGlobalMemory } from "../../memory/store";
import { validateMemoryDraft } from "../../memory/rules";
import {
  GLOBAL_SCOPE,
  isMemoryScopeKind,
  isMemoryKind,
  type MemoryScope,
} from "../../../shared/memory";
import type {
  MemoryDraft,
  MemoryKind,
} from "../../../shared/types";
import { handle } from "../register";
import { push } from "../push";
import { t } from "../../i18n";

async function notifyChanged(): Promise<void> {
  push("memory:changed", { at: Date.now() });
}

/** v1 只开放全局作用域；非法 / 未开放作用域直接拒绝 */
function resolveScope(scopeKind: unknown, scopeId: unknown): MemoryScope {
  if (!isMemoryScopeKind(scopeKind)) {
    throw new Error(t("memory.error.badScope"));
  }
  const id = typeof scopeId === "string" ? scopeId : "";
  if (scopeKind !== "global") {
    throw new Error(t("memory.error.scopeUnsupported"));
  }
  if (id !== "") throw new Error(t("memory.error.badScope"));
  return GLOBAL_SCOPE;
}

function validateDraft(scope: MemoryScope, draft: Partial<MemoryDraft>) {
  const result = validateMemoryDraft(scope, draft);
  if (!result.ok) {
    if (result.reason === "contentTooLong") {
      throw new Error(t("memory.error.contentTooLong", { max: result.max ?? 200 }));
    }
    throw new Error(t(`memory.error.${result.reason}`));
  }
  return result;
}

export function registerMemoryHandlers(): void {
  handle(
    "memory:list",
    ({ scopeKind, scopeId, kind, query }) => {
      const scope = resolveScope(scopeKind, scopeId);
      const normalizedKind: MemoryKind | "all" | undefined =
        kind === "all" || isMemoryKind(kind) ? kind : undefined;
      return listMemories(getDbContext(), scope, {
        kind: normalizedKind,
        query,
      });
    },
  );

  handle("memory:create", async ({ scopeKind, scopeId, draft }) => {
    const scope = resolveScope(scopeKind, scopeId);
    const validated = validateDraft(scope, draft);
    const ctx = getDbContext();
    if (findActiveByHash(ctx, scope, validated.contentHash)) {
      throw new Error(t("memory.error.duplicate"));
    }
    const item = createMemory(ctx, {
      scope,
      draft: validated.draft,
      contentHash: validated.contentHash,
      source: "manual",
      confidence: 1,
    });
    await materializeGlobalMemory(ctx);
    await notifyChanged();
    return item;
  });

  handle("memory:update", async ({ id, draft }) => {
    const ctx = getDbContext();
    const existing = getMemory(ctx, id);
    if (!existing) return null;
    const scope: MemoryScope = { kind: existing.scopeKind, id: existing.scopeId };
    const validated = validateDraft(scope, draft);
    if (
      findActiveByHash(ctx, scope, validated.contentHash, existing.id)
    ) {
      throw new Error(t("memory.error.duplicate"));
    }
    const item = updateMemory(ctx, id, validated.draft, validated.contentHash);
    if (item) {
      await materializeGlobalMemory(ctx);
      await notifyChanged();
    }
    return item;
  });

  handle("memory:delete", async ({ id }) => {
    const ctx = getDbContext();
    const deleted = deleteMemory(ctx, id);
    if (deleted) {
      await materializeGlobalMemory(ctx);
      await notifyChanged();
    }
    return deleted;
  });

  handle("memory:setPinned", async ({ id, pinned }) => {
    const ctx = getDbContext();
    const item = setMemoryPinned(ctx, id, Boolean(pinned));
    if (item) {
      await materializeGlobalMemory(ctx);
      await notifyChanged();
    }
    return item;
  });

}
