/**
 * 记忆管理 IPC（全局记忆 + 项目记忆 + 员工记忆）
 *
 * 手动增删改查 + 置顶。所有写入都在宿主侧校验（分类、长度、
 * 敏感信息、内容哈希去重），落库后重建对应作用域的物化文件
 * （global.md / project/<id>.md / employee/<id>.md）并推送 memory:changed。
 *
 * 作用域按 (scopeKind, scopeId) 传参：global / ''、project / <projects.id>、
 * employee / <employees.id>。
 */

import { getDbContext } from "../../db/default-context";
import {
  countActiveMemoriesByScope,
  createMemory,
  deleteMemory,
  findActiveByHash,
  getMemory,
  listMemories,
  listMemoriesAcrossScopes,
  setMemoryPinned,
  updateMemory,
} from "../../db/repositories/memories";
import { getProject } from "../../db/repositories/projects";
import { getDigitalEmployee } from "../../db/repositories/employees";
import { materializeScopeMemory } from "../../memory/store";
import { clearAllMemorySnapshots } from "../../memory/inject";
import { validateMemoryDraft } from "../../memory/rules";
import type { MemoryScopeStat, MemoryStats } from "../../../shared/types";
import {
  GLOBAL_SCOPE,
  isMemoryScopeKind,
  isMemoryKindForScope,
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
  // origin=manual：本窗口的列表已就地更新，渲染层据此避免重复全量拉取
  push("memory:changed", { at: Date.now(), origin: "manual" });
}

/** 解析并校验作用域（global / project / employee），非法或目标不存在直接拒绝 */
function resolveScope(scopeKind: unknown, scopeId: unknown): MemoryScope {
  if (!isMemoryScopeKind(scopeKind)) {
    throw new Error(t("memory.error.badScope"));
  }
  const id = typeof scopeId === "string" ? scopeId : "";
  if (scopeKind === "global") {
    if (id !== "") throw new Error(t("memory.error.badScope"));
    return GLOBAL_SCOPE;
  }
  if (scopeKind === "project") {
    if (!id.trim() || !getProject(getDbContext(), id)) {
      throw new Error(t("memory.error.projectNotFound"));
    }
    return { kind: "project", id };
  }
  if (scopeKind === "employee") {
    if (!id.trim() || !getDigitalEmployee(getDbContext(), id)) {
      throw new Error(t("memory.error.employeeNotFound"));
    }
    return { kind: "employee", id };
  }
  throw new Error(t("memory.error.scopeUnsupported"));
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
        kind === "all" || isMemoryKindForScope(scope.kind, kind)
          ? (kind as MemoryKind | "all")
          : undefined;
      return listMemories(getDbContext(), scope, {
        kind: normalizedKind,
        query,
      });
    },
  );

  handle(
    "memory:listAll",
    ({ scopeKind, scopeId, kind, query }) => {
      if (!isMemoryScopeKind(scopeKind)) {
        throw new Error(t("memory.error.badScope"));
      }
      const normalizedKind: MemoryKind | "all" | undefined =
        kind === "all" || isMemoryKindForScope(scopeKind, kind)
          ? (kind as MemoryKind | "all")
          : undefined;
      const normalizedScopeId =
        scopeKind === "global"
          ? undefined
          : typeof scopeId === "string" && scopeId.trim()
            ? scopeId.trim()
            : undefined;
      return listMemoriesAcrossScopes(getDbContext(), scopeKind, {
        scopeId: normalizedScopeId,
        kind: normalizedKind,
        query,
      });
    },
  );

  handle("memory:stats", (): MemoryStats => {
    const empty = (): MemoryScopeStat => ({ total: 0, pinned: 0, auto: 0 });
    const stats: MemoryStats = { global: empty(), projects: {}, employees: {} };
    for (const row of countActiveMemoriesByScope(getDbContext())) {
      const stat = { total: row.total, pinned: row.pinned, auto: row.auto };
      if (row.scopeKind === "global") {
        stats.global = stat;
      } else if (row.scopeKind === "project" && row.scopeId) {
        stats.projects[row.scopeId] = stat;
      } else if (row.scopeKind === "employee" && row.scopeId) {
        stats.employees[row.scopeId] = stat;
      }
    }
    return stats;
  });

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
    await materializeScopeMemory(ctx, scope);
    await notifyChanged();
    return item;
  });

  handle("memory:update", async ({ id, draft }) => {
    const ctx = getDbContext();
    const existing = getMemory(ctx, id);
    if (!existing) return null;
    const scope: MemoryScope = { kind: existing.scopeKind, id: existing.scopeId };
    // pinned 缺省表示保持不变，避免编辑弹窗的旧快照覆盖期间变更过的置顶状态
    const pinned =
      typeof draft.pinned === "boolean" ? draft.pinned : existing.pinned;
    const validated = validateDraft(scope, { ...draft, pinned });
    if (
      findActiveByHash(ctx, scope, validated.contentHash, existing.id)
    ) {
      throw new Error(t("memory.error.duplicate"));
    }
    const item = updateMemory(ctx, id, validated.draft, validated.contentHash);
    if (item) {
      await materializeScopeMemory(ctx, scope);
      await notifyChanged();
    }
    return item;
  });

  handle("memory:delete", async ({ id }) => {
    const ctx = getDbContext();
    const existing = getMemory(ctx, id);
    const deleted = deleteMemory(ctx, id);
    if (deleted && existing) {
      await materializeScopeMemory(ctx, {
        kind: existing.scopeKind,
        id: existing.scopeId,
      });
      await notifyChanged();
    }
    return deleted;
  });

  handle("memory:setPinned", async ({ id, pinned }) => {
    const ctx = getDbContext();
    const item = setMemoryPinned(ctx, id, Boolean(pinned));
    if (item) {
      await materializeScopeMemory(ctx, {
        kind: item.scopeKind,
        id: item.scopeId,
      });
      await notifyChanged();
    }
    return item;
  });

  /** 清除已开始会话冻结的记忆快照，让记忆改动在它们下一轮对话生效 */
  handle("memory:refreshSnapshots", () => clearAllMemorySnapshots());
}
