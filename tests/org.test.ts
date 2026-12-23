import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "esbuild";

/**
 * 智能组织：迁移 / 归属校验 / 层级委派与逐级汇报。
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

const stubPlugin: Plugin = {
  name: "org-test-stubs",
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
      // Agent provider 注册表依赖 Vite 的 import.meta.glob，测试里只做空桩
      "agents-registry-stub": 'export function getProvider() { return undefined; } export function listProviders() { return []; }',
    };
    buildApi.onResolve({ filter: /agents\/registry(\.ts)?$/ }, () => ({
      path: "agents-registry-stub",
      namespace: "stub",
    }));
    const isChatSend = (importer: string) =>
      importer.replace(/\\/g, "/").endsWith("/sessions/chat-send.ts");
    const stubs: Array<[RegExp, string]> = [
      [/^\.\/runtime$/, "sessions/chat-send.ts:./runtime"],
      [/^\.\/title$/, "sessions/chat-send.ts:./title"],
      [/^\.\.\/ipc\/push$/, "sessions/chat-send.ts:../ipc/push"],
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
      'export { createSession, getSession } from "./src/main/db/repositories/sessions.ts";',
      'export { createGroupRow } from "./src/main/db/repositories/groups.ts";',
      'export { MIGRATIONS, runMigrations } from "./src/main/db/migrations/index.ts";',
      'export { placeEmployee, createOrgUnit, updateOrgUnit, deleteOrgUnit, getOrgSummary, createCompany, updateCompany } from "./src/main/org/service.ts";',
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
  createGroupRow: typeof import("../src/main/db/repositories/groups.ts").createGroupRow;
  MIGRATIONS: typeof import("../src/main/db/migrations/index.ts").MIGRATIONS;
  runMigrations: typeof import("../src/main/db/migrations/index.ts").runMigrations;
  placeEmployee: typeof import("../src/main/org/service.ts").placeEmployee;
  createOrgUnit: typeof import("../src/main/org/service.ts").createOrgUnit;
  deleteOrgUnit: typeof import("../src/main/org/service.ts").deleteOrgUnit;
  getOrgSummary: typeof import("../src/main/org/service.ts").getOrgSummary;
  createCompany: typeof import("../src/main/org/service.ts").createCompany;
  updateCompany: typeof import("../src/main/org/service.ts").updateCompany;
  updateOrgUnit: typeof import("../src/main/org/service.ts").updateOrgUnit;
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

function makeOrgHarness() {
  const ctx = api.createDbContext(":memory:");
  api.runMigrations(ctx, api.MIGRATIONS);
  const now = Date.now();
  const insertEmployee = ctx.prepare(
    "INSERT INTO digital_employees (id, name, role, description, avatar, enabled, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  );
  const people: Array<[string, string, string]> = [
    ["e-ceo", "陈远", "创始人 & CEO"],
    ["e-pd", "周岚", "产品总监"],
    ["e-pm", "林夏", "产品经理"],
    ["e-ur", "赵一鸣", "用户研究员"],
  ];
  for (const [id, name, role] of people) {
    insertEmployee.run(id, name, role, `负责${role}工作`, null, 1, now, now);
  }

  const created = api.updateCompany(ctx, "星河科技");
  const root = created.company!;
  const dept = api.createOrgUnit(ctx, { name: "产品部", parentId: root.id });
  const deptId = dept.units[0].id;
  api.placeEmployee(ctx, { employeeId: "e-ceo", orgUnitId: root.id, managerId: null });
  api.placeEmployee(ctx, { employeeId: "e-pd", orgUnitId: deptId, managerId: "e-ceo" });
  api.placeEmployee(ctx, { employeeId: "e-pm", orgUnitId: deptId, managerId: "e-pd" });
  api.placeEmployee(ctx, { employeeId: "e-ur", orgUnitId: deptId, managerId: "e-pm" });

  const group = api.createGroupRow(ctx, {
    name: "星河科技",
    agentId: "claude",
    orgId: root.id,
  });
  const session = api.createSession(
    ctx,
    "claude",
    "project-test",
    "/tmp/project",
    "星河科技",
    null,
    "group",
    null,
    "bypassPermissions",
    null,
    group.id,
  );

  const runs: RunParams[] = [];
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
  const sender = api.createChatSender({
    ctx,
    service: service as never,
    deps: {
      prepareRun: async () => ({
        configDir: null,
        extraArgs: [],
        warnings: [],
        env: undefined,
        envRemove: undefined,
        systemPrompt: "",
      }),
      push: () => {},
      flushEvents: () => {},
    },
  });
  return {
    ctx,
    root,
    deptId,
    group,
    session,
    runs,
    sender,
    setRun: (fn: (params: RunParams) => Promise<Record<string, unknown>>) => {
      runImpl = fn;
    },
  };
}

dbTest("迁移内置默认公司「我的公司」；公司可改名、不可重复创建、不可删除", () => {
  const ctx = api.createDbContext(":memory:");
  api.runMigrations(ctx, api.MIGRATIONS);
  const summary = api.getOrgSummary(ctx);
  assert.equal(summary.company?.name, "我的公司");
  assert.equal(summary.company?.parentId, null);
  assert.equal(summary.units.length, 0);

  assert.throws(() => api.createCompany(ctx, "第二家公司"), /已存在公司/);
  const renamed = api.updateCompany(ctx, " Nova Labs ");
  assert.equal(renamed.company?.name, "Nova Labs");
  // 公司根节点不允许删除
  assert.throws(() => api.deleteOrgUnit(ctx, renamed.company!.id), /根节点不能删除/);
});

dbTest("归属校验：拒绝成环、移出组织时解除下属关系", () => {
  const h = makeOrgHarness();
  assert.throws(
    () => api.placeEmployee(h.ctx, { employeeId: "e-ceo", orgUnitId: h.root.id, managerId: "e-ur" }),
    /不能选择自己或自己的下属/,
  );
  assert.throws(
    () => api.placeEmployee(h.ctx, { employeeId: "e-ur", orgUnitId: null, managerId: "e-pm" }),
    /移出组织架构时不能设置上级/,
  );
  // 搬走中间层：直接下属释放为顶层，不再指向已移出组织的员工
  api.placeEmployee(h.ctx, { employeeId: "e-pm", orgUnitId: null, managerId: null });
  const summary = api.getOrgSummary(h.ctx);
  const ur = summary.employees.find((e) => e.id === "e-ur")!;
  assert.equal(ur.managerId, null);
  // 有成员 / 子节点的部门不能删
  assert.throws(() => api.deleteOrgUnit(h.ctx, h.deptId), /还有成员/);
});

dbTest("编辑部门：改名与调整上级；不能把部门挂到自己或子部门下", () => {
  const ctx = api.createDbContext(":memory:");
  api.runMigrations(ctx, api.MIGRATIONS);
  const root = api.updateCompany(ctx, "星河科技").company!;
  const withParent = api.createOrgUnit(ctx, { name: "研发部", parentId: root.id });
  const parentId = withParent.units[0].id;
  const withChild = api.createOrgUnit(ctx, { name: "前端组", parentId });
  const childId = withChild.units.find((u) => u.name === "前端组")!.id;
  const withOther = api.createOrgUnit(ctx, { name: "产品部", parentId: root.id });
  const otherId = withOther.units.find((u) => u.name === "产品部")!.id;

  const renamed = api.updateOrgUnit(ctx, { id: parentId, name: "技术部", parentId: root.id });
  assert.ok(renamed.units.some((u) => u.id === parentId && u.name === "技术部"));
  // 成环：把父部门挂到它自己的子部门下
  assert.throws(
    () => api.updateOrgUnit(ctx, { id: parentId, name: "技术部", parentId: childId }),
    /不能选择自己或自己的子部门/,
  );
  // 调整上级：把前端组挂到产品部
  const moved = api.updateOrgUnit(ctx, { id: childId, name: "前端组", parentId: otherId });
  assert.equal(moved.units.find((u) => u.id === childId)?.parentId, otherId);
  // 根节点不能通过部门编辑改上级
  assert.throws(
    () => api.updateOrgUnit(ctx, { id: root.id, name: "星河科技", parentId: parentId }),
    /根节点/,
  );
});

dbTest("删除部门；公司根节点始终保持", () => {
  const ctx = api.createDbContext(":memory:");
  api.runMigrations(ctx, api.MIGRATIONS);
  const rootId = api.getOrgSummary(ctx).company!.id;
  const withUnit = api.createOrgUnit(ctx, { name: "临时部门", parentId: rootId });
  const tempUnitId = withUnit.units.find((u) => u.name === "临时部门")!.id;
  const deletedUnit = api.deleteOrgUnit(ctx, tempUnitId);
  assert.equal(deletedUnit.units.length, 0);
  assert.equal(deletedUnit.company?.id, rootId);
  assert.throws(() => api.deleteOrgUnit(ctx, rootId), /根节点不能删除/);
});

dbTest("组织会话：领导向下委派、下属逐级向委派上级汇报，最后交协调者收尾", async () => {
  const h = makeOrgHarness();
  const scripted: Record<string, string> = {
    "": "@周岚 这个需求请产品部统筹处理。",
    "e-pd": "@林夏 你来牵头竞品调研。",
    "e-pm": "@赵一鸣 负责用户访谈。",
    "e-ur": "访谈完成，得出三条关键发现。",
  };
  let pmWakeCount = 0;
  h.setRun(async (params) => {
    const empId = String(params.employeeId ?? "");
    // 第二次轮到林夏（被下属汇报唤醒）：输出汇总结论
    if (empId === "e-pm") {
      pmWakeCount += 1;
      if (pmWakeCount > 1) return okOutcome(params, "调研结论已汇总。");
    }
    if (empId === "e-pd" && h.runs.length > 3) {
      return okOutcome(params, "产品部已完成，方向明确。");
    }
    if (empId === "") {
      if (h.runs.length > 1) return okOutcome(params, "最终总结：以上是产品团队的调研结论。");
      return okOutcome(params, scripted[""]);
    }
    return okOutcome(params, scripted[empId] ?? "");
  });

  const result = await h.sender.send({
    sessionId: h.session.id,
    prompt: "帮我调研竞品并给出优化建议",
    userMessageId: "u-1",
  });
  assert.equal(result.ok, true);

  // 执行顺序：协调者 → 产品总监 → 产品经理 → 研究员 → 产品经理(汇报回传) → 产品总监(汇报回传) → 协调者总结
  const actors = h.runs.map((p) => (p.employeeId as string | null) ?? "");
  assert.deepEqual(actors, ["", "e-pd", "e-pm", "e-ur", "e-pm", "e-pd", ""]);

  // 汇报回传使用「下属汇报」提示词
  assert.match(String(h.runs[4].contextPrompt), /【下属汇报】/);
  assert.match(String(h.runs[4].contextPrompt), /赵一鸣/);
  assert.match(String(h.runs[5].contextPrompt), /【下属汇报】/);
  assert.match(String(h.runs[5].contextPrompt), /林夏/);
  assert.match(String(h.runs[6].contextPrompt), /【组织协作交接】/);

  // 层级流转标签：委派 / 汇报 / 交还
  const handoffOf = (params: RunParams) =>
    (params.assistantMessageMeta as { groupHandoff?: { kind: string } } | undefined)
      ?.groupHandoff?.kind;
  assert.equal(handoffOf(h.runs[1]), "assign");
  assert.equal(handoffOf(h.runs[2]), "assign");
  assert.equal(handoffOf(h.runs[3]), "assign");
  assert.equal(handoffOf(h.runs[4]), "report");
  assert.equal(handoffOf(h.runs[5]), "report");
  assert.equal(handoffOf(h.runs[6]), "complete");
});

dbTest("组织会话：员工越级 @ 不会被解析为接力目标", async () => {
  const h = makeOrgHarness();
  // 协调者直接分派给产品经理（跳过总监）；产品经理试图越级 @CEO，应被忽略并回退给协调者
  let call = 0;
  h.setRun(async (params) => {
    call += 1;
    if (call === 1) return okOutcome(params, "@林夏 你直接处理。");
    if (call === 2) return okOutcome(params, "@陈远 老板请指示。");
    return okOutcome(params, "总结完成。");
  });
  const result = await h.sender.send({
    sessionId: h.session.id,
    prompt: "处理一下这个需求",
    userMessageId: "u-2",
  });
  assert.equal(result.ok, true);
  const actors = h.runs.map((p) => (p.employeeId as string | null) ?? "");
  // 不会出现 CEO；产品经理无有效 @ → 交协调者收尾
  assert.deepEqual(actors, ["", "e-pm", ""]);
});
