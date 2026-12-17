import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { HANDLER_REGISTRY } from "../src/main/ipc/handlerRegistry.ts";

/**
 * IPC 契约一致性测试。
 *
 * 共享契约（src/shared/contracts/ipc.ts）是唯一通道定义来源。
 * 编译期已由 `handle<C extends IpcInvokeChannel>`、preload 泛型与
 * HANDLER_REGISTRY 的 `satisfies Record<IpcInvokeChannel, string>` 兜底；
 * 这里再做一遍静态核对，覆盖编译器管不到的部分：
 *   1. 契约里每个 invoke 通道都被 handler 实现且只注册一次；
 *   2. HANDLER_REGISTRY 与 handler 实际 `handle()` 调用及归属文件一致；
 *   3. 每个 handler 模块的 register 函数都在 main 入口装配；
 *   4. preload 不绕过契约直接发字面量通道；
 *   5. renderer 类型化客户端与契约 invoke/push 通道一一对应；
 *   6. 主进程发送的 push 通道与契约 push 表一致。
 *
 * 只做源码静态分析，不引入 Electron / 数据库等运行时依赖。
 */

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CONTRACT_PATH = join(ROOT, "src/shared/contracts/ipc.ts");
const MAIN_IPC_DIR = join(ROOT, "src/main/ipc");
const HANDLERS_DIR = join(MAIN_IPC_DIR, "handlers");
const MAIN_IPC_INDEX_PATH = join(MAIN_IPC_DIR, "index.ts");
const PRELOAD_PATH = join(ROOT, "src/preload/index.ts");
const RENDERER_DIR = join(ROOT, "src/renderer");
const RENDERER_IPC_PATH = join(RENDERER_DIR, "lib/ipc.ts");
const REGISTER_PATH = join(MAIN_IPC_DIR, "register.ts");

