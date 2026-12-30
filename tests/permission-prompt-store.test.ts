import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "esbuild";

/**
 * 授权询问队列回归测试：
 * - resolved 先于 hydrate 快照到达时，迟到快照不能把已失效请求“复活”；
 * - 回答时主进程返回 expired，界面必须移除该请求而不是留下关不掉的弹窗。
 */

const ipcStub = `
export const ipc = {
  respondPermission: (...args) => globalThis.__permissionRespond(...(args)),
};
`;
const toastStub = `
export const toast = { error() {}, success() {}, info() {} };
`;
const i18nStub = `
export function t(key) { return key; }
`;

const stubPlugin: Plugin = {
  name: "permission-prompt-store-stubs",
  setup(buildApi) {
    const stubs: Array<[RegExp, string, string]> = [
      [/^\.\.\/lib\/ipc$/, "permissionPrompt.ts:ipc", ipcStub],
      [/^\.\/toast$/, "permissionPrompt.ts:toast", toastStub],
      [/^\.\.\/i18n$/, "permissionPrompt.ts:i18n", i18nStub],
    ];
    const stubContents = new Map(stubs.map(([, key, contents]) => [key, contents]));
    for (const [filter, key] of stubs) {
      buildApi.onResolve({ filter }, (args) =>
        args.importer.replace(/\\/g, "/").endsWith("/stores/permissionPrompt.ts")
          ? { path: key, namespace: "pp-stub" }
          : null,
      );
    }
    buildApi.onLoad({ filter: /.*/, namespace: "pp-stub" }, (args) => ({
      contents: stubContents.get(args.path) ?? "",
      loader: "js",
    }));
  },
};

const rootDir = fileURLToPath(new URL("..", import.meta.url));
const bundled = await build({
  stdin: {
    contents:
      'export { usePermissionPromptStore } from "./src/renderer/stores/permissionPrompt.ts";',
    resolveDir: rootDir,
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  logLevel: "silent",
  alias: {
    "@shared": `${rootDir}/src/shared`,
  },
  plugins: [stubPlugin],
});

type Api = {
  usePermissionPromptStore: typeof import("../src/renderer/stores/permissionPrompt.ts").usePermissionPromptStore;
};
const api = (await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`
)) as Api;
const store = api.usePermissionPromptStore;

function view(requestId: string) {
  return {
    requestId,
    sessionId: "s1",
    toolName: "Write",
    displayName: "Write",
    description: "",
    input: {},
    permissionSuggestions: [],
    createdAt: 1,
    expiresAt: 2,
  };
}

function resetStore(): void {
  store.setState({
    byId: {},
    order: [],
    activeId: null,
    submitting: false,
    countBySession: {},
    errors: {},
    resolvedIds: {},
  });
}

test("resolved 先于 hydrate 到达：迟到的待处理列表快照不会复活请求", () => {
  resetStore();
  store.getState().resolve({
    sessionId: "s1",
    requestId: "r-early",
    reason: "aborted",
  });
  store.getState().hydrate([view("r-early"), view("r-live")]);
  assert.equal(store.getState().byId["r-early"], undefined);
  assert.deepEqual(store.getState().order, ["r-live"]);

  // 已解决的 id 后续入队 / 再次 hydrate 同样被忽略
  store.getState().enqueue(view("r-early"));
  store.getState().hydrate([view("r-early")]);
  assert.deepEqual(store.getState().order, ["r-live"]);
});

test("回答时主进程返回 expired：请求直接移除，不留幽灵弹窗", async () => {
  resetStore();
  (globalThis as unknown as {
    __permissionRespond: () => Promise<unknown>;
  }).__permissionRespond = async () => ({
    ok: false,
    error: "expired",
    expired: true,
  });
  try {
    store.getState().enqueue(view("r-expired"));
    assert.deepEqual(store.getState().order, ["r-expired"]);
    await store.getState().answer("r-expired", "allow");
    assert.equal(store.getState().byId["r-expired"], undefined);
    assert.deepEqual(store.getState().order, []);
    assert.equal(store.getState().errors["r-expired"], undefined);
    assert.equal(store.getState().submitting, false);
  } finally {
    delete (globalThis as unknown as { __permissionRespond?: unknown })
      .__permissionRespond;
  }
});
