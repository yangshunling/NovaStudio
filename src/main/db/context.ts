/**
 * SQLite 数据库上下文
 *
 * 一个 DbContext 实例拥有独立的 better-sqlite3 连接与 prepared statement 缓存；
 * 模块本身不持有任何全局可变连接状态，因此可以同时创建多个指向不同数据库的
 * ctx（测试 / 未来只读副本），互不干扰。
 *
 * 主进程唯一默认上下文由 default-context.ts 在启动时绑定；repository 函数
 * 一律显式接收 ctx，不在这里做隐式全局查找。
 */

import type Database from "better-sqlite3";
import { loadBetterSqlite3 } from "../native-sqlite";

/** 单个上下文内 prepared statement 缓存的 LRU 上限 */
export const STMT_CACHE_MAX = 256;

export interface DbContext {
  /** 底层 better-sqlite3 连接（动态 SQL / 事务 / 元信息使用） */
  readonly db: Database.Database;
  /** prepare 的缓存包装：重复 SQL 命中同一 Statement，避免反复编译 */
  prepare(sql: string): Database.Statement;
  exec(sql: string): Database.Database;
  /** 在事务中执行 fn 并立即运行；嵌套调用由 better-sqlite3 转为 savepoint */
  transaction<T>(fn: () => T): T;
  pragma(source: string, options?: Database.PragmaOptions): unknown;
  /** 关闭连接并清空语句缓存；重复调用无副作用 */
  close(): void;
}

/**
 * 创建独立上下文并打开连接。
 *
 * 连接级 pragma（WAL + 外键）跟随上下文创建执行；旧库备份重建后需要创建
 * 新上下文重新应用。
 */
export function createDbContext(path: string): DbContext {
  const BetterSqlite3 = loadBetterSqlite3();
  const db = new BetterSqlite3(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  /**
   * 本实例的 prepared statement 缓存（带 LRU 上限）。
   *
   * SQL 全是固定字面量（从各 repository 来），数量有界；但给个上限可以兜底
   * 未来有人写了动态拼接（例如 LIKE 里塞用户输入）导致缓存无限膨胀。
   */
  const stmtCache = new Map<string, Database.Statement>();
  let closed = false;

  function prepare(sql: string): Database.Statement {
    if (closed) throw new Error("Database context is closed");
    const cached = stmtCache.get(sql);
    if (cached !== undefined) {
      // 命中则移到末尾，维持 LRU 顺序
      stmtCache.delete(sql);
      stmtCache.set(sql, cached);
      return cached;
    }
    const statement = db.prepare(sql);
    stmtCache.set(sql, statement);
    if (stmtCache.size > STMT_CACHE_MAX) {
      // 超过上限时淘汰最久未使用的（Map 插入顺序首部）
      const oldestKey = stmtCache.keys().next().value;
      if (oldestKey !== undefined) stmtCache.delete(oldestKey);
    }
    return statement;
  }

  function exec(sql: string): Database.Database {
    if (closed) throw new Error("Database context is closed");
    return db.exec(sql);
  }

  function transaction<T>(fn: () => T): T {
    if (closed) throw new Error("Database context is closed");
    return db.transaction(fn)();
  }

  function pragma(source: string, options?: Database.PragmaOptions): unknown {
    if (closed) throw new Error("Database context is closed");
    return db.pragma(source, options);
  }

  function close(): void {
    if (closed) return;
    closed = true;
    stmtCache.clear();
    db.close();
  }

  return { db, prepare, exec, transaction, pragma, close };
}
