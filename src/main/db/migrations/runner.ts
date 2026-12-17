/**
 * 增量迁移执行器
 *
 * 事实来源是 schema_migrations 表（version / name / applied_at）；
 * PRAGMA user_version 继续同步更新，仅作为兼容标记。
 *
 * 启动时的状态矩阵：
 * - 全新安装（无表）→ 建 schema_migrations，按顺序执行全部迁移。
 * - 已记录迁移的库 → 校验记录连续性 / 名称 / 版本，执行尚未应用的迁移。
 * - 历史 v1 库（user_version = 1、有表、无 schema_migrations）→ 原地采纳基线：
 *   幂等重放 001 补齐旧版本缺失的列与回填，记录基线，然后执行后续迁移；
 *   不改名、不备份、不重建。
 * - 发版前旧库（user_version = 0 且有非 sqlite 表、无 schema_migrations）→
 *   走 resetLegacyDatabase 回调备份重建（保持旧行为），再按全新库迁移。
 * - 更新的版本（user_version 或 schema_migrations 中出现高于当前支持的版本）
 *   → 抛出 schemaTooNew（保持旧错误语义）。
 * - 其余无法解释的迁移状态（记录断档、名称不匹配、user_version 高于记录等）
 *   → 抛错，拒绝继续操作数据。
 */

import { t } from "../../i18n";
import type {
  AppliedMigrationRow,
  DbConnection,
  Migration,
  MigrationRunReport,
  RunMigrationsOptions,
} from "./types";

export const MIGRATIONS_TABLE = "schema_migrations";

/** 引入迁移机制之前唯一发布过的 schema 版本（user_version = 1） */
const LEGACY_BASELINE_VERSION = 1;

function hasTable(ctx: DbConnection, name: string): boolean {
  const row = ctx
    .prepare(
      "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1",
    )
    .get(name);
  return row !== undefined;
}

function hasUserTables(ctx: DbConnection): boolean {
  const row = ctx
    .prepare(
      "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' LIMIT 1",
    )
    .get();
  return row !== undefined;
}

function readUserVersion(ctx: DbConnection): number {
  const value = ctx.pragma("user_version", { simple: true }) as number;
  return typeof value === "number" ? value : 0;
}

function setUserVersion(ctx: DbConnection, version: number): void {
  ctx.pragma(`user_version = ${version}`);
}

function unknownState(detail: string): Error {
  return new Error(`[db] 未知的数据库迁移状态：${detail}`);
}

function schemaTooNew(version: number, supported: number): Error {
  return new Error(t("shell.main.db.schemaTooNew", { version, supported }));
}

/** 迁移数组必须版本连续、从 1 开始、名称唯一 */
export function assertValidMigrations(migrations: readonly Migration[]): void {
  if (migrations.length === 0) {
    throw new Error("[db] 迁移列表为空");
  }
  const names = new Set<string>();
  migrations.forEach((migration, index) => {
    const expectedVersion = index + 1;
    if (migration.version !== expectedVersion) {
      throw new Error(
        `[db] 迁移版本必须从 1 开始连续递增：期望 ${expectedVersion}，实际 ${migration.version}（${migration.name}）`,
      );
    }
    if (!migration.name) {
      throw new Error(`[db] 迁移 ${migration.version} 缺少名称`);
    }
    if (names.has(migration.name)) {
      throw new Error(`[db] 迁移名称重复：${migration.name}`);
    }
    names.add(migration.name);
  });
}

function createMigrationsTable(ctx: DbConnection): void {
  ctx.exec(`
    CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );
  `);
}

function readAppliedMigrations(ctx: DbConnection): AppliedMigrationRow[] {
  return ctx
    .prepare(
      `SELECT version, name, applied_at FROM ${MIGRATIONS_TABLE} ORDER BY version`,
    )
    .all() as AppliedMigrationRow[];
}

function recordMigration(
  ctx: DbConnection,
  migration: Migration,
  appliedAt: number,
): void {
  ctx
    .prepare(
      `INSERT INTO ${MIGRATIONS_TABLE} (version, name, applied_at) VALUES (?, ?, ?)`,
    )
    .run(migration.version, migration.name, appliedAt);
}

