import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "esbuild";

/**
 * DbContext 隔离性测试。
 *
 * 与 db-migrations.test.ts 相同：better-sqlite3 原生模块按 Electron ABI 编译，
 * 普通 node --test 无法加载，因此用 node:sqlite 提供一个最小 better-sqlite3
 * 兼容层，通过 esbuild 插件替换 `better-sqlite3` 依赖后再加载真实源码。
 * 这样验证的是 createDbContext / repository / migration 的真实逻辑。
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
      'export { createDbContext, STMT_CACHE_MAX } from "./src/main/db/context.ts";',
      'export { getSetting, setSetting } from "./src/main/db/repositories/settings.ts";',
      'export { createProject, deleteProject, getProject, listProjects, reorderProjects } from "./src/main/db/repositories/projects.ts";',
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
  STMT_CACHE_MAX: typeof import("../src/main/db/context.ts").STMT_CACHE_MAX;
  getSetting: typeof import("../src/main/db/repositories/settings.ts").getSetting;
  setSetting: typeof import("../src/main/db/repositories/settings.ts").setSetting;
  createProject: typeof import("../src/main/db/repositories/projects.ts").createProject;
  deleteProject: typeof import("../src/main/db/repositories/projects.ts").deleteProject;
  getProject: typeof import("../src/main/db/repositories/projects.ts").getProject;
  listProjects: typeof import("../src/main/db/repositories/projects.ts").listProjects;
  reorderProjects: typeof import("../src/main/db/repositories/projects.ts").reorderProjects;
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

dbTest("两个 createDbContext 实例使用独立连接与语句缓存，数据互不干扰", () => {
  const dir = mkdtempSync(join(tmpdir(), "nova-db-context-"));
  const ctxA = api.createDbContext(join(dir, "a.db"));
  const ctxB = api.createDbContext(join(dir, "b.db"));
  try {
    api.runMigrations(ctxA, api.MIGRATIONS);
    api.runMigrations(ctxB, api.MIGRATIONS);

    api.createProject(ctxA, "项目 A", "/workspace/a");
    api.createProject(ctxB, "项目 B", "/workspace/b");
    api.setSetting(ctxA, "theme", "dark");
    api.setSetting(ctxB, "theme", "light");

    assert.deepEqual(
      api.listProjects(ctxA).map((project) => project.name),
      ["项目 A"],
    );
    assert.deepEqual(
      api.listProjects(ctxB).map((project) => project.name),
      ["项目 B"],
    );
    assert.equal(api.getSetting(ctxA, "theme"), "dark");
    assert.equal(api.getSetting(ctxB, "theme"), "light");

    // 删除 A 的项目不影响 B
    const projectA = api.listProjects(ctxA)[0];
    api.deleteProject(ctxA, projectA.id);
    assert.deepEqual(api.listProjects(ctxA), []);
    assert.deepEqual(
      api.listProjects(ctxB).map((project) => project.name),
      ["项目 B"],
    );

    // 同一条 SQL 在两个上下文中各自缓存，互不共享 Statement
    const stmtA = ctxA.prepare("SELECT ? AS value");
    const stmtB = ctxB.prepare("SELECT ? AS value");
    assert.notEqual(stmtA, stmtB);
    assert.deepEqual({ ...stmtA.get(1) }, { value: 1 });
    assert.deepEqual({ ...stmtB.get(2) }, { value: 2 });

    // 关闭 A 后 B 仍可正常读写；close 幂等
    ctxA.close();
    ctxA.close();
    assert.deepEqual(
      api.listProjects(ctxB).map((project) => project.name),
      ["项目 B"],
    );
    assert.throws(() => api.createProject(ctxA, "已关闭", "/x"));
  } finally {
    ctxA.close();
    ctxB.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
