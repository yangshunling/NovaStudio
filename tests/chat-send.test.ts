import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "esbuild";

/**
 * 会话发送链路测试（chat-send 编排 + 会话仓储）。
 *
 * 运行时 / 标题生成 / 推送通过 deps 注入假实现；数据库用 node:sqlite 兼容层。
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
  throw new Error("test should inject deps.prepareRun");
}
`;
const titleStub = `
export async function generateSessionTitle() { return null; }
`;
const pushStub = `
export function push() {}
export function flushEvents() {}
`;
const defaultAgentStub = `
export function defaultAgentId() { return "claude"; }
`;
const coordinatorNameStub = `
export function coordinatorAssistantName() { return "Claude"; }
`;

const stubPlugin: Plugin = {
  name: "chat-send-stubs",
  setup(buildApi) {
    buildApi.onResolve({ filter: /^better-sqlite3$/ }, () => ({
      path: "better-sqlite3",
      namespace: "sqlite-shim",
    }));
    buildApi.onLoad({ filter: /.*/, namespace: "sqlite-shim" }, () => ({
      contents: SHIM_SOURCE,
      loader: "js",
    }));

    const stubContents: Record<string, string> = {
      "sessions/chat-send.ts:./runtime": runtimeStub,
      "sessions/chat-send.ts:./title": titleStub,
      "sessions/chat-send.ts:../ipc/push": pushStub,
      "sessions/chat-send.ts:../agents/default-agent": defaultAgentStub,
      "sessions/chat-send.ts:../agents/coordinator-name": coordinatorNameStub,
    };
    const isChatSend = (importer: string) =>
      importer.replace(/\\/g, "/").endsWith("/sessions/chat-send.ts");
    buildApi.onResolve({ filter: /^\.\/runtime$/ }, (args) =>
      isChatSend(args.importer)
        ? { path: "sessions/chat-send.ts:./runtime", namespace: "stub" }
        : null,
    );
    buildApi.onResolve({ filter: /^\.\/title$/ }, (args) =>
      isChatSend(args.importer)
        ? { path: "sessions/chat-send.ts:./title", namespace: "stub" }
        : null,
    );
    buildApi.onResolve({ filter: /^\.\.\/ipc\/push$/ }, (args) =>
      isChatSend(args.importer)
        ? { path: "sessions/chat-send.ts:../ipc/push", namespace: "stub" }
        : null,
    );
    buildApi.onResolve({ filter: /^\.\.\/agents\/default-agent$/ }, (args) =>
      isChatSend(args.importer)
        ? { path: "sessions/chat-send.ts:../agents/default-agent", namespace: "stub" }
        : null,
    );
    // run-params 统一了员工运行参数拼装，同样需要隔离默认 Agent 注册表
    buildApi.onResolve({ filter: /^\.\/default-agent$/ }, (args) =>
      args.importer.replace(/\\/g, "/").endsWith("/agents/run-params.ts")
        ? { path: "sessions/chat-send.ts:../agents/default-agent", namespace: "stub" }
        : null,
    );
    buildApi.onResolve({ filter: /^\.\.\/agents\/coordinator-name$/ }, (args) =>
      isChatSend(args.importer)
        ? { path: "sessions/chat-send.ts:../agents/coordinator-name", namespace: "stub" }
        : null,
    );
    buildApi.onLoad({ filter: /.*/, namespace: "stub" }, (args) => ({
      contents: stubContents[args.path] ?? "",
      loader: "js",
    }));
  },
};

