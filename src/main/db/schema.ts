/**
 * 数据库 schema 与初始化
 *
 * 结构变更统一走 migrations/ 下的有序增量迁移：
 * - migrations/001-initial.ts   当前完整基线（建表、索引、幂等补列、回填）
 * - migrations/runner.ts         schema_migrations 记录、基线采纳、旧库备份重建
 * - migrations/helpers.ts        ensureColumn / backfillSortOrder 等迁移辅助
 *
 * 本文件只保留启动编排：创建上下文、执行迁移、初始化 FTS、清理遗留运行。
 * 业务查询全部在 repositories/ 下，按领域拆分。
 */

import { existsSync, renameSync } from "fs";
import { DB_PATH, ensureDataDirs } from "../utils/paths";
import { createDbContext, type DbContext } from "./context";
import { setDefaultDbContext } from "./default-context";
import { interruptStaleWorkflowRuns } from "./repositories/workflow-runs";
import { getSetting, setSetting } from "./repositories/settings";
import { repairSessionMessageCounts } from "./repair";
import { MIGRATIONS, runMigrations } from "./migrations";

/** 历史 message_count 校正标记：修复只面向旧版本遗留数据，成功后不再每次启动扫描全库 */
const MESSAGE_COUNT_REPAIR_KEY = "repairedSessionMessageCountsV1";

/**
 * 发版前的旧库没有版本号（user_version = 0），结构可能与本版本的建表语句不一致，
 * 而 CREATE TABLE IF NOT EXISTS 会静默跳过已有表，导致后续查询缺列。
 * 这里把旧库文件改名备份后按当前 schema 重建，避免半新半旧的结构共存。
 *
 * 注：仅用于真正无版本号的历史遗留库；已有 v1 版本号的库会走基线采纳，
 * 不会触发备份重建。
 */
function resetLegacyDatabase(current: DbContext): DbContext {
  const backup = `${DB_PATH}.bak-${Date.now()}`;
  current.close();
  renameSync(DB_PATH, backup);
  for (const suffix of ["-wal", "-shm"]) {
    if (existsSync(`${DB_PATH}${suffix}`)) {
      renameSync(`${DB_PATH}${suffix}`, `${backup}${suffix}`);
    }
  }
  console.warn(`[db] 旧版本数据库已备份至 ${backup}，按当前 schema 重建`);
  const next = createDbContext(DB_PATH);
  setDefaultDbContext(next);
  return next;
}

/** 初始化数据库连接和表结构 */
export function initDatabase(): void {
  ensureDataDirs();
  const initial = createDbContext(DB_PATH);
  setDefaultDbContext(initial);

  const { ctx } = runMigrations(initial, MIGRATIONS, {
    resetLegacyDatabase,
  });
  if (ctx !== initial) setDefaultDbContext(ctx);

  // 上次进程遗留的运行不可能还活着：统一标记为中断
  interruptStaleWorkflowRuns(ctx);

  // 历史数据校正：旧版本的失败回滚 / 重试路径可能让 message_count 与真实消息数漂移。
  // 只用执行一次，避免每次启动都扫描全部消息；失败时不写标记，下次启动重试。
  if (!getSetting(ctx, MESSAGE_COUNT_REPAIR_KEY)) {
    try {
      const repaired = repairSessionMessageCounts(ctx);
      setSetting(ctx, MESSAGE_COUNT_REPAIR_KEY, "1");
      if (repaired > 0) {
        console.warn(`[db] 已校正 ${repaired} 个会话的 message_count`);
      }
    } catch (err) {
      console.warn("[db] 校正 message_count 失败：", err);
    }
  }
}
