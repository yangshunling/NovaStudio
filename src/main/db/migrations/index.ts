/**
 * 迁移注册表
 *
 * 新增结构变更时：在 migrations/ 下新增 `00N-<name>.ts`，导出 Migration，
 * 然后按版本顺序追加到 MIGRATIONS 数组末尾即可；不要在已发布迁移上改语义。
 */

import { initialMigration } from "./001-initial";
import { memoryMigration } from "./002-memory";
import { dropKnowledgeSearchMigration } from "./003-drop-knowledge-search";
import { groupsMigration } from "./004-groups";
import { groupRuntimeDefaultsMigration } from "./005-group-runtime-defaults";
import { plainChatDefaultAnswererMigration } from "./006-plain-chat-default-answerer";
import type { Migration } from "./types";

export const MIGRATIONS: readonly Migration[] = [
  initialMigration,
  memoryMigration,
  dropKnowledgeSearchMigration,
  groupsMigration,
  groupRuntimeDefaultsMigration,
  plainChatDefaultAnswererMigration,
];

export { backfillSortOrder, ensureColumn } from "./helpers";
export {
  assertValidMigrations,
  MIGRATIONS_TABLE,
  runMigrations,
} from "./runner";
export type {
  AppliedMigrationRow,
  DbConnection,
  Migration,
  MigrationRunReport,
  RunMigrationsOptions,
} from "./types";
