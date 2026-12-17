import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

/**
 * watcher 依赖注入测试：
 * - knowledge watcher：注入协作者后的单飞 / 合并 / 启动停止；
 * - workspace watcher：注入项目目录与事件出口后的目录监听与防抖上报。
 */

const rootDir = fileURLToPath(new URL("..", import.meta.url));
const bundled = await build({
  stdin: {
    contents: [
      'export { createKnowledgeWatcher } from "./src/main/knowledge/watcher.ts";',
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

type KnowledgeWatcherApi = {
  createKnowledgeWatcher: typeof import("../src/main/knowledge/watcher.ts").createKnowledgeWatcher;
};
type WorkspaceWatcherApi = {
  createWorkspaceWatcher: typeof import("../src/main/files/watcher.ts").createWorkspaceWatcher;
};
const api = (await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`
)) as KnowledgeWatcherApi & WorkspaceWatcherApi;

test("knowledge watcher：重复同步请求共享同一 Promise，独立知识库请求分别合并", async () => {
  const calls: Array<string | undefined> = [];
  let releaseBlocker: (() => void) | null = null;
  let blocker: Promise<void> | null = null;

  const watcher = api.createKnowledgeWatcher({
    listKnowledgeBases: async () => [],
    onKnowledgeBasesChanged: () => () => {},
    syncKnowledgeIndex: async (kbId) => {
      calls.push(kbId);
      if (blocker) await blocker;
    },
  });

  const full1 = watcher.requestKnowledgeSync();
  const full2 = watcher.requestKnowledgeSync();
  assert.equal(full1, full2);
  await full1;
  assert.deepEqual(calls, [undefined]);

  blocker = new Promise<void>((resolve) => {
    releaseBlocker = resolve;
  });
  const kb1 = watcher.requestKnowledgeSync("knowledge:a");
  const kb2 = watcher.requestKnowledgeSync("knowledge:a");
  const other = watcher.requestKnowledgeSync("knowledge:b");
  assert.equal(kb1, kb2);
  assert.notEqual(kb1, other);
  releaseBlocker!();
  await Promise.all([kb1, other]);
  assert.deepEqual(calls, [undefined, "knowledge:a", "knowledge:b"]);
});

test("knowledge watcher：start 会拉取监听目标，stop 清理且可等待收尾", async () => {
  let listCalls = 0;
  const watcher = api.createKnowledgeWatcher({
    listKnowledgeBases: async () => {
      listCalls += 1;
      return [];
    },
    onKnowledgeBasesChanged: () => () => {},
    syncKnowledgeIndex: async () => {},
  });
  watcher.startKnowledgeWatcher();
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.ok(listCalls >= 1, "启动后应请求一次知识库列表以对齐监听目标");
  await watcher.stopKnowledgeWatcher();
});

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
