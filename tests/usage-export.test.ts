import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "esbuild";
import { parseUsageExportInput } from "../src/main/usage/export.ts";

const ELECTRON_SHIM = `
export const dialog = {
  showSaveDialog: async (_win, opts) => {
    const state = globalThis.__novaDialogState;
    if (state) state.calls.push(opts);
    return state ? state.result : { canceled: true };
  },
};
export const shell = { openPath: async () => "", showItemInFolder: () => {} };
export default { dialog, shell };
`;

const PUSH_SHIM = `
export function getMainWindow() {
  return globalThis.__novaMainWindow ?? null;
}
`;

const stubPlugin: Plugin = {
  name: "usage-export-stubs",
  setup(buildApi) {
    buildApi.onResolve({ filter: /^electron$/ }, () => ({
      path: "electron",
      namespace: "electron-shim",
    }));
    buildApi.onLoad({ filter: /.*/, namespace: "electron-shim" }, () => ({
      contents: ELECTRON_SHIM,
      loader: "js",
    }));
    buildApi.onResolve({ filter: /^\.\/push$/ }, (args) => {
      if (!args.importer.replace(/\\/g, "/").endsWith("/ipc/nativeUi.ts")) {
        return null;
      }
      return { path: "push", namespace: "push-shim" };
    });
    buildApi.onLoad({ filter: /.*/, namespace: "push-shim" }, () => ({
      contents: PUSH_SHIM,
      loader: "js",
    }));
  },
};

const rootDir = fileURLToPath(new URL("..", import.meta.url));
const bundled = await build({
  stdin: {
    contents: 'export { saveBinaryFile } from "./src/main/ipc/nativeUi.ts";',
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

const api = (await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`
)) as {
  saveBinaryFile: (
    data: Uint8Array,
    defaultName: string,
    filters: { name: string; extensions: string[] }[],
  ) => Promise<string | null>;
};

test("parseUsageExportInput 校验文件名与数据格式", () => {
  const data = new Uint8Array([1, 2, 3]);
  assert.deepEqual(
    parseUsageExportInput({ fileName: "  usage.xlsx  ", data }),
    { fileName: "usage.xlsx", data },
  );
  assert.throws(() => parseUsageExportInput({ fileName: "   ", data }), /文件名/);
  assert.throws(
    () => parseUsageExportInput({ fileName: "a.xlsx", data: "not-bytes" as never }),
    /数据/,
  );
});

test("saveBinaryFile：弹出保存框并写入字节，取消时返回 null", async () => {
  const dir = mkdtempSync(join(tmpdir(), "nova-usage-export-"));
  const filePath = join(dir, "usage.xlsx");
  try {
    const g = globalThis as Record<string, unknown>;
    g.__novaMainWindow = { isDestroyed: () => false };
    g.__novaDialogState = {
      calls: [] as unknown[],
      result: { canceled: false, filePath },
    };

    const bytes = new Uint8Array([80, 75, 3, 4, 9, 8, 7]);
    const saved = await api.saveBinaryFile(bytes, "nova-usage.xlsx", [
      { name: "Excel", extensions: ["xlsx"] },
    ]);
    assert.equal(saved, filePath);
    assert.deepEqual([...readFileSync(filePath)], [...bytes]);
    assert.equal(
      (g.__novaDialogState as { calls: unknown[] }).calls.length,
      1,
    );

    // 用户取消：返回 null，不写文件
    g.__novaDialogState = {
      calls: [] as unknown[],
      result: { canceled: true, filePath: "" },
    };
    const canceledPath = join(dir, "canceled.xlsx");
    const canceled = await api.saveBinaryFile(bytes, canceledPath, [
      { name: "Excel", extensions: ["xlsx"] },
    ]);
    assert.equal(canceled, null);
    assert.equal(existsSync(canceledPath), false);
  } finally {
    delete (globalThis as Record<string, unknown>).__novaMainWindow;
    delete (globalThis as Record<string, unknown>).__novaDialogState;
    rmSync(dir, { recursive: true, force: true });
  }
});