function parseFile(path: string): ts.SourceFile {
  return ts.createSourceFile(
    path,
    readFileSync(path, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
}

function walk(node: ts.Node, visit: (node: ts.Node) => void): void {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

function lineOf(sf: ts.SourceFile, node: ts.Node): number {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

function walkFiles(dir: string, extensions: readonly string[]): string[] {
  const result: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      result.push(...walkFiles(path, extensions));
    } else if (extensions.some((ext) => path.endsWith(ext))) {
      result.push(path);
    }
  }
  return result.sort();
}

function propertyKeyText(name: ts.PropertyName): string | null {
  if (ts.isStringLiteral(name) || ts.isIdentifier(name) || ts.isNumericLiteral(name)) {
    return name.text;
  }
  return null;
}

/** 从契约接口提取通道 key，并拒绝重复声明或非字符串 key */
function extractChannelKeys(sf: ts.SourceFile, interfaceName: string): string[] {
  const declarations = sf.statements.filter(
    (statement): statement is ts.InterfaceDeclaration =>
      ts.isInterfaceDeclaration(statement) && statement.name.text === interfaceName,
  );
  assert.equal(declarations.length, 1, `契约中应恰好声明一次 ${interfaceName}`);
  const declaration = declarations[0];
  const keys: string[] = [];
  for (const member of declaration.members) {
    assert.ok(
      ts.isPropertySignature(member),
      `${interfaceName} 只应包含属性通道声明: ${member.getText(sf)}`,
    );
    const key = member.name && propertyKeyText(member.name);
    assert.ok(key, `${interfaceName} 存在非法通道 key: ${member.getText(sf)}`);
    keys.push(key);
  }
  const duplicates = keys.filter((key, index) => keys.indexOf(key) !== index);
  assert.deepEqual(duplicates, [], `${interfaceName} 存在重复通道声明`);
  return keys;
}

function contractChannels(): { invoke: string[]; push: string[] } {
  const sf = parseFile(CONTRACT_PATH);
  return {
    invoke: extractChannelKeys(sf, "IpcInvokeMap"),
    push: extractChannelKeys(sf, "IpcPushMap"),
  };
}

interface HandleCall {
  channel: string;
  owner: string;
  file: string;
  line: number;
}

function scanHandlerRegistrations(): HandleCall[] {
  const calls: HandleCall[] = [];
  const files = readdirSync(HANDLERS_DIR)
    .filter((name) => name.endsWith(".ts"))
    .sort();
  for (const name of files) {
    const file = join(HANDLERS_DIR, name);
    const sf = parseFile(file);
    walk(sf, (node) => {
      if (
        !ts.isCallExpression(node) ||
        !ts.isIdentifier(node.expression) ||
        node.expression.text !== "handle"
      ) {
        return;
      }
      const first = node.arguments[0];
      assert.ok(
        first && ts.isStringLiteral(first),
        `${name}:${lineOf(sf, node)} handle() 的通道名必须是字符串字面量，不能绕过契约`,
      );
      calls.push({
        channel: first.text,
        owner: basename(name, ".ts"),
        file,
        line: lineOf(sf, node),
      });
    });
  }
  return calls;
}

test("契约通道定义无重复，invoke 与 push 通道互不重叠", () => {
  const { invoke, push } = contractChannels();
  assert.ok(invoke.length > 0, "IpcInvokeMap 不能为空");
  assert.ok(push.length > 0, "IpcPushMap 不能为空");

  const invokeSet = new Set(invoke);
  const pushSet = new Set(push);
  const overlap = invoke.filter((channel) => pushSet.has(channel));
  assert.deepEqual(overlap, [], "同一通道不能同时出现在 invoke 与 push 表中");
  assert.equal(invokeSet.size, invoke.length);
  assert.equal(pushSet.size, push.length);
});

test("handler 注册与契约 invoke 通道一一对应（不缺失、不重复、无多余）", () => {
  const { invoke } = contractChannels();
  const calls = scanHandlerRegistrations();

  const byChannel = new Map<string, HandleCall[]>();
  for (const call of calls) {
    const list = byChannel.get(call.channel) ?? [];
    list.push(call);
    byChannel.set(call.channel, list);
  }

  const invokeSet = new Set(invoke);
  const missing = invoke.filter((channel) => !byChannel.has(channel));
  const extra = [...byChannel.keys()].filter((channel) => !invokeSet.has(channel));
  const duplicates = [...byChannel.entries()]
    .filter(([, list]) => list.length > 1)
    .map(([channel, list]) => ({
      channel,
      sites: list.map((call) => `${call.owner}.ts:${call.line}`),
    }));

  assert.deepEqual(missing, [], "契约中存在但主进程未注册 handler 的通道");
  assert.deepEqual(extra, [], "主进程注册了但契约中不存在的通道");
  assert.deepEqual(duplicates, [], "同一通道被重复注册 handler");
});

test("主进程只通过 register.ts 的 handle() 注册 invoke 通道", () => {
  const bypasses: string[] = [];
  for (const file of walkFiles(join(ROOT, "src/main"), [".ts", ".tsx"])) {
    const sf = parseFile(file);
    walk(sf, (node) => {
      if (
        !ts.isCallExpression(node) ||
        !ts.isPropertyAccessExpression(node.expression) ||
        node.expression.getText(sf) !== "ipcMain.handle"
      ) {
        return;
      }
      const first = node.arguments[0];
      const isRegister = file === REGISTER_PATH;
      const usesChannel =
        first && ts.isIdentifier(first) && first.text === "channel";
      if (!isRegister || !usesChannel) {
        bypasses.push(
          `${file.slice(ROOT.length).replace(/\\/g, "/")}:${lineOf(sf, node)}`,
        );
      }
    });
  }
  assert.deepEqual(bypasses, [], "发现绕过 handle() 契约注册的直接 ipcMain.handle 调用");
});

test("HANDLER_REGISTRY 与契约及 handler 实际归属一致", () => {
  const { invoke } = contractChannels();
  const calls = scanHandlerRegistrations();
  const registry = HANDLER_REGISTRY as Record<string, string>;

  const registryKeys = Object.keys(registry).sort();
  const invokeKeys = [...invoke].sort();
  assert.deepEqual(
    registryKeys.filter((key) => !invoke.includes(key)),
    [],
    "HANDLER_REGISTRY 包含契约中不存在的通道",
  );
  assert.deepEqual(
    invokeKeys.filter((key) => !Object.hasOwn(registry, key)),
    [],
    "共享契约新增了通道但 HANDLER_REGISTRY 未登记，tsc 也会报缺少属性",
  );

  const mismatchedOwner = calls
    .filter((call) => registry[call.channel] !== call.owner)
    .map((call) => ({
      channel: call.channel,
      registered: registry[call.channel],
      actual: `${call.owner}.ts:${call.line}`,
    }));
  assert.deepEqual(mismatchedOwner, [], "HANDLER_REGISTRY 登记的归属模块与实际 handle() 调用不一致");

  const handlerFiles = new Set(
    readdirSync(HANDLERS_DIR)
      .filter((name) => name.endsWith(".ts"))
      .map((name) => basename(name, ".ts")),
  );
  const unknownOwners = [...new Set(Object.values(registry))].filter(
    (owner) => !handlerFiles.has(owner),
  );
  assert.deepEqual(unknownOwners, [], "HANDLER_REGISTRY 指向了不存在的 handler 模块");
});

test("全部 handler 注册函数都在 main 入口装配且被调用", () => {
  const exported = new Map<string, string>();
  for (const name of readdirSync(HANDLERS_DIR).filter((item) => item.endsWith(".ts"))) {
    const sf = parseFile(join(HANDLERS_DIR, name));
    for (const statement of sf.statements) {
      if (
        ts.isFunctionDeclaration(statement) &&
        statement.name &&
        /^register\w+Handlers$/.test(statement.name.text)
      ) {
        assert.ok(
          statement.modifiers?.some((mod) => mod.kind === ts.SyntaxKind.ExportKeyword),
          `${name} 中的 ${statement.name.text} 必须导出`,
        );
        exported.set(statement.name.text, name);
      }
    }
  }
  assert.ok(exported.size > 0, "未发现任何 handler 注册函数");

  const indexSf = parseFile(MAIN_IPC_INDEX_PATH);
  const imported = new Set<string>();
  for (const statement of indexSf.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      !/^\.\/handlers\/[\w-]+$/.test(statement.moduleSpecifier.text)
    ) {
      continue;
    }
    const bindings = statement.importClause?.namedBindings;
    assert.ok(
      bindings && ts.isNamedImports(bindings),
      `main 入口应命名导入 handler 注册函数: ${statement.getText(indexSf)}`,
    );
    for (const element of bindings.elements) {
      imported.add(element.name.text);
    }
  }

  const called = new Set<string>();
  walk(indexSf, (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      called.add(node.expression.text);
    }
  });

  const exportedNames = [...exported.keys()].sort();
  assert.deepEqual(
    exportedNames.filter((name) => !imported.has(name)),
    [],
    "handler 注册函数已导出但未在 main 入口导入",
  );
  assert.deepEqual(
    exportedNames.filter((name) => !called.has(name)),
    [],
    "handler 注册函数已导入但未在 main 入口调用",
  );
  assert.deepEqual(
    [...imported].filter((name) => !exported.has(name)).sort(),
    [],
    "main 入口导入了不存在的 handler 注册函数",
  );
});

