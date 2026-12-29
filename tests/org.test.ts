import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "esbuild";

/**
 * 智能组织：迁移 / 归属校验 / 员工页归属写入路径。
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
  name: "org-test-sqlite",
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
      'export { placeEmployee, createOrgUnit, updateOrgUnit, deleteOrgUnit, getOrgSummary, createCompany, updateCompany } from "./src/main/org/service.ts";',
      'export { createEmployee, updateEmployee } from "./src/main/employees/service.ts";',
      'export { getDigitalEmployee } from "./src/main/db/repositories/employees.ts";',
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
  placeEmployee: typeof import("../src/main/org/service.ts").placeEmployee;
  createOrgUnit: typeof import("../src/main/org/service.ts").createOrgUnit;
  deleteOrgUnit: typeof import("../src/main/org/service.ts").deleteOrgUnit;
  getOrgSummary: typeof import("../src/main/org/service.ts").getOrgSummary;
  createCompany: typeof import("../src/main/org/service.ts").createCompany;
  updateCompany: typeof import("../src/main/org/service.ts").updateCompany;
  updateOrgUnit: typeof import("../src/main/org/service.ts").updateOrgUnit;
  createEmployee: typeof import("../src/main/employees/service.ts").createEmployee;
  updateEmployee: typeof import("../src/main/employees/service.ts").updateEmployee;
  getDigitalEmployee: typeof import("../src/main/db/repositories/employees.ts").getDigitalEmployee;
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

function makeOrgContext() {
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
  return { ctx, root, deptId };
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
  const h = makeOrgContext();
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

dbTest("员工页保存路径：移出组织时同步解除其直接下属的汇报线", () => {
  const h = makeOrgContext();
  const pd = api.getDigitalEmployee(h.ctx, "e-pd")!;
  const updated = api.updateEmployee(h.ctx, "e-pd", {
    ...pd,
    orgUnitId: null,
    managerId: null,
  });
  assert.equal(updated?.orgUnitId, null);
  assert.equal(updated?.managerId, null);
  const pm = api.getDigitalEmployee(h.ctx, "e-pm")!;
  assert.equal(pm.managerId, null);
});

dbTest("员工页保存路径：上级成环被拒绝且整单回滚（档案不落库）", () => {
  const h = makeOrgContext();
  const ceo = api.getDigitalEmployee(h.ctx, "e-ceo")!;
  assert.throws(
    () =>
      api.updateEmployee(h.ctx, "e-ceo", {
        ...ceo,
        name: "改名不应生效",
        managerId: "e-ur",
      }),
    /不能选择自己或自己的下属作为上级/,
  );
  const after = api.getDigitalEmployee(h.ctx, "e-ceo")!;
  assert.equal(after.name, "陈远");
  assert.equal(after.managerId, null);
});

dbTest("员工页保存路径：拒绝不存在的部门且归属保持不变", () => {
  const h = makeOrgContext();
  const pm = api.getDigitalEmployee(h.ctx, "e-pm")!;
  assert.throws(
    () =>
      api.updateEmployee(h.ctx, "e-pm", {
        ...pm,
        orgUnitId: "missing-unit",
      }),
    /组织节点不存在/,
  );
  assert.equal(api.getDigitalEmployee(h.ctx, "e-pm")!.orgUnitId, h.deptId);
});

dbTest("新建员工：移出组织时不能设置上级，且不会留下半成品记录", () => {
  const h = makeOrgContext();
  assert.throws(
    () =>
      api.createEmployee(h.ctx, {
        name: "新员工",
        role: "测试",
        description: "",
        avatar: null,
        systemPrompt: "",
        mcpServers: [],
        skills: [],
        knowledgeBases: [],
        enabled: true,
        orgUnitId: null,
        managerId: "e-pd",
        agentId: "",
        model: "",
        reasoningEffort: "",
      }),
    /移出组织架构时不能设置上级/,
  );
  const summary = api.getOrgSummary(h.ctx);
  assert.equal(summary.employees.some((employee) => employee.name === "新员工"), false);
});
