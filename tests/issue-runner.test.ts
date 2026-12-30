import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "esbuild";

/**
 * Issue 执行器回归测试：
 * 停止仍在准备阶段的 Issue 后立即重试，旧执行收尾时必须重新拾取 pending，
 * 不能把新任务静默丢弃。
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
  exec(sql) { this.raw.exec(sql); return this; }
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
  close() { this.raw.close(); return this; }
}
`;

const runtimeStub = `
export async function prepareSessionChatRun() {
  return globalThis.__issuePrepare();
}
`;
const defaultAgentStub = `
export function defaultAgentId() { return "claude"; }
`;

const stubPlugin: Plugin = {
  name: "issue-runner-stubs",
  setup(buildApi) {
    buildApi.onResolve({ filter: /^better-sqlite3$/ }, () => ({
      path: "better-sqlite3",
      namespace: "sqlite-shim",
    }));
    buildApi.onLoad({ filter: /.*/, namespace: "sqlite-shim" }, () => ({
      contents: SHIM_SOURCE,
      loader: "js",
    }));

    const stubs: Array<[RegExp, string, string]> = [
      [/^\.\.\/sessions\/runtime$/, "issue-runner.ts:runtime", runtimeStub],
      [
        /^\.\.\/agents\/default-agent$/,
        "issue-runner.ts:default-agent",
        defaultAgentStub,
      ],
    ];
    const stubContents = new Map(stubs.map(([, key, contents]) => [key, contents]));
    for (const [filter, key] of stubs) {
      buildApi.onResolve({ filter }, (args) =>
        args.importer.replace(/\\/g, "/").endsWith("/issues/runner.ts")
          ? { path: key, namespace: "issue-stub" }
          : null,
      );
    }
    buildApi.onResolve({ filter: /^\.\/default-agent$/ }, (args) =>
      args.importer.replace(/\\/g, "/").endsWith("/agents/run-params.ts")
        ? { path: "issue-runner.ts:default-agent", namespace: "issue-stub" }
        : null,
    );
    buildApi.onLoad({ filter: /.*/, namespace: "issue-stub" }, (args) => ({
      contents: stubContents.get(args.path) ?? "",
      loader: "js",
    }));
  },
};

const rootDir = fileURLToPath(new URL("..", import.meta.url));
const bundled = await build({
  stdin: {
    contents: [
      'export { createIssueRunner } from "./src/main/issues/runner.ts";',
      'export { createDbContext } from "./src/main/db/context.ts";',
      'export { MIGRATIONS, runMigrations } from "./src/main/db/migrations/index.ts";',
      'export { createProject } from "./src/main/db/repositories/projects.ts";',
      'export { createIssue, getIssue, updateIssue } from "./src/main/db/repositories/issues.ts";',
    ].join("\n"),
    resolveDir: rootDir,
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  logLevel: "silent",
  plugins: [stubPlugin],
});

type Api = {
  createIssueRunner: typeof import("../src/main/issues/runner.ts").createIssueRunner;
  createDbContext: typeof import("../src/main/db/context.ts").createDbContext;
  runMigrations: typeof import("../src/main/db/migrations/index.ts").runMigrations;
  MIGRATIONS: typeof import("../src/main/db/migrations/index.ts").MIGRATIONS;
  createProject: typeof import("../src/main/db/repositories/projects.ts").createProject;
  createIssue: typeof import("../src/main/db/repositories/issues.ts").createIssue;
  getIssue: typeof import("../src/main/db/repositories/issues.ts").getIssue;
  updateIssue: typeof import("../src/main/db/repositories/issues.ts").updateIssue;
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

async function waitFor(cond: () => boolean, timeoutMs = 2000): Promise<void> {
  const started = Date.now();
  while (!cond()) {
    if (Date.now() - started > timeoutMs) throw new Error("waitFor timeout");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

const PREPARED = { configDir: null, extraArgs: [], warnings: [] };

dbTest("停止准备中的 Issue 后立即重试，旧执行收尾时会重新拾取", async () => {
  const ctx = api.createDbContext(":memory:");
  api.runMigrations(ctx, api.MIGRATIONS);
  try {
    const project = api.createProject(ctx, "测试工作区", process.cwd());
    const issue = api.createIssue(
      ctx,
      "生成一份报告",
      project.id,
      "claude",
      "general-assistant",
      null,
    );

    let prepareCalls = 0;
    let releaseFirstPrepare: (() => void) | null = null;
    (globalThis as unknown as { __issuePrepare: () => Promise<unknown> }).__issuePrepare =
      async () => {
        prepareCalls += 1;
        if (prepareCalls === 1) {
          await new Promise<void>((resolve) => {
            releaseFirstPrepare = resolve;
          });
        }
        return PREPARED;
      };

    const runCalls: unknown[] = [];
    const service = {
      resolveCwd: () => "/tmp/project",
      async run(params: unknown) {
        runCalls.push(params);
        return {
          ok: true,
          exitCode: 0,
          duration: 1,
          aborted: false,
          userMessageId: "u1",
          userMessagePersisted: true,
        };
      },
      abort: () => false,
    };
    const runner = api.createIssueRunner(
      service as never,
      { emit: () => {}, flushEvents: () => {} },
      ctx,
    );

    runner.start();
    await waitFor(() => prepareCalls === 1);
    assert.equal(api.getIssue(ctx, issue.id)?.status, "running");

    // 用户点停止：状态标记为 failed，旧执行仍卡在 prepare
    assert.equal(runner.stopIssue(issue.id), true);

    // 用户立即重试：模拟 service.retry 把状态改回 pending 并再次请求执行
    api.updateIssue(ctx, issue.id, {
      status: "pending",
      sessionId: null,
      startedAt: null,
      completedAt: null,
      error: null,
    });
    const retried = api.getIssue(ctx, issue.id);
    assert.ok(retried);
    runner.run(retried);
    assert.equal(runCalls.length, 0);

    // 放行旧准备：旧执行退出后必须重新拾取 pending 的 Issue
    releaseFirstPrepare!();
    await waitFor(() => runCalls.length === 1);
    await waitFor(() => api.getIssue(ctx, issue.id)?.status === "review");
    // 第一次执行在 prepare 后被停止，没有调用 run；重新拾取后跑完整第二轮
    assert.equal(prepareCalls, 2);
    runner.stop();
  } finally {
    delete (globalThis as unknown as { __issuePrepare?: unknown }).__issuePrepare;
    ctx.close();
  }
});
