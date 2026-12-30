import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "esbuild";

/**
 * 群聊发送编排测试：通用助手先分析并用行首分派块安排任务、员工交付后通用助手自动
 * 接手复核（默认总结、确有待办才继续分派）、FIFO 队列与定向提示、返工次数限制、
 * 总轮次预算收束、直接 @ 员工、非群成员拒绝、轮次间取消与 group:routing / group:turn 推送。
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
const defaultAgentStub = `
export function defaultAgentId() { return "claude"; }
`;
const coordinatorNameStub = `
export function coordinatorAssistantName() { return "Claude"; }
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
      "sessions/chat-send.ts:../agents/default-agent": defaultAgentStub,
      "sessions/chat-send.ts:../agents/coordinator-name": coordinatorNameStub,
    };
    const isChatSend = (importer: string) =>
      importer.replace(/\\/g, "/").endsWith("/sessions/chat-send.ts");
    const stubs: Array<[RegExp, string]> = [
      [/^\.\/runtime$/, "sessions/chat-send.ts:./runtime"],
      [/^\.\/title$/, "sessions/chat-send.ts:./title"],
      [/^\.\.\/ipc\/push$/, "sessions/chat-send.ts:../ipc/push"],
      [/^\.\.\/agents\/default-agent$/, "sessions/chat-send.ts:../agents/default-agent"],
      [/^\.\.\/agents\/coordinator-name$/, "sessions/chat-send.ts:../agents/coordinator-name"],
    ];
    for (const [filter, path] of stubs) {
      buildApi.onResolve({ filter }, (args) =>
        isChatSend(args.importer) ? { path, namespace: "stub" } : null,
      );
    }
    buildApi.onResolve({ filter: /^\.\/default-agent$/ }, (args) =>
      args.importer.replace(/\\/g, "/").endsWith("/agents/run-params.ts")
        ? { path: "sessions/chat-send.ts:../agents/default-agent", namespace: "stub" }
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

type RunParams = Record<string, unknown>;
const okOutcome = (params: RunParams, text = "") => ({
  ok: true,
  exitCode: 0,
  duration: 5,
  aborted: false,
  assistantText: text,
  userMessageId: params.userMessageId,
  userMessagePersisted: params.recordUserMessage !== false,
});

function makeHarness() {
  const ctx = api.createDbContext(":memory:");
  api.runMigrations(ctx, api.MIGRATIONS);
  const now = Date.now();
  const insertEmployee = ctx.prepare(
    "INSERT INTO digital_employees (id, name, role, description, avatar, enabled, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  );
  insertEmployee.run("e-pm", "产品经理", "产品", "负责需求与需求文档", null, 1, now, now);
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
  api.addGroupMembers(ctx, group.id, ["e-pm", "e-front", "e-qa"]);

  const runs: RunParams[] = [];
  const pushes: Array<{ channel: string; payload: unknown }> = [];
  let runImpl: (params: RunParams) => Promise<Record<string, unknown>> = async (params) =>
    okOutcome(params, "");
  const service = {
    resolveCwd: (...candidates: Array<string | null | undefined>) =>
      candidates.find(Boolean) ?? "/tmp",
    async run(params: RunParams) {
      runs.push(params);
      return runImpl(params);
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
    },
  });
  return {
    ctx,
    group,
    session,
    runs,
    pushes,
    sender,
    setRun: (fn: (params: RunParams) => Promise<Record<string, unknown>>) => {
      runImpl = fn;
    },
  };
}

dbTest("未 @ 消息：通用助手先分派，员工完成后通用助手自动接手总结", async () => {
  const h = makeHarness();
  try {
    let call = 0;
    h.setRun(async (params) => {
      call += 1;
      if (call === 1) {
        return okOutcome(
          params,
          "@前端工程师 用户的登录页改造涉及页面开发，请你第一步完成页面修改并交付结果。",
        );
      }
      if (call === 2) return okOutcome(params, "登录页已改为暗色并完成自测。");
      return okOutcome(params, "已完成：登录页已改为暗色并通过自测。");
    });
    const result = await h.sender.send({
      sessionId: h.session.id,
      prompt: "帮我把登录页改成暗色",
      display: "帮我把登录页改成暗色",
      userMessageId: "u1",
    });
    assert.equal(result.ok, true);
    assert.equal(h.runs.length, 3);

    // 第 1 轮：通用助手（协调者）承接用户消息，不直接开干
    assert.equal(h.runs[0].employeeId, null);
    assert.equal(
      h.runs[0].contextPrompt,
      "【指派给：Claude】帮我把登录页改成暗色",
    );
    assert.equal(h.runs[0].recordUserMessage, true);
    assert.equal(h.runs[0].userMessageId, "u1");
    assert.deepEqual(h.runs[0].userMessageMeta, {
      groupAssignment: {
        targetEmployeeId: null,
        routedBy: "fallback",
        mode: "coordinate",
      },
    });
    assert.equal(h.runs[0].assistantMessageMeta, undefined);

    // 第 2 轮：被分派的前端工程师收到定向指令，不再用正文 @ 作为控制提示
    assert.equal(h.runs[1].employeeId, "e-front");
    assert.equal(h.runs[1].recordUserMessage, false);
    assert.equal(h.runs[1].userMessageMeta, undefined);
    assert.match(String(h.runs[1].contextPrompt), /^【协作指派】/);
    assert.ok(String(h.runs[1].contextPrompt).includes("前端工程师"));
    assert.ok(
      String(h.runs[1].contextPrompt).includes(
        "用户的登录页改造涉及页面开发，请你第一步完成页面修改并交付结果。",
      ),
    );
    assert.deepEqual(h.runs[1].assistantMessageMeta, {
      groupActor: { employeeId: "e-front", name: "前端工程师", role: "前端开发" },
    });

    // 第 3 轮：员工交付后通用助手自动接手复核
    assert.equal(h.runs[2].employeeId, null);
    assert.equal(h.runs[2].recordUserMessage, false);
    assert.match(String(h.runs[2].contextPrompt), /^【协作交接】/);
    assert.ok(String(h.runs[2].contextPrompt).includes("前端工程师"));
    assert.equal(String(h.runs[2].contextPrompt).includes("@Claude"), false);

    const turns = h.pushes
      .filter((item) => item.channel === "group:turn")
      .map((item) => item.payload as { employeeId: string | null; snapshot: unknown });
    assert.deepEqual(
      turns.map((turn) => turn.employeeId),
      [null, "e-front", null],
    );
    assert.equal(turns[1].snapshot !== null, true);

    const routing = h.pushes.filter((item) => item.channel === "group:routing");
    assert.equal(routing.length, 2);
    assert.equal((routing[0].payload as { phase: string }).phase, "start");
    const end = routing[1].payload as { phase: string; assignment: unknown };
    assert.equal(end.phase, "end");
    assert.deepEqual(end.assignment, {
      targetEmployeeId: null,
      routedBy: "fallback",
      mode: "coordinate",
    });

    // 整个协作过程只在最后推一次 done
    assert.equal(
      h.pushes.filter((item) => item.channel === "agent:done").length,
      1,
    );
    assert.equal(
      h.pushes.filter((item) => item.channel === "agent:aborted").length,
      0,
    );
    assert.equal(api.getSession(h.ctx, h.session.id)?.employeeId, null);
  } finally {
    h.ctx.close();
  }
});

dbTest("协调者按步骤继续 @ 下一位成员，无 @ 的回复作为最终交付", async () => {
  const h = makeHarness();
  try {
    let call = 0;
    h.setRun(async (params) => {
      call += 1;
      if (call === 1) {
        return okOutcome(
          params,
          "@产品经理 请先梳理图书管理系统的功能范围、角色与核心流程并输出需求文档。",
        );
      }
      if (call === 2) return okOutcome(params, "需求文档已输出到 docs/需求.md。");
      if (call === 3) {
        return okOutcome(params, "@前端工程师 请根据需求文档完成详细设计和页面出码。");
      }
      if (call === 4) return okOutcome(params, "详细设计与代码已完成。");
      return okOutcome(params, "全部完成：需求、设计、出码已交付，建议下一步安排评审。");
    });
    const result = await h.sender.send({
      sessionId: h.session.id,
      prompt: "帮我从0开始设计一个图书管理系统，需求、详细设计、出码、评审",
      display: "帮我从0开始设计一个图书管理系统，需求、详细设计、出码、评审",
      userMessageId: "u2",
    });
    assert.equal(result.ok, true);
    assert.equal(h.runs.length, 5);
    assert.deepEqual(
      h.runs.map((run) => run.employeeId),
      [null, "e-pm", null, "e-front", null],
    );
    assert.match(String(h.runs[1].contextPrompt), /^【协作指派】/);
    assert.ok(String(h.runs[1].contextPrompt).includes("产品经理"));
    assert.match(String(h.runs[3].contextPrompt), /^【协作指派】/);
    assert.ok(String(h.runs[3].contextPrompt).includes("前端工程师"));
    const turns = h.pushes
      .filter((item) => item.channel === "group:turn")
      .map((item) => (item.payload as { employeeId: string | null }).employeeId);
    assert.deepEqual(turns, [null, "e-pm", null, "e-front", null]);
    assert.equal(
      h.pushes.filter((item) => item.channel === "agent:done").length,
      1,
    );
  } finally {
    h.ctx.close();
  }
});

dbTest("协调者直接回答（未 @ 成员）时只运行一轮", async () => {
  const h = makeHarness();
  try {
    h.setRun(async (params) => okOutcome(params, "你好，我是通用助手，有什么可以帮你？"));
    const result = await h.sender.send({
      sessionId: h.session.id,
      prompt: "你好",
      display: "你好",
      userMessageId: "u3",
    });
    assert.equal(result.ok, true);
    assert.equal(h.runs.length, 1);
    assert.equal(h.runs[0].employeeId, null);
    assert.equal(
      h.pushes.filter((item) => item.channel === "agent:done").length,
      1,
    );
  } finally {
    h.ctx.close();
  }
});

dbTest("@ 直接指派：成员直接回答，答完即结束不请协调者复核；非群成员被拒绝", async () => {
  const h = makeHarness();
  try {
    h.setRun(async (params) => {
      if (params.employeeId === "e-qa") return okOutcome(params, "登录流程回归通过。");
      return okOutcome(params, "总结：登录流程回归通过，可以交付。");
    });
    const direct = await h.sender.send({
      sessionId: h.session.id,
      prompt: "@测试工程师 回归一下登录流程",
      display: "@测试工程师 回归一下登录流程",
      employeeIds: ["e-qa"],
      userMessageId: "u4",
    });
    assert.equal(direct.ok, true);
    // 测试工程师直接回答；回复里没有分派块，本轮即结束，不自动唤醒通用助手复核
    assert.deepEqual(
      h.runs.map((run) => run.employeeId),
      ["e-qa"],
    );
    assert.equal(
      h.runs[0].contextPrompt,
      "【指派给：测试工程师】@测试工程师 回归一下登录流程",
    );
    assert.deepEqual(h.runs[0].userMessageMeta, {
      groupAssignment: {
        targetEmployeeId: "e-qa",
        targetSnapshot: {
          employeeId: "e-qa",
          name: "测试工程师",
          role: "测试",
        },
        routedBy: "mention",
        mode: "direct",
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
    const turns = h.pushes
      .filter((item) => item.channel === "group:turn")
      .map((item) => (item.payload as { employeeId: string | null }).employeeId);
    assert.deepEqual(turns, ["e-qa"]);

    // @通用助手：直接由通用助手处理，无 @成员 时结束
    h.setRun(async (params) => okOutcome(params, "好的，已汇总。"));
    const base = await h.sender.send({
      sessionId: h.session.id,
      prompt: "@通用助手 帮我总结一下",
      display: "@通用助手 帮我总结一下",
      employeeIds: [null],
      userMessageId: "u5",
    });
    assert.equal(base.ok, true);
    assert.equal(h.runs[1].employeeId, null);
    assert.equal(
      h.runs[1].contextPrompt,
      "【指派给：Claude】@通用助手 帮我总结一下",
    );
    assert.deepEqual(h.runs[1].userMessageMeta, {
      groupAssignment: {
        targetEmployeeId: null,
        routedBy: "mention",
        mode: "coordinate",
      },
    });

    // 非群成员直接拒绝，不启动运行
    const outsider = await h.sender.send({
      sessionId: h.session.id,
      prompt: "@外援 帮个忙",
      employeeIds: ["e-out"],
      userMessageId: "u6",
    });
    assert.equal(outsider.ok, false);
    assert.equal(h.runs.length, 2);
  } finally {
    h.ctx.close();
  }
});

dbTest("轮次之间点停止：第一位员工后不再启动下一位", async () => {
  const h = makeHarness();
  try {
    h.setRun(async (params) => {
      if (params.employeeId === "e-qa") {
        // 模拟运行中用户点停止：service.abort 返回 false（无运行句柄）→ 登记 canceling
        h.sender.abort(h.session.id);
        return okOutcome(params, "回归完成。");
      }
      return okOutcome(params, "不应运行到这里");
    });
    const result = await h.sender.send({
      sessionId: h.session.id,
      prompt: "@测试工程师 回归一下 @前端工程师 修一下",
      employeeIds: ["e-qa", "e-front"],
      userMessageId: "u7",
    });
    assert.equal(result.ok, true);
    // 用户消息在首轮已落库：后续轮取消按普通 aborted 收尾，不能返回
    // canceled:true（渲染层会据此移除乐观用户消息，导致界面与 DB 不一致）。
    assert.equal(result.canceled, undefined);
    assert.equal(h.runs.length, 1);
    assert.equal(
      h.pushes.filter((item) => item.channel === "agent:aborted").length,
      1,
    );
    assert.equal(
      h.pushes.filter((item) => item.channel === "agent:done").length,
      0,
    );
  } finally {
    h.ctx.close();
  }
});

dbTest("轮次预算覆盖全部模型轮次：耗尽后不再分派并强制收束", async () => {
  const h = makeHarness();
  try {
    let coordinatorCalls = 0;
    h.setRun(async (params) => {
      if (params.employeeId) return okOutcome(params, "已完成。");
      coordinatorCalls += 1;
      if (coordinatorCalls === 1) return okOutcome(params, "@产品经理 请处理。");
      if (coordinatorCalls === 2) return okOutcome(params, "@前端工程师 请处理。");
      return okOutcome(params, "@测试工程师 请处理。");
    });
    const result = await h.sender.send({
      sessionId: h.session.id,
      prompt: "做一个无穷无尽的任务",
      userMessageId: "u8",
    });
    assert.equal(result.ok, true);
    // 预算 8 轮：协调者1 + 产品经理2 + 复核3 + 前端4 + 复核5 + 测试6 + 复核7（已无预算）
    assert.deepEqual(
      h.runs.map((run) => run.employeeId),
      [null, "e-pm", null, "e-front", null, "e-qa", null],
    );
    const lastPrompt = String(h.runs[h.runs.length - 1].contextPrompt);
    assert.ok(lastPrompt.includes("没有剩余预算继续分派"));
    assert.ok(lastPrompt.includes("不要再写分派块"));
    assert.equal(
      h.pushes.filter((item) => item.channel === "agent:done").length,
      1,
    );
  } finally {
    h.ctx.close();
  }
});

dbTest("已发言成员默认不再分派；重复【返工】超过上限后被忽略", async () => {
  const h = makeHarness();
  try {
    let coordinatorCalls = 0;
    let pmCalls = 0;
    h.setRun(async (params) => {
      if (params.employeeId === "e-pm") {
        pmCalls += 1;
        return okOutcome(
          params,
          pmCalls === 1 ? "需求已整理。" : "细节已补充。",
        );
      }
      coordinatorCalls += 1;
      if (coordinatorCalls === 1) {
        return okOutcome(params, "@产品经理 梳理需求。");
      }
      if (coordinatorCalls <= 3) {
        return okOutcome(params, "@产品经理【返工】 请补充细节。");
      }
      return okOutcome(params, "总结：已完成。");
    });
    const result = await h.sender.send({
      sessionId: h.session.id,
      prompt: "梳理需求",
      userMessageId: "u-rework-limit",
    });
    assert.equal(result.ok, true);
    // 第 1 次返工被接受；第 2 次复核再写【返工】被忽略，作为协调者最终答复结束
    assert.deepEqual(
      h.runs.map((run) => run.employeeId),
      [null, "e-pm", null, "e-pm", null],
    );
    assert.ok(
      String(h.runs[3].contextPrompt).includes("（返工）"),
    );
    assert.equal(String(h.runs[4].contextPrompt).includes("返工"), true);
    assert.ok(
      String(h.runs[4].contextPrompt).includes("产品经理"),
    );
  } finally {
    h.ctx.close();
  }
});

dbTest("一条消息 @ 多位成员：按顺序直接回答，中间不经过协调者，答完即结束", async () => {
  const h = makeHarness();
  try {
    h.setRun(async (params) => {
      if (params.employeeId === "e-pm") return okOutcome(params, "需求清单已整理完成。");
      if (params.employeeId === "e-front") return okOutcome(params, "页面实现完成并通过自测。");
      return okOutcome(params, "总结：需求梳理与页面实现均已完成。");
    });
    const result = await h.sender.send({
      sessionId: h.session.id,
      prompt: "@产品经理 梳理需求 @前端工程师 实现页面",
      display: "@产品经理 梳理需求 @前端工程师 实现页面",
      employeeIds: ["e-pm", "e-front"],
      userMessageId: "u9",
    });
    assert.equal(result.ok, true);
    // 两位被 @ 的成员连续作答，最后一位答完本轮即结束，不再请通用助手复核
    assert.deepEqual(
      h.runs.map((run) => run.employeeId),
      ["e-pm", "e-front"],
    );
    assert.equal(
      h.runs[0].contextPrompt,
      "【指派给：产品经理】@产品经理 梳理需求 @前端工程师 实现页面",
    );
    assert.equal(h.runs[0].recordUserMessage, true);
    assert.deepEqual(h.runs[0].userMessageMeta, {
      groupAssignment: {
        targetEmployeeId: "e-pm",
        targetSnapshot: {
          employeeId: "e-pm",
          name: "产品经理",
          role: "产品",
        },
        targetEmployeeIds: ["e-pm", "e-front"],
        routedBy: "mention",
        mode: "direct",
      },
    });
    // 第二位成员同样拿用户原消息作答，前面带自己的处理者标记
    assert.match(String(h.runs[1].contextPrompt), /^【指派给：前端工程师】/);
    assert.ok(String(h.runs[1].contextPrompt).includes("梳理需求"));
    assert.equal(h.runs[1].recordUserMessage, false);
    assert.equal(h.runs[1].userMessageMeta, undefined);
    assert.deepEqual(
      h.runs.map((run) => run.userMessageMeta),
      [h.runs[0].userMessageMeta, undefined],
    );
    const turns = h.pushes
      .filter((item) => item.channel === "group:turn")
      .map((item) => (item.payload as { employeeId: string | null }).employeeId);
    assert.deepEqual(turns, ["e-pm", "e-front"]);
    assert.equal(
      h.pushes.filter((item) => item.channel === "group:routing").length,
      0,
    );
    assert.equal(
      h.pushes.filter((item) => item.channel === "agent:done").length,
      1,
    );
  } finally {
    h.ctx.close();
  }
});

dbTest("成员回复走行首分派块直接接力；已在队列中的目标更新为最新指令", async () => {
  const h = makeHarness();
  try {
    let pmCalls = 0;
    h.setRun(async (params) => {
      if (params.employeeId === "e-pm") {
        pmCalls += 1;
        if (pmCalls === 1) return okOutcome(params, "@前端工程师 请反驳。");
        return okOutcome(params, "结辩：我方立场不变。");
      }
      if (params.employeeId === "e-front") {
        return okOutcome(params, "@产品经理【返工】 请回应。");
      }
      return okOutcome(params, "总结：双方已完成辩论。");
    });
    const result = await h.sender.send({
      sessionId: h.session.id,
      prompt: "@产品经理 和 @前端工程师 辩论一下",
      employeeIds: ["e-pm", "e-front"],
      userMessageId: "u12",
    });
    assert.equal(result.ok, true);
    // 用户同时 @ 两位：产品经理先答，其分派块指向已在队列的前端工程师 → 更新其待执行指令；
    // 前端工程师带【返工】把发言权交回产品经理，产品经理答完即结束本轮（直接问答不请协调者复核）
    assert.deepEqual(
      h.runs.map((run) => run.employeeId),
      ["e-pm", "e-front", "e-pm"],
    );
    // 前端原本在用户队列里，收到的是产品经理分派块里的定向任务
    assert.match(String(h.runs[1].contextPrompt), /^【协作指派】/);
    assert.ok(String(h.runs[1].contextPrompt).includes("请反驳"));
    // 返工轮：上一位成员的回复原文作为上下文
    assert.match(String(h.runs[2].contextPrompt), /^【协作指派】/);
    assert.ok(String(h.runs[2].contextPrompt).includes("请回应"));
    assert.ok(String(h.runs[2].contextPrompt).includes("（返工）"));
    const turns = h.pushes
      .filter((item) => item.channel === "group:turn")
      .map((item) => (item.payload as { employeeId: string | null }).employeeId);
    assert.deepEqual(turns, ["e-pm", "e-front", "e-pm"]);
  } finally {
    h.ctx.close();
  }
});

dbTest("成员互相返工最多一次：超限后确认接力目标被忽略并结束本轮", async () => {
  const h = makeHarness();
  try {
    let pmCalls = 0;
    let frontCalls = 0;
    h.setRun(async (params) => {
      if (params.employeeId === "e-pm") {
        pmCalls += 1;
        return okOutcome(
          params,
          pmCalls === 1
            ? "@前端工程师 请反驳。"
            : "@前端工程师【返工】 请继续反驳。",
        );
      }
      if (params.employeeId === "e-front") {
        frontCalls += 1;
        return okOutcome(params, "@产品经理【返工】 请继续回应。");
      }
      return okOutcome(params, "总结：辩论已收束。");
    });
    const result = await h.sender.send({
      sessionId: h.session.id,
      prompt: "@产品经理 开始辩论",
      employeeIds: ["e-pm"],
      userMessageId: "u13",
    });
    assert.equal(result.ok, true);
    // 产品经理 → 前端（正常）→ 产品经理（返工，第 1 次）→ 前端（返工，第 1 次）
    // 前端再要求产品经理返工超过上限被忽略；用户直接 @ 的轮次到此结束，不请协调者复核
    assert.deepEqual(
      h.runs.map((run) => run.employeeId),
      ["e-pm", "e-front", "e-pm", "e-front"],
    );
    assert.equal(pmCalls, 2);
    assert.equal(frontCalls, 2);
  } finally {
    h.ctx.close();
  }
});

dbTest("多 @ 中包含通用助手时仍走协调者模式，其余成员交给协调者安排", async () => {
  const h = makeHarness();
  try {
    let coordinatorCalls = 0;
    h.setRun(async (params) => {
      if (params.employeeId === "e-front") return okOutcome(params, "页面完成。");
      if (params.employeeId === "e-pm") return okOutcome(params, "需求已整理。");
      coordinatorCalls += 1;
      if (coordinatorCalls === 1) {
        return okOutcome(params, "@前端工程师 请按需求完成页面。");
      }
      return okOutcome(params, "总结：页面已完成。");
    });
    const result = await h.sender.send({
      sessionId: h.session.id,
      prompt: "@产品经理 梳理需求 @通用助手 汇总",
      employeeIds: ["e-pm", null],
      userMessageId: "u11",
    });
    assert.equal(result.ok, true);
    assert.deepEqual(
      h.runs.map((run) => run.employeeId),
      ["e-pm", null, "e-front", null],
    );
    assert.deepEqual(h.runs[0].userMessageMeta, {
      groupAssignment: {
        targetEmployeeId: "e-pm",
        targetSnapshot: {
          employeeId: "e-pm",
          name: "产品经理",
          role: "产品",
        },
        targetEmployeeIds: ["e-pm", null],
        routedBy: "mention",
        mode: "coordinate",
      },
    });
    assert.match(String(h.runs[1].contextPrompt), /^【指派给：Claude】/);
  } finally {
    h.ctx.close();
  }
});

dbTest("多 @ 中任一成员不在群里时整体拒绝，不启动任何运行", async () => {
  const h = makeHarness();
  try {
    const result = await h.sender.send({
      sessionId: h.session.id,
      prompt: "@产品经理 梳理需求 @外援 帮个忙",
      employeeIds: ["e-pm", "e-out"],
      userMessageId: "u10",
    });
    assert.equal(result.ok, false);
    assert.equal(h.runs.length, 0);
  } finally {
    h.ctx.close();
  }
});

dbTest("协作链路快照：推送每棒来源、执行顺序与等待队列", async () => {
  const h = makeHarness();
  try {
    const replies = [
      "@前端工程师 请配合实现登录页。",
      "回归测试已通过。",
      "前端页面已完成。",
      "总结：页面与测试均已完成。",
    ];
    let call = 0;
    h.setRun(async (params) => okOutcome(params, replies[call++] ?? ""));
    const result = await h.sender.send({
      sessionId: h.session.id,
      prompt: "@产品经理 推进登录页改造 @测试工程师 负责验证",
      employeeIds: ["e-pm", "e-qa"],
      userMessageId: "u-chain",
    });
    assert.equal(result.ok, true);
    // FIFO：用户 @ 的测试工程师先于产品经理新分派的前端工程师执行；直接问答答完即结束
    assert.deepEqual(
      h.runs.map((run) => run.employeeId),
      ["e-pm", "e-qa", "e-front"],
    );

    const snapshots = h.pushes
      .filter((item) => item.channel === "group:chain")
      .map((item) => item.payload as {
        state: string;
        items: Array<{
          employeeId: string | null;
          status: string;
          order?: number;
          source: string;
          from: string;
          fromOrder?: number;
        }>;
      });
    assert.ok(snapshots.length >= 4);

    // 第一棒开始前：产品经理执行中，测试工程师还在等待队列里
    assert.equal(snapshots[0].state, "running");
    assert.deepEqual(
      snapshots[0].items.map((item) => [item.employeeId, item.status, item.source]),
      [
        ["e-pm", "running", "user"],
        ["e-qa", "queued", "user"],
      ],
    );
    // 产品经理分派了前端工程师：FIFO 排在用户队列里的测试工程师之后
    assert.deepEqual(
      snapshots[1].items.map((item) => [item.employeeId, item.status, item.source, item.from]),
      [
        ["e-pm", "done", "user", "user"],
        ["e-qa", "running", "user", "user"],
        ["e-front", "queued", "mention", "e-pm"],
      ],
    );

    const final = snapshots[snapshots.length - 1];
    assert.equal(final.state, "done");
    assert.deepEqual(
      final.items.map((item) => [item.employeeId, item.status, item.order, item.source]),
      [
        ["e-pm", "done", 1, "user"],
        ["e-qa", "done", 2, "user"],
        ["e-front", "done", 3, "mention"],
      ],
    );
    // 前端工程师这一棒记录了精确上游（产品经理第 1 棒）
    assert.equal(final.items[2]?.fromOrder, 1);
  } finally {
    h.ctx.close();
  }
});

dbTest("成员回复开头分派块有多行时只接受第一位成员，第二位不会触发接话", async () => {
  const h = makeHarness();
  try {
    h.setRun(async (params) => {
      if (params.employeeId === "e-pm") {
        return okOutcome(
          params,
          "@前端工程师 请完成页面改造。\n@测试工程师 请同步准备回归用例。",
        );
      }
      if (params.employeeId === "e-front") return okOutcome(params, "页面改造已完成。");
      if (params.employeeId === "e-qa") return okOutcome(params, "回归用例已准备好。");
      return okOutcome(params, "总结：页面改造已完成，回归用例待安排。");
    });
    const result = await h.sender.send({
      sessionId: h.session.id,
      prompt: "@产品经理 推进登录页改造",
      employeeIds: ["e-pm"],
      userMessageId: "u-multi-relay",
    });
    assert.equal(result.ok, true);
    // 成员只能直接转交一位：测试工程师不会被直接分派；前端完成后直接问答结束
    assert.deepEqual(
      h.runs.map((run) => run.employeeId),
      ["e-pm", "e-front"],
    );
    // 定向指令只包含发给前端工程师的那一行任务
    assert.ok(String(h.runs[1].contextPrompt).includes("请完成页面改造"));
    assert.equal(String(h.runs[1].contextPrompt).includes("请同步准备回归用例"), false);
  } finally {
    h.ctx.close();
  }
});

dbTest("协调者开头可多行分派多位成员：按行串行、每行只投递自己的任务，正文 @ 忽略", async () => {
  const h = makeHarness();
  try {
    let coordinatorCalls = 0;
    h.setRun(async (params) => {
      if (params.employeeId === "e-pm") return okOutcome(params, "需求已梳理。");
      if (params.employeeId === "e-front") return okOutcome(params, "页面已实现。");
      if (params.employeeId === "e-qa") return okOutcome(params, "不应被分派。");
      coordinatorCalls += 1;
      if (coordinatorCalls === 1) {
        return okOutcome(
          params,
          [
            "@产品经理 请先梳理需求。",
            "@前端工程师 请实现页面。",
            "说明：参考 @测试工程师 的历史用例，稍后同步。",
          ].join("\n"),
        );
      }
      return okOutcome(params, "总结：需求与页面均已完成。");
    });
    const result = await h.sender.send({
      sessionId: h.session.id,
      prompt: "推进登录页改造并补充回归说明",
      userMessageId: "u-multi-dispatch",
    });
    assert.equal(result.ok, true);
    // FIFO 按行顺序串行执行：产品经理 → 前端工程师 → 协调者总结；正文里的 @测试工程师 不触发
    assert.deepEqual(
      h.runs.map((run) => run.employeeId),
      [null, "e-pm", "e-front", null],
    );
    assert.ok(String(h.runs[1].contextPrompt).includes("请先梳理需求"));
    assert.equal(String(h.runs[1].contextPrompt).includes("请实现页面"), false);
    assert.equal(String(h.runs[1].contextPrompt).includes("测试工程师"), false);
    assert.ok(String(h.runs[2].contextPrompt).includes("请实现页面"));
    assert.equal(String(h.runs[2].contextPrompt).includes("请先梳理需求"), false);
    assert.match(String(h.runs[3].contextPrompt), /^【协作交接】/);
  } finally {
    h.ctx.close();
  }
});

dbTest("正文只写成员姓名或非行首 @ 不触发分派；直接 @ 的回复无分派块即结束", async () => {
  const h = makeHarness();
  try {
    let coordinatorCalls = 0;
    h.setRun(async (params) => {
      if (params.employeeId === "e-pm") {
        return okOutcome(
          params,
          "已完成方案，前端工程师的回归用例还需要补，参考 @前端工程师 的说明即可。",
        );
      }
      if (params.employeeId === "e-front") return okOutcome(params, "不应被分派。");
      coordinatorCalls += 1;
      return okOutcome(params, "总结：方案已完成。");
    });
    const result = await h.sender.send({
      sessionId: h.session.id,
      prompt: "@产品经理 推进登录页改造",
      employeeIds: ["e-pm"],
      userMessageId: "u-bare-mention",
    });
    assert.equal(result.ok, true);
    assert.equal(coordinatorCalls, 0);
    assert.deepEqual(
      h.runs.map((run) => run.employeeId),
      ["e-pm"],
    );
  } finally {
    h.ctx.close();
  }
});
