import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "esbuild";

/**
 * 群聊发送编排测试：自动路由、路由回退、@ 直接指派、@ 通用助手、
 * 非群成员拒绝、路由阶段取消与 group:routing 推送。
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
  return { configDir: null, extraArgs: [], warnings: [] };
}
`;
const titleStub = `export async function generateSessionTitle() { return null; }`;
const pushStub = `
export function push() {}
export function flushEvents() {}
`;
const routingStub = `
export async function routeInstruction() {
  throw new Error("test should inject deps.routeInstruction");
}
`;

const stubPlugin: Plugin = {
  name: "group-send-stubs",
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
      "sessions/chat-send.ts:../groups/routing": routingStub,
    };
    const isChatSend = (importer: string) =>
      importer.replace(/\\/g, "/").endsWith("/sessions/chat-send.ts");
    const stubs: Array<[RegExp, string]> = [
      [/^\.\/runtime$/, "sessions/chat-send.ts:./runtime"],
      [/^\.\/title$/, "sessions/chat-send.ts:./title"],
      [/^\.\.\/ipc\/push$/, "sessions/chat-send.ts:../ipc/push"],
      [/^\.\.\/groups\/routing$/, "sessions/chat-send.ts:../groups/routing"],
    ];
    for (const [filter, path] of stubs) {
      buildApi.onResolve({ filter }, (args) =>
        isChatSend(args.importer) ? { path, namespace: "stub" } : null,
      );
    }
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
      'export { createChatSender } from "./src/main/sessions/chat-send.ts";',
      'export { createDbContext } from "./src/main/db/context.ts";',
      'export { createSession, getSession, saveSessionMessage } from "./src/main/db/repositories/sessions.ts";',
      'export { createGroupRow, addGroupMembers } from "./src/main/db/repositories/groups.ts";',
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
  createChatSender: typeof import("../src/main/sessions/chat-send.ts").createChatSender;
  createDbContext: typeof import("../src/main/db/context.ts").createDbContext;
  createSession: typeof import("../src/main/db/repositories/sessions.ts").createSession;
  getSession: typeof import("../src/main/db/repositories/sessions.ts").getSession;
  saveSessionMessage: typeof import("../src/main/db/repositories/sessions.ts").saveSessionMessage;
  createGroupRow: typeof import("../src/main/db/repositories/groups.ts").createGroupRow;
  addGroupMembers: typeof import("../src/main/db/repositories/groups.ts").addGroupMembers;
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

type RouteDecision = {
  targetEmployeeId: string | null;
  routedBy: "router" | "fallback";
  reason?: string;
};

function makeHarness() {
  const ctx = api.createDbContext(":memory:");
  api.runMigrations(ctx, api.MIGRATIONS);
  const now = Date.now();
  const insertEmployee = ctx.prepare(
    "INSERT INTO digital_employees (id, name, role, description, avatar, enabled, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  );
  insertEmployee.run("e-front", "前端工程师", "前端开发", "页面开发", null, 1, now, now);
  insertEmployee.run("e-qa", "测试工程师", "测试", "回归测试", null, 1, now, now);
  insertEmployee.run("e-out", "外援", "其他", "不在群里", null, 1, now, now);

  const group = api.createGroupRow(ctx, { name: "前端攻坚组", agentId: "claude" });
  const session = api.createSession(
    ctx,
    "claude",
    "project-test",
    "/tmp/project",
    "前端攻坚组",
    null,
    "group",
    null,
    "bypassPermissions",
    null,
    group.id,
  );
  api.addGroupMembers(ctx, group.id, ["e-front", "e-qa"]);

  const runs: Array<Record<string, unknown>> = [];
  const pushes: Array<{ channel: string; payload: unknown }> = [];
  let routeImpl: (input: Record<string, unknown>) => Promise<RouteDecision> = async () => ({
    targetEmployeeId: null,
    routedBy: "fallback",
  });
  const service = {
    resolveCwd: (...candidates: Array<string | null | undefined>) =>
      candidates.find(Boolean) ?? "/tmp",
    async run(params: Record<string, unknown>) {
      runs.push(params);
      return {
        ok: true,
        exitCode: 0,
        duration: 5,
        aborted: false,
        userMessageId: params.userMessageId,
        userMessagePersisted: params.recordUserMessage !== false,
      };
    },
    abort: () => false,
  };
  let sender: ReturnType<typeof api.createChatSender>;
  sender = api.createChatSender({
    ctx,
    service: service as never,
    deps: {
      push: ((channel: string, payload: unknown) => {
        pushes.push({ channel, payload });
      }) as never,
      flushEvents: () => {},
      routeInstruction: (async (input: {
        session: { id: string };
        instruction: string;
        signal: AbortSignal;
      }) => {
        if (input.instruction === "__cancel__") {
          sender.abort(session.id);
          const err = new Error("aborted");
          throw err;
        }
        return routeImpl(input as never);
      }) as never,
    },
  });
  return {
    ctx,
    group,
    session,
    runs,
    pushes,
    sender,
    setRoute: (fn: (input: Record<string, unknown>) => Promise<RouteDecision>) => {
      routeImpl = fn;
    },
  };
}

dbTest("自动路由命中：推送分派状态、以被指派员工运行并带 @ 前缀", async () => {
  const h = makeHarness();
  try {
    h.setRoute(async () => ({
      targetEmployeeId: "e-front",
      routedBy: "router",
      reason: "涉及页面样式",
    }));
    const result = await h.sender.send({
      sessionId: h.session.id,
      prompt: "帮我把登录页改成暗色",
      display: "帮我把登录页改成暗色",
      userMessageId: "u1",
    });
    assert.equal(result.ok, true);
    assert.equal(h.runs.length, 1);
    assert.equal(h.runs[0].employeeId, "e-front");
    assert.equal(h.runs[0].contextPrompt, "@前端工程师 帮我把登录页改成暗色");
    const expectedAssignment = {
      targetEmployeeId: "e-front",
      targetSnapshot: {
        employeeId: "e-front",
        name: "前端工程师",
        role: "前端开发",
      },
      routedBy: "router",
      reason: "涉及页面样式",
    };
    assert.deepEqual(h.runs[0].userMessageMeta, {
      groupAssignment: expectedAssignment,
    });
    assert.deepEqual(h.runs[0].assistantMessageMeta, {
      groupActor: {
        employeeId: "e-front",
        name: "前端工程师",
        role: "前端开发",
      },
    });
    const routing = h.pushes.filter((item) => item.channel === "group:routing");
    assert.equal(routing.length, 2);
    assert.equal((routing[0].payload as { phase: string }).phase, "start");
    const end = routing[1].payload as { phase: string; assignment: unknown };
    assert.equal(end.phase, "end");
    assert.deepEqual(end.assignment, expectedAssignment);
    // 群会话不改变 employee_id 绑定
    assert.equal(api.getSession(h.ctx, h.session.id)?.employeeId, null);
  } finally {
    h.ctx.close();
  }
});

dbTest("路由未命中 / 失败：回退通用助手，不显示指派卡片但保留结论", async () => {
  const h = makeHarness();
  try {
    const result = await h.sender.send({
      sessionId: h.session.id,
      prompt: "今天天气怎么样",
      display: "今天天气怎么样",
      userMessageId: "u2",
    });
    assert.equal(result.ok, true);
    assert.equal(h.runs[0].employeeId, null);
    assert.equal(h.runs[0].contextPrompt, "@通用助手 今天天气怎么样");
    assert.deepEqual(h.runs[0].userMessageMeta, {
      groupAssignment: { targetEmployeeId: null, routedBy: "fallback" },
    });
    assert.equal(h.runs[0].assistantMessageMeta, undefined);
  } finally {
    h.ctx.close();
  }
});

dbTest("@ 直接指派跳过路由；@通用助手走 base；非群成员被拒绝", async () => {
  const h = makeHarness();
  try {
    let routeCalled = false;
    h.setRoute(async () => {
      routeCalled = true;
      return { targetEmployeeId: null, routedBy: "fallback" };
    });

    const direct = await h.sender.send({
      sessionId: h.session.id,
      prompt: "@测试工程师 回归一下登录流程",
      display: "@测试工程师 回归一下登录流程",
      employeeId: "e-qa",
      userMessageId: "u3",
    });
    assert.equal(direct.ok, true);
    assert.equal(routeCalled, false);
    assert.equal(h.runs[0].employeeId, "e-qa");
    assert.deepEqual(h.runs[0].userMessageMeta, {
      groupAssignment: {
        targetEmployeeId: "e-qa",
        targetSnapshot: {
          employeeId: "e-qa",
          name: "测试工程师",
          role: "测试",
        },
        routedBy: "mention",
      },
    });
    assert.deepEqual(h.runs[0].assistantMessageMeta, {
      groupActor: {
        employeeId: "e-qa",
        name: "测试工程师",
        role: "测试",
      },
    });
    assert.equal(
      h.pushes.filter((item) => item.channel === "group:routing").length,
      0,
    );

    const base = await h.sender.send({
      sessionId: h.session.id,
      prompt: "@通用助手 帮我总结一下",
      display: "@通用助手 帮我总结一下",
      employeeId: null,
      userMessageId: "u4",
    });
    assert.equal(base.ok, true);
    assert.equal(h.runs[1].employeeId, null);
    assert.equal(h.runs[1].contextPrompt, "@通用助手 帮我总结一下");
    assert.deepEqual(h.runs[1].userMessageMeta, {
      groupAssignment: { targetEmployeeId: null, routedBy: "mention" },
    });

    const outsider = await h.sender.send({
      sessionId: h.session.id,
      prompt: "@外援 帮个忙",
      employeeId: "e-out",
      userMessageId: "u5",
    });
    assert.equal(outsider.ok, false);
    assert.equal(h.runs.length, 2);
  } finally {
    h.ctx.close();
  }
});

dbTest("路由阶段取消：推送 aborted，不进入运行", async () => {
  const h = makeHarness();
  try {
    const result = await h.sender.send({
      sessionId: h.session.id,
      prompt: "__cancel__",
      display: "__cancel__",
      userMessageId: "u6",
    });
    assert.equal(result.ok, true);
    assert.equal(result.canceled, true);
    assert.equal(h.runs.length, 0);
    assert.ok(h.pushes.some((item) => item.channel === "agent:aborted"));
    const phases = h.pushes
      .filter((item) => item.channel === "group:routing")
      .map((item) => (item.payload as { phase: string }).phase);
    assert.deepEqual(phases, ["start", "end"]);
  } finally {
    h.ctx.close();
  }
});
