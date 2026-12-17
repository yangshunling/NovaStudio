import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

/**
 * watcher 依赖注入测试：
 * - workspace watcher：注入项目目录与事件出口后的目录监听与防抖上报。
 */

const rootDir = fileURLToPath(new URL("..", import.meta.url));
const bundled = await build({
  stdin: {
    contents: [
      'export { createWorkspaceWatcher } from "./src/main/files/watcher.ts";',
    ].join("\n"),
    resolveDir: rootDir,
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  logLevel: "silent",
});

type WorkspaceWatcherApi = {
  createWorkspaceWatcher: typeof import("../src/main/files/watcher.ts").createWorkspaceWatcher;
};
const api = (await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`
)) as WorkspaceWatcherApi;


test("workspace watcher：注入依赖后目录变化经防抖上报", async () => {
  const dir = mkdtempSync(join(tmpdir(), "nova-ws-watch-"));
  const events: Array<{ projectId: string; dirs: string[] }> = [];
  const watcher = api.createWorkspaceWatcher({
    getProjectCwd: (projectId) => (projectId === "p1" ? dir : null),
    emit: (event) => events.push(event),
  });
  try {
    await watcher.setWatchDirs("p1", [""]);
    await new Promise((resolve) => setTimeout(resolve, 50));

    writeFileSync(join(dir, "a.txt"), "hello");
    const deadline = Date.now() + 4000;
    while (events.length === 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    assert.ok(events.length > 0, "目录变化应在超时前上报");
    assert.equal(events[0].projectId, "p1");
    assert.deepEqual(events[0].dirs, [""]);
  } finally {
    watcher.closeAllWorkspaceWatchers();
    rmSync(dir, { recursive: true, force: true });
  }
});
