/**
 * 增量迁移的类型定义
 *
 * 迁移按 version 升序排列，version 必须从 1 开始连续递增；
 * 每个迁移的 version 同时作为 `PRAGMA user_version` 的兼容标记。
 */

import type { DbContext } from "../context";

/** 迁移执行时拿到的数据库上下文（拥有独立连接与语句缓存） */
export type DbConnection = DbContext;

export interface Migration {
  /** 递增的整数版本号，从 1 开始连续编号，且与数组下标 + 1 一致 */
  version: number;
  /** 稳定且唯一的迁移名，记录在 schema_migrations.name 中用于校验 */
  name: string;
  /**
   * 执行迁移本身。
   *
   * 由 runner 包在事务里执行，并与 schema_migrations 记录 / user_version
   * 更新一起提交；失败时整体回滚。
   */
  up(ctx: DbConnection): void;
}

export interface AppliedMigrationRow {
  version: number;
  name: string;
  applied_at: number;
}

export interface RunMigrationsOptions {
  /** 时间戳来源，测试可注入；默认 Date.now */
  now?: () => number;
  /**
   * 发版前旧库（user_version = 0 但已有用户表）的处理回调：
   * 负责备份旧库文件并重新打开连接，返回新连接。
   * 保持旧行为——改名备份后按当前 schema 重建，避免半新半旧结构共存。
   */
  resetLegacyDatabase?: (ctx: DbConnection) => DbConnection;
}

export interface MigrationRunReport {
  /** 执行前读到的 user_version */
  fromVersion: number;
  /** 执行后对应的最新迁移版本 */
  toVersion: number;
  /** 本次实际执行（up 已运行）的迁移版本 */
  applied: number[];
  /** 是否识别为已有基线旧库并补齐了 schema_migrations 记录 */
  baselineAdopted: boolean;
  /** 是否触发了旧库备份重建 */
  legacyReset: boolean;
}
