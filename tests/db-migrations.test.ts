import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import type { DbContext } from "../src/main/db/context.ts";

/**
 * 增量迁移框架测试。
 *
 * better-sqlite3 原生模块在仓库里按 Electron ABI 编译，普通 node --test 无法加载；
 * 这里用 Node 内置的 node:sqlite（Node 24+，缺失时自动跳过）作为 SQLite 引擎，
 * 通过一个薄适配层提供 runner 用到的 pragma / transaction 接口。
 * 迁移模块本身只依赖类型，不含运行时原生依赖，可用 esbuild 打包后加载。
 */
const bundled = await build({
  entryPoints: [
    fileURLToPath(new URL("../src/main/db/migrations/index.ts", import.meta.url)),
  ],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  logLevel: "silent",
});
const api = (await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`
)) as typeof import("../src/main/db/migrations/index.ts");

const { MIGRATIONS, runMigrations } = api;
type RawDb = InstanceType<typeof import("node:sqlite").DatabaseSync>;
type Migration = typeof MIGRATIONS[number];

let DatabaseSyncCtor: typeof import("node:sqlite").DatabaseSync | undefined;
try {
  DatabaseSyncCtor = (await import("node:sqlite")).DatabaseSync;
} catch {
  DatabaseSyncCtor = undefined;
}
const dbTest = DatabaseSyncCtor ? test : test.skip;

function openRaw(): RawDb {
  if (!DatabaseSyncCtor) throw new Error("node:sqlite unavailable");
  return new DatabaseSyncCtor(":memory:");
}

/** 把 node:sqlite 适配成 runner / 迁移用到的 DbContext 最小接口 */
function adapt(raw: RawDb): DbContext {
  let depth = 0;
  const adapter = {
    prepare(sql: string) {
      const stmt = raw.prepare(sql);
      return {
        all: (...args: unknown[]) => stmt.all(...(args as never[])),
        get: (...args: unknown[]) => stmt.get(...(args as never[])),
        run: (...args: unknown[]) => stmt.run(...(args as never[])),
      };
    },
    exec(sql: string): void {
      raw.exec(sql);
    },
    pragma(source: string, options?: { simple?: boolean }) {
      if (source.includes("=")) {
        raw.exec(`PRAGMA ${source}`);
        return undefined;
      }
      const stmt = raw.prepare(`PRAGMA ${source}`);
      if (options?.simple) {
        const row = stmt.get() as Record<string, unknown> | undefined;
        return row ? Object.values(row)[0] : undefined;
      }
      return stmt.all();
    },
    transaction<T>(fn: () => T): T {
      const savepoint = depth > 0 ? `nova_sp_${depth}` : null;
      raw.exec(savepoint ? `SAVEPOINT ${savepoint}` : "BEGIN");
      depth += 1;
      try {
        const result = fn();
        depth -= 1;
        raw.exec(savepoint ? `RELEASE ${savepoint}` : "COMMIT");
        return result;
      } catch (error) {
        depth -= 1;
        try {
          raw.exec(
            savepoint
              ? `ROLLBACK TO ${savepoint}; RELEASE ${savepoint}`
              : "ROLLBACK",
          );
        } catch {
          // 回滚失败时保留原始错误
        }
        throw error;
      }
    },
    close(): void {
      raw.close();
    },
  };
  const bridge = {
    ...adapter,
    exec(sql: string) {
      adapter.exec(sql);
      return bridge as unknown as DbContext["db"];
    },
    db: adapter as unknown as DbContext["db"],
  };
  return bridge as unknown as DbContext;
}

function rows(raw: RawDb, sql: string, ...args: unknown[]): Array<Record<string, unknown>> {
  return (raw.prepare(sql).all(...(args as never[])) as Array<Record<string, unknown>>).map(
    (row) => ({ ...row }),
  );
}

function userVersion(raw: RawDb): number {
  const row = raw.prepare("PRAGMA user_version").get() as { user_version: number };
  return row.user_version;
}

function migrationVersions(raw: RawDb): number[] {
  return rows(raw, "SELECT version FROM schema_migrations ORDER BY version").map(
    (row) => Number(row.version),
  );
}

/** 造一个没有 schema_migrations 记录的历史 v1 库（模拟本版本之前的已发布库） */
function seedLegacyV1(raw: RawDb): void {
  // 只执行 001 基线，模拟引入迁移机制前的历史 v1 库（此时还没有 002 记忆表）
  runMigrations(adapt(raw), [MIGRATIONS[0]]);
  raw.exec("DROP TABLE schema_migrations");
  raw.exec("PRAGMA user_version = 1");
}

dbTest("全新安装：执行全部迁移并记录 schema_migrations", () => {
  const raw = openRaw();
  const { report } = runMigrations(adapt(raw), MIGRATIONS);

  assert.deepEqual(
    { ...report, applied: [...report.applied] },
    {
      fromVersion: 0,
      toVersion: MIGRATIONS.length,
      applied: MIGRATIONS.map((migration) => migration.version),
      baselineAdopted: false,
      legacyReset: false,
    },
  );
  assert.equal(userVersion(raw), MIGRATIONS.length);
  assert.deepEqual(
    rows(raw, "SELECT version, name FROM schema_migrations ORDER BY version"),
    MIGRATIONS.map((migration) => ({
      version: migration.version,
      name: migration.name,
    })),
  );
  const tables = rows(
    raw,
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
  ).map((row) => row.name);
  for (const expected of [
    "projects",
    "sessions",
    "messages",
    "usage_events",
    "todos",
    "prompts",
    "workflows",
    "workflow_runs",
    "digital_employees",
    "memories",
    "memory_ingestions",
    "memory_jobs",
  ]) {
    assert.ok(tables.includes(expected), `缺少表 ${expected}`);
  }
  // 003 迁移已移除知识库全文搜索索引表
  for (const removed of ["knowledge_documents", "knowledge_fts"]) {
    assert.ok(!tables.includes(removed), `表 ${removed} 应已被移除`);
  }

  // 再次启动：幂等，不再执行任何迁移
  const second = runMigrations(adapt(raw), MIGRATIONS);
  assert.deepEqual([...second.report.applied], []);
  assert.equal(second.report.baselineAdopted, false);
  assert.deepEqual(
    migrationVersions(raw),
    MIGRATIONS.map((migration) => migration.version),
  );
});

dbTest("历史 v1 库（有数据、无 schema_migrations）原地采纳基线，不备份重建", () => {
  const raw = openRaw();
  seedLegacyV1(raw);
  raw
    .prepare(
      "INSERT INTO projects (id, name, cwd, sort_order, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?)",
    )
    .run("p1", "老项目", "/tmp/p1", 10, 20);
  raw
    .prepare(
      "INSERT INTO settings (key, value) VALUES ('theme', 'dark')",
    )
    .run();

  let resetCalled = false;
  const { report } = runMigrations(adapt(raw), MIGRATIONS, {
    resetLegacyDatabase: () => {
      resetCalled = true;
      throw new Error("历史 v1 库不应触发备份重建");
    },
  });

  assert.equal(resetCalled, false);
  assert.equal(report.baselineAdopted, true);
  assert.equal(report.legacyReset, false);
  assert.deepEqual(
    [...report.applied],
    MIGRATIONS.slice(1).map((migration) => migration.version),
  );
  assert.equal(userVersion(raw), MIGRATIONS.length);
  assert.deepEqual(
    migrationVersions(raw),
    MIGRATIONS.map((migration) => migration.version),
  );
  // 002 记忆表在沿用基线后自动补齐
  const adoptedTables = rows(
    raw,
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'memor%'",
  ).map((row) => row.name);
  for (const expected of ["memories", "memory_ingestions", "memory_jobs"]) {
    assert.ok(adoptedTables.includes(expected), `缺少表 ${expected}`);
  }
  assert.deepEqual(
    rows(raw, "SELECT id, name, cwd FROM projects"),
    [{ id: "p1", name: "老项目", cwd: "/tmp/p1" }],
  );
  assert.deepEqual(rows(raw, "SELECT value FROM settings WHERE key = 'theme'"), [
    { value: "dark" },
  ]);
});

dbTest("早期 v1 库缺失的列与排序序号在采纳基线时补齐", () => {
  const raw = openRaw();
  // 模拟旧版本 v1：projects 还没有 sort_order，settings 里也没有迁移标记
  raw.exec(`
    CREATE TABLE projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      cwd TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO projects (id, name, cwd, created_at, updated_at)
      VALUES ('old', '旧', '/old', 1, 100), ('new', '新', '/new', 2, 200);
    PRAGMA user_version = 1;
  `);

  const { report } = runMigrations(adapt(raw), MIGRATIONS, {
    resetLegacyDatabase: () => {
      throw new Error("不应触发备份重建");
    },
  });

  assert.equal(report.baselineAdopted, true);
  assert.deepEqual(
    [...report.applied],
    MIGRATIONS.slice(1).map((migration) => migration.version),
  );
  const columns = rows(raw, "PRAGMA table_info(projects)").map((row) => row.name);
  assert.ok(columns.includes("sort_order"));
  // 按升级前顺序（updated_at DESC）回填：新的排 0，旧的排 1
  assert.deepEqual(
    rows(raw, "SELECT id, sort_order FROM projects ORDER BY sort_order"),
    [
      { id: "new", sort_order: 0 },
      { id: "old", sort_order: 1 },
    ],
  );
  // 其他表也由基线建出，旧数据保留
  assert.ok(rows(raw, "SELECT name FROM sqlite_master WHERE name = 'sessions'").length === 1);
});

dbTest("无版本号旧库（user_version=0 且有表）仍走备份重建回调", () => {
  const oldRaw = openRaw();
  oldRaw.exec("CREATE TABLE legacy_notes (id TEXT PRIMARY KEY, note TEXT); PRAGMA user_version = 0;");

  let resetCalls = 0;
  const freshRaw = openRaw();
  const { ctx, report } = runMigrations(adapt(oldRaw), MIGRATIONS, {
    resetLegacyDatabase: () => {
      resetCalls += 1;
      return adapt(freshRaw);
    },
  });
  assert.ok(ctx);
  assert.equal(resetCalls, 1);
  assert.equal(report.legacyReset, true);
  assert.equal(report.baselineAdopted, false);
  assert.deepEqual(
    [...report.applied],
    MIGRATIONS.map((migration) => migration.version),
  );
  assert.equal(userVersion(freshRaw), MIGRATIONS.length);
  assert.deepEqual(
    migrationVersions(freshRaw),
    MIGRATIONS.map((migration) => migration.version),
  );
  assert.equal(
    rows(freshRaw, "SELECT name FROM sqlite_master WHERE name = 'legacy_notes'").length,
    0,
  );
  assert.ok(rows(freshRaw, "SELECT name FROM sqlite_master WHERE name = 'projects'").length === 1);
});

dbTest("更高的 user_version 抛 schemaTooNew 且不触发重建", () => {
  const raw = openRaw();
  raw.exec("CREATE TABLE projects (id TEXT PRIMARY KEY); PRAGMA user_version = 99;");
  let resetCalled = false;
  assert.throws(
    () =>
      runMigrations(adapt(raw), MIGRATIONS, {
        resetLegacyDatabase: () => {
          resetCalled = true;
          return adapt(raw);
        },
      }),
    (error: Error) =>
      error.message.includes("99") &&
      error.message.includes(String(MIGRATIONS.length)),
  );
  assert.equal(resetCalled, false);
});

dbTest("schema_migrations 记录比当前支持版本更新时抛 schemaTooNew", () => {
  const raw = openRaw();
  raw.exec(`
    CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL);
    INSERT INTO schema_migrations VALUES (1, '001-initial', 1), (99, '099-future', 2);
    PRAGMA user_version = 99;
  `);
  assert.throws(
    () => runMigrations(adapt(raw), MIGRATIONS),
    (error: Error) => error.message.includes("99"),
  );
});

dbTest("未知迁移状态（名称不匹配 / user_version 高于记录）抛出明确错误", () => {
  const badName = openRaw();
  badName.exec(`
    CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL);
    INSERT INTO schema_migrations VALUES (1, 'renamed', 1);
    PRAGMA user_version = 1;
  `);
  assert.throws(
    () => runMigrations(adapt(badName), MIGRATIONS),
    /未知的数据库迁移状态/,
  );

  const aheadPragma = openRaw();
  runMigrations(adapt(aheadPragma), MIGRATIONS);
  const nextVersion = MIGRATIONS.length + 1;
  const future = [
    ...MIGRATIONS,
    {
      version: nextVersion,
      name: `${String(nextVersion).padStart(3, "0")}-future`,
      up: () => undefined,
    },
  ];
  aheadPragma.exec(`PRAGMA user_version = ${nextVersion};`);
  assert.throws(
    () => runMigrations(adapt(aheadPragma), future),
    /未知的数据库迁移状态/,
  );
});

dbTest("迁移列表版本必须从 1 连续递增", () => {
  const raw = openRaw();
  const broken = [
    MIGRATIONS[0],
    { version: 3, name: "003-gap", up: () => undefined },
  ];
  assert.throws(
    () => runMigrations(adapt(raw), broken as unknown as typeof MIGRATIONS),
    /连续递增/,
  );
});

dbTest("后续增量迁移只执行新增版本并保留用户数据", () => {
  const raw = openRaw();
  seedLegacyV1(raw);
  raw
    .prepare(
      "INSERT INTO projects (id, name, cwd, sort_order, created_at, updated_at) VALUES ('p1', '项目', '/p1', 0, 1, 2)",
    )
    .run();

  const nextVersion = MIGRATIONS.length + 1;
  const addFlag: Migration = {
    version: nextVersion,
    name: `${String(nextVersion).padStart(3, "0")}-add-flag`,
    up(conn) {
      conn.exec("ALTER TABLE projects ADD COLUMN flag TEXT NOT NULL DEFAULT ''");
      conn.prepare("UPDATE projects SET flag = ? WHERE id = ?").run("migrated", "p1");
    },
  };
  const migrations = [...MIGRATIONS, addFlag];
  const { report } = runMigrations(adapt(raw), migrations);

  assert.equal(report.baselineAdopted, true);
  assert.deepEqual(
    [...report.applied],
    migrations.slice(1).map((migration) => migration.version),
  );
  assert.equal(userVersion(raw), nextVersion);
  assert.deepEqual(
    migrationVersions(raw),
    migrations.map((migration) => migration.version),
  );
  assert.deepEqual(rows(raw, "SELECT id, name, flag FROM projects"), [
    { id: "p1", name: "项目", flag: "migrated" },
  ]);

  // 再次启动不再执行
  const again = runMigrations(adapt(raw), migrations);
  assert.deepEqual([...again.report.applied], []);
});

dbTest("迁移失败时整体回滚，不留下半截结构或版本记录", () => {
  const raw = openRaw();
  seedLegacyV1(raw);
  raw
    .prepare(
      "INSERT INTO projects (id, name, cwd, sort_order, created_at, updated_at) VALUES ('p1', '项目', '/p1', 0, 1, 2)",
    )
    .run();

  const nextVersion = MIGRATIONS.length + 1;
  const failing: Migration = {
    version: nextVersion,
    name: `${String(nextVersion).padStart(3, "0")}-failing`,
    up(conn) {
      conn.exec("ALTER TABLE projects ADD COLUMN half_done TEXT");
      conn.prepare("UPDATE projects SET half_done = 'x' WHERE id = 'p1'").run();
      throw new Error("boom");
    },
  };
  assert.throws(
    () => runMigrations(adapt(raw), [...MIGRATIONS, failing]),
    /boom/,
  );

  // 已成功应用的 002 保留，失败的 003 整体回滚
  assert.equal(userVersion(raw), MIGRATIONS.length);
  assert.deepEqual(
    migrationVersions(raw),
    MIGRATIONS.map((migration) => migration.version),
  );
  const columns = rows(raw, "PRAGMA table_info(projects)").map((row) => row.name);
  assert.ok(!columns.includes("half_done"), "失败的 DDL 应随事务回滚");
  assert.deepEqual(rows(raw, "SELECT id, name FROM projects"), [
    { id: "p1", name: "项目" },
  ]);
});

dbTest("008 回填数字团队历史用量：群聊会话的 chat 行改记为 group", () => {
  const raw = openRaw();
  // 先停在 007，模拟升级前已产生的账本数据
  runMigrations(adapt(raw), MIGRATIONS.slice(0, 7));
  raw.exec(`
    INSERT INTO sessions (id, agent_id, title, cwd, source, created_at, updated_at)
    VALUES ('s-chat', 'claude', '普通会话', '/p', 'chat', 1, 1),
           ('s-group', 'claude', '团队', '/p', 'group', 1, 1);
    INSERT INTO usage_events (session_id, source, created_at) VALUES
           ('s-chat', 'chat', 10),
           ('s-group', 'chat', 20),
           ('s-group', 'workflow', 30);
  `);

  runMigrations(adapt(raw), MIGRATIONS);

  assert.deepEqual(
    rows(raw, "SELECT session_id, source, created_at FROM usage_events ORDER BY created_at"),
    [
      { session_id: "s-chat", source: "chat", created_at: 10 },
      { session_id: "s-group", source: "group", created_at: 20 },
      { session_id: "s-group", source: "workflow", created_at: 30 },
    ],
  );
});
