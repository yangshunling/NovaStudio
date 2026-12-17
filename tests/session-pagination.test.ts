import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "esbuild";

/**
 * 会话消息分页锚点回归测试。
 *
 * 与 db-context.test.ts 相同：better-sqlite3 原生模块按 Electron ABI 编译，
 * 用 node:sqlite 提供最小兼容层，再打包加载真实 repository / migration 源码。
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
          // 回滚失败时保留原始错误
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
      'export { createSession, saveSessionMessage, readSessionMessagesPage } from "./src/main/db/repositories/sessions.ts";',
      'export { MIGRATIONS, runMigrations } from "./src/main/db/migrations/index.ts";',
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
  readSessionMessagesPage: typeof import("../src/main/db/repositories/sessions.ts").readSessionMessagesPage;
  MIGRATIONS: typeof import("../src/main/db/migrations/index.ts").MIGRATIONS;
  runMigrations: typeof import("../src/main/db/migrations/index.ts").runMigrations;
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

function setup() {
  const ctx = api.createDbContext(":memory:");
  api.runMigrations(ctx, api.MIGRATIONS);
  const sessionA = api.createSession(ctx, "claude", null, "/tmp/a", "会话 A");
  const sessionB = api.createSession(ctx, "claude", null, "/tmp/b", "会话 B");
  const timestamp = 1_700_000_000_000;

  const message = (id: string, role: "user" | "assistant") => ({
    id,
    role,
    content: [{ type: "text", text: id }] as unknown as import("../src/shared/types.ts").AgentEvent[],
    timestamp,
  });

  // 先写入会话 B 的消息（rowid 最小），再写入 A 的 4 条同毫秒消息，
  // 这样若误用 B 的锚点会定位到 A 的所有消息之前，直接暴露跨会话锚点泄漏。
  api.saveSessionMessage(ctx, sessionB.id, message("b1", "user"));
  for (const id of ["a1", "a2", "a3", "a4"]) {
    api.saveSessionMessage(ctx, sessionA.id, message(id, id === "a1" ? "user" : "assistant"));
  }
  return { ctx, sessionA, sessionB, timestamp };
}

const ids = (page: { messages: Array<{ id: string }> } | null) =>
  page ? page.messages.map((m) => m.id) : null;

dbTest("同一会话内以 beforeMessageId 为锚点返回严格更早的消息（同毫秒按 rowid 定位）", () => {
  const { ctx, sessionA } = setup();
  try {
    const page = api.readSessionMessagesPage(ctx, sessionA.id, {
      limit: 2,
      beforeMessageId: "a3",
    });
    assert.deepEqual(ids(page), ["a1", "a2"]);
    assert.equal(page?.hasMore, false);

    const laterPage = api.readSessionMessagesPage(ctx, sessionA.id, {
      limit: 2,
      beforeMessageId: "a4",
    });
    assert.deepEqual(ids(laterPage), ["a2", "a3"]);
    assert.equal(laterPage?.hasMore, true);

    const firstAnchor = api.readSessionMessagesPage(ctx, sessionA.id, {
      limit: 2,
      beforeMessageId: "a1",
    });
    assert.equal(firstAnchor, null);
  } finally {
    ctx.close();
  }
});

dbTest("跨会话 beforeMessageId 不参与本会话定位，回退到最新一页", () => {
  const { ctx, sessionA } = setup();
  try {
    const page = api.readSessionMessagesPage(ctx, sessionA.id, {
      limit: 2,
      beforeMessageId: "b1",
    });
    // b1 属于会话 B：不能用作 A 的锚点，应按无锚点返回 A 最近 2 条
    assert.deepEqual(ids(page), ["a3", "a4"]);
    assert.equal(page?.hasMore, true);
  } finally {
    ctx.close();
  }
});

dbTest("跨会话 beforeMessageId 与 beforeTimestamp 同时传入时回退到 beforeTimestamp", () => {
  const { ctx, sessionA, timestamp } = setup();
  try {
    const page = api.readSessionMessagesPage(ctx, sessionA.id, {
      limit: 2,
      beforeTimestamp: timestamp + 1,
      beforeMessageId: "b1",
    });
    assert.deepEqual(ids(page), ["a3", "a4"]);
    assert.equal(page?.hasMore, true);

    const none = api.readSessionMessagesPage(ctx, sessionA.id, {
      limit: 2,
      beforeTimestamp: timestamp,
      beforeMessageId: "b1",
    });
    assert.equal(none, null);
  } finally {
    ctx.close();
  }
});