const rootDir = fileURLToPath(new URL("..", import.meta.url));
const bundled = await build({
  stdin: {
    contents: [
      'export { createChatSender, validateImages } from "./src/main/sessions/chat-send.ts";',
      'export { createDbContext } from "./src/main/db/context.ts";',
      'export { createSession, getSession, saveSessionMessage } from "./src/main/db/repositories/sessions.ts";',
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
  plugins: [stubPlugin],
});

type ContextApi = {
  createChatSender: typeof import("../src/main/sessions/chat-send.ts").createChatSender;
  validateImages: typeof import("../src/main/sessions/chat-send.ts").validateImages;
  createDbContext: typeof import("../src/main/db/context.ts").createDbContext;
  createSession: typeof import("../src/main/db/repositories/sessions.ts").createSession;
  getSession: typeof import("../src/main/db/repositories/sessions.ts").getSession;
  saveSessionMessage: typeof import("../src/main/db/repositories/sessions.ts").saveSessionMessage;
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

const OK_PREPARED = { configDir: null, extraArgs: [], warnings: [] };

function makeHarness() {
  const ctx = api.createDbContext(":memory:");
  api.runMigrations(ctx, api.MIGRATIONS);
  const session = api.createSession(ctx, "claude", null, "/tmp/project", "新会话");
  const runs: Array<Record<string, unknown>> = [];
  const pushes: Array<{ channel: string; payload: unknown }> = [];
  let prepareImpl: () => Promise<typeof OK_PREPARED> = async () => OK_PREPARED;
  let runImpl: (params: Record<string, unknown>) => Promise<unknown> = async (params) => ({
    ok: true,
    exitCode: 0,
    duration: 5,
    aborted: false,
    userMessageId: params.userMessageId,
    userMessagePersisted: params.recordUserMessage !== false,
  });

  const service = {
    resolveCwd: (...candidates: Array<string | null | undefined>) =>
      candidates.find(Boolean) ?? "/tmp",
    async run(params: Record<string, unknown>) {
      runs.push(params);
      return runImpl(params);
    },
    abort: () => false,
  };

  const sender = api.createChatSender({
    ctx,
    service: service as never,
    deps: {
      prepareRun: (() => prepareImpl()) as never,
      push: ((channel: string, payload: unknown) => {
        pushes.push({ channel, payload });
      }) as never,
      flushEvents: () => {},
      generateTitle: (async () => null) as never,
    },
  });

  return {
    ctx,
    session,
    sender,
    runs,
    pushes,
    setPrepare: (fn: () => Promise<typeof OK_PREPARED>) => {
      prepareImpl = fn;
    },
    setRun: (fn: (params: Record<string, unknown>) => Promise<unknown>) => {
      runImpl = fn;
    },
  };
}

function messageCount(
  ctx: { prepare: (sql: string) => { get: (...args: unknown[]) => unknown } },
  sessionId: string,
): number {
  const row = ctx
    .prepare("SELECT COUNT(*) AS n FROM messages WHERE session_id = ?")
    .get(sessionId) as { n?: number } | undefined;
  return row?.n ?? 0;
}

dbTest("发送成功：沿用渲染层 userMessageId 落库、计数 +2 并推送 done", async () => {
  const h = makeHarness();
  try {
    h.setRun(async (params) => {
      api.saveSessionMessage(h.ctx, h.session.id, {
        id: (params.userMessageId as string) ?? "fallback",
        role: "user",
        content: [{ type: "text", content: "hello" }],
        timestamp: 1,
      });
      api.saveSessionMessage(h.ctx, h.session.id, {
        id: "assistant-u1",
        role: "assistant",
        content: [{ type: "text", content: "hi" }],
        timestamp: 2,
      });
      return {
        ok: true,
        exitCode: 0,
        duration: 5,
        aborted: false,
        userMessageId: params.userMessageId,
        userMessagePersisted: true,
      };
    });

    const result = await h.sender.send({
      sessionId: h.session.id,
      prompt: "hello",
      display: "hello",
      userMessageId: "renderer-u1",
      employeeId: null,
    });
    assert.equal(result.ok, true);
    assert.equal(h.runs.length, 1);
    assert.equal(h.runs[0].userMessageId, "renderer-u1");
    assert.equal(h.runs[0].contextPrompt, "hello");
    assert.equal(h.runs[0].recordUserMessage, true);
    assert.equal(api.getSession(h.ctx, h.session.id)?.messageCount, 2);
    assert.equal(messageCount(h.ctx, h.session.id), 2);
    assert.ok(h.pushes.some((item) => item.channel === "agent:done"));
    assert.ok(!h.pushes.some((item) => item.channel === "agent:aborted"));
  } finally {
    h.ctx.close();
  }
});

dbTest("启动前失败：按 userMessagePersisted 决定是否回滚计数", async () => {
  const h = makeHarness();
  try {
    // 未落库：计数回滚到 0
    h.setRun(async () => ({
      ok: false,
      exitCode: -1,
      duration: 0,
      aborted: false,
      error: "start failed",
      userMessagePersisted: false,
    }));
    const first = await h.sender.send({
      sessionId: h.session.id,
      prompt: "boom",
      display: "boom",
      userMessageId: "u-fail-1",
      employeeId: null,
    });
    assert.equal(first.ok, false);
    assert.equal(api.getSession(h.ctx, h.session.id)?.messageCount, 0);

    // 已落库：计数保留 1，不能误减
    h.setRun(async (params) => {
      api.saveSessionMessage(h.ctx, h.session.id, {
        id: params.userMessageId as string,
        role: "user",
        content: [{ type: "text", content: "persisted" }],
        timestamp: 2,
      });
      return {
        ok: false,
        exitCode: -1,
        duration: 0,
        aborted: false,
        error: "provider start failed",
        userMessageId: params.userMessageId,
        userMessagePersisted: true,
      };
    });
    const second = await h.sender.send({
      sessionId: h.session.id,
      prompt: "persisted",
      display: "persisted",
      userMessageId: "u-fail-2",
      employeeId: null,
    });
    assert.equal(second.ok, false);
    assert.equal(api.getSession(h.ctx, h.session.id)?.messageCount, 1);
    assert.equal(messageCount(h.ctx, h.session.id), 1);
  } finally {
    h.ctx.close();
  }
});

dbTest("并发占位与准备阶段取消：第二个发送被拒绝，取消不落消息、计数不变", async () => {
  const h = makeHarness();
  try {
    let releasePrepare: (() => void) | null = null;
    let prepareStarted: (() => void) | null = null;
    const started = new Promise<void>((resolve) => {
      prepareStarted = resolve;
    });
    h.setPrepare(async () => {
      prepareStarted!();
      await new Promise<void>((resolve) => {
        releasePrepare = resolve;
      });
      return OK_PREPARED;
    });

    const firstPromise = h.sender.send({
      sessionId: h.session.id,
      prompt: "first",
      display: "first",
      userMessageId: "u-cancel",
      employeeId: null,
    });
    await started;

    const busy = await h.sender.send({
      sessionId: h.session.id,
      prompt: "second",
      display: "second",
      employeeId: null,
    });
    assert.equal(busy.ok, false);
    assert.equal(h.sender.isPreparing(h.session.id), true);
    assert.equal(h.sender.abort(h.session.id), true);

    releasePrepare!();
    const first = await firstPromise;
    assert.equal(first.ok, true);
    assert.equal((first as { canceled?: boolean }).canceled, true);
    assert.equal(h.runs.length, 0);
    assert.equal(api.getSession(h.ctx, h.session.id)?.messageCount, 0);
    assert.equal(messageCount(h.ctx, h.session.id), 0);
    assert.ok(h.pushes.some((item) => item.channel === "agent:aborted"));
  } finally {
    h.ctx.close();
  }
});

dbTest("图片校验：非法类型 / 超数量在进入编排前被拒绝", async () => {
  assert.equal(
    typeof api.validateImages([{ mediaType: "text/plain", data: "x" }] as never),
    "string",
  );
  assert.equal(
    api.validateImages([{ mediaType: "image/png", data: "aGVsbG8=" }] as never),
    null,
  );
  const tooMany = Array.from({ length: 9 }, () => ({
    mediaType: "image/png",
    data: "aGVsbG8=",
  }));
  assert.equal(typeof api.validateImages(tooMany as never), "string");

  const h = makeHarness();
  try {
    const result = await h.sender.send({
      sessionId: h.session.id,
      prompt: "img",
      display: "img",
      images: [{ mediaType: "text/plain", data: "x" }] as never,
      employeeId: null,
    });
    assert.equal(result.ok, false);
    assert.equal(h.runs.length, 0);
  } finally {
    h.ctx.close();
  }
});
