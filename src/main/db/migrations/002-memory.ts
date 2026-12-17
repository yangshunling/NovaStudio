/**
 * 002-memory：全局记忆表（为员工 / 项目记忆预留多态作用域）
 *
 * - memories：一行 = 一条原子偏好；
 * - memory_ingestions：按 (session, scope) 记录抽取水位线；
 * - memory_jobs：抽取 / 整理任务日志与摘要。
 *
 * 不建外键：scope 是多态引用，且现有 sessions.project_id / employee_id
 * 也不建外键；删除清理由业务层固定的清理钩子负责。
 */

import type { Migration } from "./types";

export const memoryMigration: Migration = {
  version: 2,
  name: "002-memory",
  up(conn) {
    conn.exec(`
      -- 记忆条目：一行 = 一条原子偏好
      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        scope_kind TEXT NOT NULL DEFAULT 'global',
        scope_id TEXT NOT NULL DEFAULT '',
        kind TEXT NOT NULL DEFAULT 'other',
        content TEXT NOT NULL,
        importance INTEGER NOT NULL DEFAULT 3,
        pinned INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        source TEXT NOT NULL DEFAULT 'manual',
        source_session_id TEXT,
        source_session_title TEXT,
        source_message_id TEXT,
        source_employee_id TEXT,
        confidence REAL NOT NULL DEFAULT 1,
        content_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        last_used_at INTEGER,
        use_count INTEGER NOT NULL DEFAULT 0
      );

      CREATE INDEX IF NOT EXISTS idx_memories_scope_status
        ON memories (scope_kind, scope_id, status);

      -- 同一作用域内 active 记忆按内容哈希唯一，从库层挡住重复写入
      CREATE UNIQUE INDEX IF NOT EXISTS idx_memories_scope_hash_active
        ON memories (scope_kind, scope_id, content_hash)
        WHERE status = 'active';

      -- 会话删除时反查 / 置空来源引用
      CREATE INDEX IF NOT EXISTS idx_memories_source_session
        ON memories (source_session_id)
        WHERE source_session_id IS NOT NULL;

      -- 每会话抽取水位线：按作用域分别记录，后续扩展员工 / 项目时独立推进
      CREATE TABLE IF NOT EXISTS memory_ingestions (
        session_id TEXT NOT NULL,
        scope_kind TEXT NOT NULL DEFAULT 'global',
        scope_id TEXT NOT NULL DEFAULT '',
        last_message_id TEXT,
        last_message_at INTEGER,
        extracted_at INTEGER,
        last_attempt_at INTEGER,
        last_error TEXT,
        PRIMARY KEY (session_id, scope_kind, scope_id)
      );

      -- 抽取 / 整理任务日志与摘要
      CREATE TABLE IF NOT EXISTS memory_jobs (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        scope_kind TEXT NOT NULL DEFAULT 'global',
        scope_id TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL,
        stats_json TEXT NOT NULL DEFAULT '{}',
        digest_md TEXT,
        error TEXT,
        started_at INTEGER NOT NULL,
        finished_at INTEGER
      );

      CREATE INDEX IF NOT EXISTS idx_memory_jobs_scope_started
        ON memory_jobs (scope_kind, scope_id, started_at DESC);

      -- 每个作用域同一时刻只允许一个整理任务运行
      CREATE UNIQUE INDEX IF NOT EXISTS idx_memory_jobs_one_running_consolidate
        ON memory_jobs (scope_kind, scope_id)
        WHERE kind = 'consolidate' AND status = 'running';
    `);
  },
};