test("preload 仅通过契约泛型转发 invoke / subscribe，不写死字面量通道", () => {
  const sf = parseFile(PRELOAD_PATH);
  const functions = new Map<string, ts.FunctionDeclaration>();
  for (const statement of sf.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name) {
      functions.set(statement.name.text, statement);
    }
  }

  const expectGenericConstraint = (name: string, constraint: string): void => {
    const fn = functions.get(name);
    assert.ok(fn, `preload 缺少 ${name} 函数`);
    const constraintText = fn.typeParameters?.[0]?.constraint?.getText(sf) ?? "";
    assert.equal(
      constraintText,
      constraint,
      `preload 的 ${name} 通道类型必须约束为 ${constraint}`,
    );
  };
  expectGenericConstraint("invoke", "IpcInvokeChannel");
  expectGenericConstraint("subscribe", "IpcPushChannel");

  let ipcRendererCalls = 0;
  walk(sf, (node) => {
    if (
      !ts.isCallExpression(node) ||
      !ts.isPropertyAccessExpression(node.expression) ||
      !ts.isIdentifier(node.expression.expression) ||
      node.expression.expression.text !== "ipcRenderer"
    ) {
      return;
    }
    const method = node.expression.name.text;
    if (method === "removeListener") return;
    ipcRendererCalls += 1;
    const first = node.arguments[0];
    assert.ok(
      first && ts.isIdentifier(first) && first.text === "channel",
      `preload 中 ipcRenderer.${method} 必须透传泛型变量 channel，不能写死字面量`,
    );
  });
  assert.equal(ipcRendererCalls, 2, "preload 只应有 invoke 与 on 两处直接 ipcRenderer 通道调用");
});

