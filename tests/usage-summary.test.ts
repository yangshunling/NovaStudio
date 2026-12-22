import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "esbuild";

/**
 * 用量聚合服务与历史 message_count 校正回归测试。
 *
 * 与 db-context.test.ts 相同：用 node:sqlite 兼容层替换 better-sqlite3，
 * 打包真实 repository / migration / summary 源码后加载。
 */
const SHIM_SOURCE = `
let DatabaseSyncCtor = null;
try {
  const sqlite = await import("node:sqlite");
  DatabaseSyncCtor = sqlite.DatabaseSync;
} catch {
  DatabaseSyncCtor = null;
}

export default class Database {
  constructor(filename) {
    if (!DatabaseSyncCtor) throw new Error("node:sqlite unavailable");
    this.raw = new DatabaseSyncCtor(filename);
    this._depth = 0;
  }
  pragma(source, options) {
    if (source.includes("=")) {
      this.raw.exec(\`PRAGMA \${source}\`);
      return undefined;
    }
    const stmt = this.raw.prepare(\`PRAGMA \${source}\`);
    if (options && options.simple) {
      const row = stmt.get();
      return row ? Object.values(row)[0] : undefined;
    }
    return stmt.all().map((row) => ({ ...row }));
  }
  exec(sql) {
    this.raw.exec(sql);
    return this;
  }
  prepare(sql) {
    const stmt = this.raw.prepare(sql);
    return {
      all: (...args) => stmt.all(...args).map((row) => ({ ...row })),
      get: (...args) => {
        const row = stmt.get(...args);
        return row ? { ...row } : undefined;
      },
      run: (...args) => stmt.run(...args),
      database: this,
    };
  }
  transaction(fn) {
    const db = this;
    return (...args) => {
      const depth = db._depth;
      const savepoint = depth > 0 ? \`nova_sp_\${depth}\` : null;
      db.raw.exec(savepoint ? \`SAVEPOINT \${savepoint}\` : "BEGIN");
      db._depth = depth + 1;
      try {
        const result = fn(...args);
        db._depth = depth;
        db.raw.exec(savepoint ? \`RELEASE \${savepoint}\` : "COMMIT");
        return result;
      } catch (error) {
        db._depth = depth;
        try {
          db.raw.exec(
            savepoint
              ? \`ROLLBACK TO \${savepoint}; RELEASE \${savepoint}\`
              : "ROLLBACK",
          );
        } catch {
          // 保留原始错误
        }
        throw error;
      }
    };
  }
  close() {
    this.raw.close();
    return this;
  }
}
`;

const sqliteShimPlugin: Plugin = {
  name: "node-sqlite-shim",
  setup(buildApi) {
    buildApi.onResolve({ filter: /^better-sqlite3$/ }, () => ({
      path: "better-sqlite3",
      namespace: "sqlite-shim",
    }));
    buildApi.onLoad({ filter: /.*/, namespace: "sqlite-shim" }, () => ({
      contents: SHIM_SOURCE,
      loader: "js",
    }));
  },
};