function validateAppliedMigrations(
  rows: readonly AppliedMigrationRow[],
  migrations: readonly Migration[],
  userVersion: number,
): void {
  const latestVersion = migrations[migrations.length - 1].version;

  rows.forEach((row, index) => {
    if (!Number.isInteger(row.version) || row.version < 1) {
      throw unknownState(`schema_migrations 含非法版本号 ${String(row.version)}`);
    }
    if (row.version > latestVersion) {
      throw schemaTooNew(row.version, latestVersion);
    }
    // 记录必须是 1..N 的连续前缀，出现断档说明库被外部改动过
    if (row.version !== index + 1) {
      throw unknownState(
        `schema_migrations 记录不连续：期望版本 ${index + 1}，实际 ${row.version}`,
      );
    }
    const expected = migrations[row.version - 1];
    if (!expected || expected.name !== row.name) {
      throw unknownState(
        `迁移版本 ${row.version} 名称不匹配：记录为 "${row.name}"，当前为 "${expected?.name ?? "<unknown>"}"`,
      );
    }
  });

  const highestApplied = rows.length > 0 ? rows[rows.length - 1].version : 0;
  if (userVersion > highestApplied) {
    throw unknownState(
      `user_version=${userVersion} 高于 schema_migrations 记录的最高版本 ${highestApplied}`,
    );
  }
}

/**
 * 对所有已注册迁移执行状态判定与增量应用。
 *
 * 返回执行后的上下文（旧库重建回调可能返回新上下文）与本次执行报告。
 */
export function runMigrations(
  initialCtx: DbConnection,
  migrations: readonly Migration[],
  options: RunMigrationsOptions = {},
): { ctx: DbConnection; report: MigrationRunReport } {
  assertValidMigrations(migrations);
  const now = options.now ?? Date.now;
  const latestVersion = migrations[migrations.length - 1].version;

  let ctx = initialCtx;
  const initialUserVersion = readUserVersion(ctx);
  let userVersion = initialUserVersion;
  let legacyReset = false;
  let baselineAdopted = false;

  if (userVersion > latestVersion) {
    throw schemaTooNew(userVersion, latestVersion);
  }

  let migrationsTableExists = hasTable(ctx, MIGRATIONS_TABLE);
  let userTablesExist = hasUserTables(ctx);

  // 发版前旧库：没有版本号且已有用户表 —— 保持旧行为，改名备份后重建
  if (!migrationsTableExists && userVersion === 0 && userTablesExist) {
    if (!options.resetLegacyDatabase) {
      throw unknownState(
        "检测到无版本号的旧数据库，但未提供 resetLegacyDatabase 处理回调",
      );
    }
    ctx = options.resetLegacyDatabase(ctx);
    legacyReset = true;
    userVersion = readUserVersion(ctx);
    if (userVersion > latestVersion) {
      throw schemaTooNew(userVersion, latestVersion);
    }
    migrationsTableExists = hasTable(ctx, MIGRATIONS_TABLE);
    userTablesExist = hasUserTables(ctx);
  }

  let appliedCount = 0;

  if (migrationsTableExists) {
    const appliedRows = readAppliedMigrations(ctx);
    validateAppliedMigrations(appliedRows, migrations, userVersion);
    appliedCount = appliedRows.length;
  } else if (userTablesExist && userVersion > 0) {
    // 历史 v1 库原地采纳基线：必须只有一个已发布基线版本，否则视为未知状态
    if (userVersion !== LEGACY_BASELINE_VERSION) {
      throw unknownState(
        `存在用户表且 user_version=${userVersion}，但缺少 ${MIGRATIONS_TABLE} 表`,
      );
    }
    const baseline = migrations[0];
    ctx.transaction(() => {
      createMigrationsTable(ctx);
      // 基线迁移是幂等的：重放一次以补齐旧 v1 库可能缺失的列 / 回填数据
      baseline.up(ctx);
      recordMigration(ctx, baseline, now());
      setUserVersion(ctx, baseline.version);
    });
    baselineAdopted = true;
    appliedCount = 1;
  } else {
    // 全新安装（或空库）：建迁移记录表后从头执行
    ctx.transaction(() => {
      createMigrationsTable(ctx);
    });
    appliedCount = 0;
  }

  const pending = migrations.slice(appliedCount);
  const applied: number[] = [];
  for (const migration of pending) {
    ctx.transaction(() => {
      migration.up(ctx);
      recordMigration(ctx, migration, now());
      setUserVersion(ctx, migration.version);
    });
    applied.push(migration.version);
  }

  // 事实来源是 schema_migrations；若 user_version 落后（例如被外部重置）则补齐
  if (readUserVersion(ctx) !== latestVersion) {
    setUserVersion(ctx, latestVersion);
  }

  return {
    ctx,
    report: {
      fromVersion: initialUserVersion,
      toVersion: latestVersion,
      applied,
      baselineAdopted,
      legacyReset,
    },
  };
}