test("renderer 类型化客户端覆盖契约全部 invoke / push 通道且无未登记通道", () => {
  const { invoke, push } = contractChannels();
  const sf = parseFile(RENDERER_IPC_PATH);

  const invoked = new Set<string>();
  const subscribed = new Set<string>();
  const nonLiteralBypass: string[] = [];

  walk(sf, (node) => {
    if (!ts.isCallExpression(node)) return;
    if (!ts.isIdentifier(node.expression)) return;
    const callee = node.expression.text;
    if (callee !== "call" && callee !== "on") return;
    const first = node.arguments[0];
    if (first && ts.isStringLiteral(first)) {
      (callee === "call" ? invoked : subscribed).add(first.text);
      return;
    }
    // 通用封装内部允许把通道变量继续透传（如 subscribePush -> on(channel, cb)）
    if (first && ts.isIdentifier(first)) return;
    nonLiteralBypass.push(`${callee}(${first?.getText(sf) ?? ""})`);
  });

  assert.deepEqual(nonLiteralBypass, [], "renderer ipc 客户端存在无法静态核对的通道调用");

  const invokeSet = new Set(invoke);
  const pushSet = new Set(push);
  assert.deepEqual(
    invoke.filter((channel) => !invoked.has(channel)),
    [],
    "契约 invoke 通道未在 renderer 类型化客户端暴露",
  );
  assert.deepEqual(
    [...invoked].filter((channel) => !invokeSet.has(channel)),
    [],
    "renderer 客户端调用了契约中不存在的 invoke 通道",
  );
  assert.deepEqual(
    push.filter((channel) => !subscribed.has(channel)),
    [],
    "契约 push 通道未在 renderer 类型化客户端订阅",
  );
  assert.deepEqual(
    [...subscribed].filter((channel) => !pushSet.has(channel)),
    [],
    "renderer 客户端订阅了契约中不存在的 push 通道",
  );
});

test("主进程发送的 push 通道与契约 push 表一致", () => {
  const { push } = contractChannels();
  const emitted = new Set<string>();

  for (const file of walkFiles(join(ROOT, "src/main"), [".ts"])) {
    const sf = parseFile(file);
    walk(sf, (node) => {
      if (!ts.isCallExpression(node)) return;
      const callee = node.expression;
      const isPushCall =
        ts.isIdentifier(callee) && (callee.text === "push" || callee.text === "emit");
      const isWebContentsSend =
        ts.isPropertyAccessExpression(callee) &&
        callee.name.text === "send" &&
        callee.expression.getText(sf).endsWith("webContents");
      if (!isPushCall && !isWebContentsSend) return;
      const first = node.arguments[0];
      if (first && ts.isStringLiteral(first)) emitted.add(first.text);
    });
  }

  const pushSet = new Set(push);
  assert.deepEqual(
    push.filter((channel) => !emitted.has(channel)),
    [],
    "契约 push 通道在主进程中没有任何发送点",
  );
  assert.deepEqual(
    [...emitted].filter((channel) => !pushSet.has(channel)),
    [],
    "主进程发送了契约中不存在的 push 通道",
  );
});
