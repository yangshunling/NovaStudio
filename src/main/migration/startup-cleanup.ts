/**
 * 启动期遗留清理（一次性）
 *
 * 把各版本的旧数据清理 / 迁移收敛到一个入口，并用 settings 标记记录
 * 「已完成」：首次启动新版时执行一次，之后启动直接跳过，避免每次启动
 * 都扫描旧目录、执行幂等迁移。
 *
 * 标记只在迁移全部成功写入；失败时下次启动会重试，保证旧数据不丢。
 */

import { getDbContext } from "../db/default-context";
import { getSetting, setSetting } from "../db/repositories/settings";
import { migrateLegacyAssets } from "./legacy-assets";
import { purgeLegacyWorkflowRuntimes } from "../workflow/artifacts";

/** 标记 key：值变化表示清理规则版本变化，需要再跑一次 */
const MARKER_KEY = "legacyStartupCleanupVersion";
const CURRENT_VERSION = "1";

export async function runLegacyStartupCleanup(
  userDataDir: string,
): Promise<{ skipped: boolean }> {
  const ctx = getDbContext();
  if (getSetting(ctx, MARKER_KEY) === CURRENT_VERSION) {
    return { skipped: true };
  }
  // 旧版 Nova 主库资产 → Claude 配置（旧目录被移走后本身幂等）
  await migrateLegacyAssets();
  // 旧版 workflow-runs 临时目录（含凭证副本）整目录清理
  await purgeLegacyWorkflowRuntimes(userDataDir);
  setSetting(ctx, MARKER_KEY, CURRENT_VERSION);
  return { skipped: false };
}
