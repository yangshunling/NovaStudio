import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "esbuild";

/**
 * 团队路由测试：提示词取材、结果校验、停用员工过滤、失败 / 取消回退。
 * 数据库用 node:sqlite 兼容层；一次性生成 provider 通过 esbuild 桩注入。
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

const completeStub = `
export function resolveCompletionProvider() {
  return {
    complete: (opts) => globalThis.__groupRouteComplete(opts),
  };
}
`;

const stubPlugin: Plugin = {
  name: "group-routing-stubs",
  setup(buildApi) {
    buildApi.onResolve({ filter: /^better-sqlite3$/ }, () => ({
      path: "better-sqlite3",
      namespace: "sqlite-shim",
    }));
    buildApi.onLoad({ filter: /.*/, namespace: "sqlite-shim" }, () => ({
      contents: SHIM_SOURCE,
      loader: "js",
    }));
    buildApi.onResolve({ filter: /^\.\.\/agents\/complete$/ }, () => ({
      path: "agents/complete",
      namespace: "complete-stub",
    }));
    buildApi.onLoad({ filter: /.*/, namespace: "complete-stub" }, () => ({
      contents: completeStub,
      loader: "js",
    }));
  },
};

const rootDir = fileURLToPath(new URL("..", import.meta.url));
const bundled = await build({
  stdin: {
    contents: [
      'export { routeInstruction, buildRoutingPrompt, buildRecentDialogue } from "./src/main/groups/routing.ts";',
      'export { createDbContext } from "./src/main/db/context.ts";',
      'export { createSession, saveSessionMessage, readSessionMessages } from "./src/main/db/repositories/sessions.ts";',
      'export { createGroupRow, addGroupMembers, listGroupMembers } from "./src/main/db/repositories/groups.ts";',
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

type Api = {
  routeInstruction: typeof import("../src/main/groups/routing.ts").routeInstruction;
  buildRoutingPrompt: typeof import("../src/main/groups/routing.ts").buildRoutingPrompt;
  buildRecentDialogue: typeof import("../src/main/groups/routing.ts").buildRecentDialogue;
  createDbContext: typeof import("../src/main/db/context.ts").createDbContext;
  createSession: typeof import("../src/main/db/repositories/sessions.ts").createSession;
  saveSessionMessage: typeof import("../src/main/db/repositories/sessions.ts").saveSessionMessage;
  readSessionMessages: typeof import("../src/main/db/repositories/sessions.ts").readSessionMessages;
  createGroupRow: typeof import("../src/main/db/repositories/groups.ts").createGroupRow;
  addGroupMembers: typeof import("../src/main/db/repositories/groups.ts").addGroupMembers;
  listGroupMembers: typeof import("../src/main/db/repositories/groups.ts").listGroupMembers;
  MIGRATIONS: typeof import("../src/main/db/migrations/index.ts").MIGRATIONS;
  runMigrations: typeof import("../src/main/db/migrations/index.ts").runMigrations;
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

type CompleteFn = (opts: {
  prompt: string;
  jsonSchema?: Record<string, unknown>;
  timeoutMs?: number;
  signal?: AbortSignal;
}) => Promise<string>;
const globals = globalThis as unknown as { __groupRouteComplete?: CompleteFn };
let lastCompleteOpts: Parameters<CompleteFn>[0] | null = null;
const setComplete = (fn: CompleteFn) => {
  globals.__groupRouteComplete = async (opts) => {
    lastCompleteOpts = opts;
    return fn(opts);
  };
};

function makeHarness() {
  const ctx = api.createDbContext(":memory:");
  api.runMigrations(ctx, api.MIGRATIONS);
  const now = Date.now();
  ctx
    .prepare(
      "INSERT INTO digital_employees (id, name, role, description, avatar, enabled, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run("e-front", "前端工程师", "前端开发", "负责页面样式与交互", null, 1, now, now);
  ctx
    .prepare(
      "INSERT INTO digital_employees (id, name, role, description, avatar, enabled, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run("e-qa", "测试工程师", "测试", "负责回归测试与用例", null, 1, now, now);
  ctx
    .prepare(
      "INSERT INTO digital_employees (id, name, role, description, avatar, enabled, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run("e-off", "停用员工", "运维", "已停用", null, 0, now, now);
  const group = api.createGroupRow(ctx, { name: "前端攻坚组", agentId: "claude" });
  const session = api.createSession(
    ctx,
    "claude",
    null,
    "/tmp/project",
    "前端攻坚组",
    null,
    "group",
    null,
    "bypassPermissions",
    null,
    group.id,
  );
  api.addGroupMembers(ctx, group.id, ["e-front", "e-qa", "e-off"]);
  const members = api.listGroupMembers(ctx, group.id);
  return { ctx, group, session, members };
}

dbTest("只把群内已启用成员交给路由模型，命中后返回该成员与理由", async () => {
  const h = makeHarness();
  try {
    setComplete(async () => JSON.stringify({ assigneeId: "e-front", reason: "涉及样式改动" }));
    const controller = new AbortController();
    const decision = await api.routeInstruction({
      ctx: h.ctx,
      session: h.session,
      groupName: h.group.name,
      members: h.members,
      instruction: "帮我把登录页改成暗色",
      imageCount: 0,
      signal: controller.signal,
    });
    assert.equal(decision.routedBy, "router");
    assert.equal(decision.targetEmployeeId, "e-front");
    assert.equal(decision.reason, "涉及样式改动");
    const prompt = lastCompleteOpts?.prompt ?? "";
    assert.ok(prompt.includes("e-front"));
    assert.ok(prompt.includes("前端工程师"));
    assert.ok(prompt.includes("帮我把登录页改成暗色"));
    // 停用员工不能出现在候选清单里
    assert.equal(prompt.includes("停用员工"), false);
    assert.ok(lastCompleteOpts?.jsonSchema, "应传入结构化输出 schema");
  } finally {
    h.ctx.close();
  }
});

dbTest("路由返回不在候选里的 id / 非 JSON 时回退通用助手", async () => {
  const h = makeHarness();
  try {
    const controller = new AbortController();
    setComplete(async () => JSON.stringify({ assigneeId: "not-a-member", reason: "瞎猜" }));
    let decision = await api.routeInstruction({
      ctx: h.ctx,
      session: h.session,
      groupName: h.group.name,
      members: h.members,
      instruction: "随便聊聊",
      imageCount: 0,
      signal: controller.signal,
    });
    assert.deepEqual(decision, { targetEmployeeId: null, routedBy: "fallback", reason: "瞎猜" });

    setComplete(async () => "not json");
    decision = await api.routeInstruction({
      ctx: h.ctx,
      session: h.session,
      groupName: h.group.name,
      members: h.members,
      instruction: "随便聊聊",
      imageCount: 0,
      signal: controller.signal,
    });
    assert.equal(decision.targetEmployeeId, null);
    assert.equal(decision.routedBy, "fallback");
  } finally {
    h.ctx.close();
  }
});

dbTest("路由模型报错回退；用户取消时原样抛出", async () => {
  const h = makeHarness();
  try {
    const controller = new AbortController();
    setComplete(async () => {
      throw new Error("boom");
    });
    const fallback = await api.routeInstruction({
      ctx: h.ctx,
      session: h.session,
      groupName: h.group.name,
      members: h.members,
      instruction: "帮我写个测试",
      imageCount: 0,
      signal: controller.signal,
    });
    assert.equal(fallback.routedBy, "fallback");
    assert.equal(fallback.targetEmployeeId, null);

    setComplete(async ({ signal }) => {
      // 模拟长时间调用期间被取消
      assert.equal(signal, controller.signal);
      controller.abort();
      throw new Error("aborted");
    });
    await assert.rejects(() =>
      api.routeInstruction({
        ctx: h.ctx,
        session: h.session,
        groupName: h.group.name,
        members: h.members,
        instruction: "再改一下",
        imageCount: 0,
        signal: controller.signal,
      }),
    );
  } finally {
    h.ctx.close();
  }
});

dbTest("纯图片消息不调路由直接回退；最近对话带发言者姓名", async () => {
  const h = makeHarness();
  try {
    let called = false;
    setComplete(async () => {
      called = true;
      return JSON.stringify({ assigneeId: null, reason: "" });
    });
    const controller = new AbortController();
    const decision = await api.routeInstruction({
      ctx: h.ctx,
      session: h.session,
      groupName: h.group.name,
      members: h.members,
      instruction: "   ",
      imageCount: 1,
      signal: controller.signal,
    });
    assert.equal(called, false);
    assert.equal(decision.targetEmployeeId, null);

    api.saveSessionMessage(h.ctx, h.session.id, {
      id: "u1",
      role: "user",
      content: [{ type: "text", content: "把按钮改成蓝色" }],
      timestamp: 1,
    });
    api.saveSessionMessage(h.ctx, h.session.id, {
      id: "a1",
      role: "assistant",
      employeeId: "e-front",
      content: [{ type: "text", content: "已修改样式" }],
      timestamp: 2,
    });
    const dialogue = api.buildRecentDialogue(h.ctx, h.session, h.members);
    assert.ok(dialogue.includes("用户：把按钮改成蓝色"));
    assert.ok(dialogue.includes("前端工程师：已修改样式"));

    const prompt = api.buildRoutingPrompt({
      groupName: h.group.name,
      candidates: h.members.filter((member) => member.enabled),
      dialogue,
      instruction: "顺便测一下",
      imageCount: 2,
    });
    assert.ok(prompt.includes("附带 2 张图片"));
  } finally {
    h.ctx.close();
  }
});
