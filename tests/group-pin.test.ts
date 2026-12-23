import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "esbuild";

/**
 * 群组置顶：迁移列 / 置顶时间写入 / 群列表排序规则。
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
    if (source.includes("=")) { this.raw.exec(\`PRAGMA \${source}\`); return undefined; }
    const stmt = this.raw.prepare(\`PRAGMA \${source}\`);
    if (options && options.simple) {
      const row = stmt.get();
      return row ? Object.values(row)[0] : undefined;
    }
    return stmt.all().map((row) => ({ ...row }));
  }
  exec(sql) { this.raw.exec(sql); return this; }
  prepare(sql) {
    const stmt = this.raw.prepare(sql);
    return {
      all: (...args) => stmt.all(...args).map((row) => ({ ...row })),
      get: (...args) => { const row = stmt.get(...args); return row ? { ...row } : undefined; },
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
          db.raw.exec(savepoint ? \`ROLLBACK TO \${savepoint}; RELEASE \${savepoint}\` : "ROLLBACK");
        } catch {}
        throw error;
      }
    };
  }
  close() { this.raw.close(); return this; }
}
`;

const sqlitePlugin: Plugin = {
  name: "group-pin-test-sqlite",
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
      'export { MIGRATIONS, runMigrations } from "./src/main/db/migrations/index.ts";',
      'export { createGroupRow, getGroup, setGroupPinned } from "./src/main/db/repositories/groups.ts";',
      'export { sortGroupSummaries } from "./src/main/groups/order.ts";',
    ].join("\n"),
    resolveDir: rootDir,
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  logLevel: "silent",
  plugins: [sqlitePlugin],
});

type Api = {
  createDbContext: typeof import("../src/main/db/context.ts").createDbContext;
  MIGRATIONS: typeof import("../src/main/db/migrations/index.ts").MIGRATIONS;
  runMigrations: typeof import("../src/main/db/migrations/index.ts").runMigrations;
  createGroupRow: typeof import("../src/main/db/repositories/groups.ts").createGroupRow;
  getGroup: typeof import("../src/main/db/repositories/groups.ts").getGroup;
  setGroupPinned: typeof import("../src/main/db/repositories/groups.ts").setGroupPinned;
  sortGroupSummaries: typeof import("../src/main/groups/order.ts").sortGroupSummaries;
};
const api = (await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`
)) as Api;

let DatabaseSyncCtor: typeof import("node:sqlite").DatabaseSync | undefined;
try {
  DatabaseSyncCtor = (await import("node:sqlite")).DatabaseSync;
} catch {
  DatabaseSyncCtor = undefined;
}
const dbTest = DatabaseSyncCtor ? test : test.skip;

dbTest("013 迁移增加 pinned_at：置顶只改 pinned_at，不改 updated_at", () => {
  const ctx = api.createDbContext(":memory:");
  api.runMigrations(ctx, api.MIGRATIONS);
  const group = api.createGroupRow(ctx, { name: "前端攻坚组", agentId: "claude" });
  assert.equal(group.pinnedAt, null);

  api.setGroupPinned(ctx, group.id, true);
  const pinned = api.getGroup(ctx, group.id)!;
  assert.ok(typeof pinned.pinnedAt === "number" && pinned.pinnedAt > 0);
  assert.equal(pinned.updatedAt, group.updatedAt);

  api.setGroupPinned(ctx, group.id, false);
  const unpinned = api.getGroup(ctx, group.id)!;
  assert.equal(unpinned.pinnedAt, null);
  assert.equal(unpinned.updatedAt, group.updatedAt);
});

test("群列表排序：置顶群按置顶时间倒序在前，其余按最近活动倒序", () => {
  const base = {
    agentId: "claude",
    charter: "",
    members: [],
    lastMessage: null,
    createdAt: 1,
    updatedAt: 1,
  };
  const items = [
    { ...base, id: "a", name: "A", pinnedAt: null, session: { updatedAt: 300 } },
    { ...base, id: "b", name: "B", pinnedAt: 100, session: { updatedAt: 100 } },
    { ...base, id: "c", name: "C", pinnedAt: 200, session: { updatedAt: 200 } },
    { ...base, id: "d", name: "D", pinnedAt: null, session: { updatedAt: 500 } },
  ] as unknown as Parameters<typeof api.sortGroupSummaries>[0];
  assert.deepEqual(
    api.sortGroupSummaries(items).map((group) => group.id),
    ["c", "b", "d", "a"],
  );
});