const rootDir = fileURLToPath(new URL("..", import.meta.url));
const bundled = await build({
  stdin: {
    contents: [
      'export { createDbContext } from "./src/main/db/context.ts";',
      'export { createSession, saveSessionMessage, getSession } from "./src/main/db/repositories/sessions.ts";',
      'export { MIGRATIONS, runMigrations } from "./src/main/db/migrations/index.ts";',
      'export { recordUsageEvent } from "./src/main/db/repositories/usage.ts";',
      'export { buildUsageSummary, buildUsageFacets, clearUsageSummaryCache } from "./src/main/usage/summary.ts";',
      'export { repairSessionMessageCounts } from "./src/main/db/repair.ts";',
    ].join("\n"),
    resolveDir: rootDir,
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  logLevel: "silent",
  plugins: [sqliteShimPlugin],
});

type ContextApi = {
  createDbContext: typeof import("../src/main/db/context.ts").createDbContext;
  createSession: typeof import("../src/main/db/repositories/sessions.ts").createSession;
  saveSessionMessage: typeof import("../src/main/db/repositories/sessions.ts").saveSessionMessage;
  getSession: typeof import("../src/main/db/repositories/sessions.ts").getSession;
  MIGRATIONS: typeof import("../src/main/db/migrations/index.ts").MIGRATIONS;
  runMigrations: typeof import("../src/main/db/migrations/index.ts").runMigrations;
  recordUsageEvent: typeof import("../src/main/db/repositories/usage.ts").recordUsageEvent;
  buildUsageSummary: typeof import("../src/main/usage/summary.ts").buildUsageSummary;
  buildUsageFacets: typeof import("../src/main/usage/summary.ts").buildUsageFacets;
  clearUsageSummaryCache: typeof import("../src/main/usage/summary.ts").clearUsageSummaryCache;
  repairSessionMessageCounts: typeof import("../src/main/db/repair.ts").repairSessionMessageCounts;
};

const api = (await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`
)) as ContextApi;

let DatabaseSyncCtor: typeof import("node:sqlite").DatabaseSync | undefined;
try {
  DatabaseSyncCtor = (await import("node:sqlite")).DatabaseSync;
} catch {
  DatabaseSyncCtor = undefined;
}
const dbTest = DatabaseSyncCtor ? test : test.skip;

const local = (
  year: number,
  month: number,
  day: number,
  hours = 0,
  minutes = 0,
): number => new Date(year, month - 1, day, hours, minutes).getTime();

function setup() {
  const ctx = api.createDbContext(":memory:");
  api.runMigrations(ctx, api.MIGRATIONS);
  api.clearUsageSummaryCache();
  const now = local(2026, 12, 16, 12, 0);
  const sessionA = api.createSession(ctx, "claude", null, "/tmp/a", "会话 A");
  const sessionB = api.createSession(ctx, "claude", null, "/tmp/b", "会话 B");

  api.recordUsageEvent(ctx, {
    sessionId: sessionA.id,
    projectId: null,
    source: "chat",
    employeeId: null,
    agentId: "claude",
    model: "claude-x",
    tokens: { input: 100, cacheRead: 20, cacheWrite: 5, output: 30, total: 155 },
    costUsd: 0.5,
    durationMs: 1000,
    createdAt: local(2026, 12, 16, 10, 15),
  });
  api.recordUsageEvent(ctx, {
    sessionId: sessionB.id,
    projectId: null,
    source: "workflow",
    employeeId: null,
    agentId: "claude",
    model: "claude-y",
    tokens: { input: 120, cacheRead: 0, cacheWrite: 0, output: 80, total: 200 },
    costUsd: null,
    durationMs: 2000,
    createdAt: local(2026, 12, 16, 11, 5),
  });
  return { ctx, now, sessionA, sessionB };
}

dbTest("今日用量：总量 / 时间桶 / 热力图 / 来源分布口径正确", () => {
  const { ctx, now, sessionA } = setup();
  try {
    const summary = api.buildUsageSummary(
      ctx,
      { range: "today", source: "all", employeeId: "all", model: "all" },
      { now, locale: "zh-CN" },
    );
    assert.equal(summary.totals.turns, 2);
    assert.equal(summary.totals.sessions, 2);
    assert.equal(summary.totals.tokens.total, 355);
    assert.equal(summary.totals.tokens.input, 220);

    // 今日按小时出桶，只生成 0 点到当前时刻（12:00 共 13 个桶）
    assert.equal(summary.buckets.length, 13);
    const hour10 = summary.buckets[10];
    const hour11 = summary.buckets[11];
    assert.equal(hour10.tokens.total, 155);
    assert.equal(hour11.tokens.total, 200);

    const weekday = new Date(now).getDay();
    assert.equal(summary.hourMatrix.cells[weekday][10], 155);
    assert.equal(summary.hourMatrix.cells[weekday][11], 200);
    assert.equal(summary.hourMatrix.total, 355);
    assert.equal(summary.hourMatrix.max, 200);

    const sourceMap = new Map(summary.bySource.map((row) => [row.id, row.tokens]));
    assert.equal(sourceMap.get("chat"), 155);
    assert.equal(sourceMap.get("workflow"), 200);
    assert.equal(sourceMap.get("automation"), 0);
    assert.equal(sourceMap.get("group"), 0);

    assert.equal(summary.topSessions[0]?.id, sessionA.id);
    assert.equal(summary.topSessions[0]?.label, "会话 A");
  } finally {
    ctx.close();
  }
});

dbTest("非今日范围：热力图按 星期 × 小时 聚合，跨天同一时段累加", () => {
  const { ctx, now } = setup();
  try {
    // 3 天前的 10:30 再加一笔：7 天范围应落在与今日不同的星期格子
    const earlier = local(2026, 12, 13, 10, 30);
    api.recordUsageEvent(ctx, {
      sessionId: null,
      projectId: null,
      source: "chat",
      employeeId: null,
      agentId: "claude",
      model: "claude-x",
      tokens: { input: 40, cacheRead: 0, cacheWrite: 0, output: 10, total: 50 },
      costUsd: 0.1,
      durationMs: 500,
      createdAt: earlier,
    });
    const summary = api.buildUsageSummary(
      ctx,
      { range: "7d", source: "all", employeeId: "all", model: "all" },
      { now, locale: "zh-CN" },
    );
    const weekdayNow = new Date(now).getDay();
    const weekdayEarlier = new Date(earlier).getDay();
    assert.equal(summary.hourMatrix.cells[weekdayNow][10], 155);
    assert.equal(summary.hourMatrix.cells[weekdayEarlier][10], 50);
    assert.equal(summary.hourMatrix.total, 405);
    assert.equal(summary.totals.tokens.total, 405);
  } finally {
    ctx.close();
  }
});

dbTest("筛选条件生效且筛选选项不受当前筛选影响", () => {
  const { ctx, now } = setup();
  try {
    const workflowOnly = api.buildUsageSummary(
      ctx,
      { range: "today", source: "workflow", employeeId: "all", model: "all" },
      { now, locale: "zh-CN", cache: false },
    );
    assert.equal(workflowOnly.totals.turns, 1);
    assert.equal(workflowOnly.totals.tokens.total, 200);

    const facets = api.buildUsageFacets(ctx, "today", {
      now,
      locale: "zh-CN",
      cache: false,
    });
    assert.deepEqual(
      facets.models.map((item) => item.value).sort(),
      ["claude-x", "claude-y"],
    );
    assert.equal(facets.employees[0]?.value, "__none__");
  } finally {
    ctx.close();
  }
});

dbTest("摘要缓存：短 TTL 内复用，账本新增后自动失效", () => {
  const { ctx, now } = setup();
  try {
    const query = { range: "today", source: "all", employeeId: "all", model: "all" };
    const first = api.buildUsageSummary(ctx, query, { now, locale: "zh-CN" });
    const second = api.buildUsageSummary(ctx, query, { now: now + 500, locale: "zh-CN" });
    assert.equal(second, first, "缓存命中应返回同一对象");

    api.recordUsageEvent(ctx, {
      sessionId: null,
      projectId: null,
      source: "chat",
      employeeId: null,
      agentId: "claude",
      model: "claude-x",
      tokens: { input: 10, cacheRead: 0, cacheWrite: 0, output: 5, total: 15 },
      costUsd: 0.01,
      durationMs: 100,
      createdAt: local(2026, 12, 16, 11, 30),
    });
    const third = api.buildUsageSummary(ctx, query, { now: now + 600, locale: "zh-CN" });
    assert.notEqual(third, first, "新增账本后缓存必须失效");
    assert.equal(third.totals.turns, 3);
    assert.equal(third.totals.tokens.total, 370);
  } finally {
    ctx.close();
  }
});

dbTest("repairSessionMessageCounts 按真实消息数校正且不统计 system 提示", () => {
  const { ctx } = setup();
  try {
    const session = api.createSession(ctx, "claude", null, "/tmp/c", "会话 C");
    const message = (id: string, role: "user" | "assistant" | "system") => ({
      id,
      role,
      content: [{ type: "text" as const, content: id }],
      timestamp: 1,
    });
    api.saveSessionMessage(ctx, session.id, message("m1", "user"));
    api.saveSessionMessage(ctx, session.id, message("m2", "assistant"));
    api.saveSessionMessage(ctx, session.id, message("m3", "system"));
    ctx.prepare("UPDATE sessions SET message_count = ? WHERE id = ?").run(0, session.id);

    assert.equal(api.repairSessionMessageCounts(ctx), 1);
    assert.equal(api.getSession(ctx, session.id)?.messageCount, 2);
    // 幂等：再次执行不再修改
    assert.equal(api.repairSessionMessageCounts(ctx), 0);
  } finally {
    ctx.close();
  }
});
