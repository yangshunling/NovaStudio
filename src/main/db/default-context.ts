/**
 * 主进程默认数据库上下文
 *
 * 显式的单例访问入口：由 schema.ts 在 initDatabase() 时绑定唯一实例，
 * 进程退出时关闭并清空。业务模块通过 getDbContext() 取当前上下文，
 * 测试 / 工具代码则直接使用 createDbContext() 创建独立实例，不依赖这里。
 */

import type { DbContext } from "./context";
import { t } from "../i18n";

let defaultContext: DbContext | null = null;

/** 绑定主进程默认上下文（启动 / 旧库重建后调用） */
export function setDefaultDbContext(ctx: DbContext): void {
  defaultContext = ctx;
}

/** 取当前默认上下文；未初始化时直接报错，避免出现难以定位的空指针 */
export function getDbContext(): DbContext {
  if (!defaultContext) throw new Error(t("shell.main.db.notInitialized"));
  return defaultContext;
}

/** 关闭并清空默认上下文；重复调用无副作用（退出流程的关库步骤） */
export function closeDatabase(): void {
  const ctx = defaultContext;
  defaultContext = null;
  ctx?.close();
}
