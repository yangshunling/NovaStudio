import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const rootDir = fileURLToPath(new URL("..", import.meta.url));
const bundled = await build({
  stdin: {
    contents:
      'export { classifyDetailStatus } from "./src/main/git/status.ts";',
    resolveDir: rootDir,
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  logLevel: "silent",
});

const api = (await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`
)) as {
  classifyDetailStatus: (
    file: import("../src/main/git/detail.ts").GitStatusDetail["files"][number],
  ) => string;
};

function file(
  patch: Partial<import("../src/main/git/detail.ts").GitStatusDetail["files"][number]>,
) {
  return {
    relativePath: "a.txt",
    indexStatus: null,
    worktreeStatus: null,
    untracked: false,
    conflicted: false,
    ...patch,
  };
}

test("classifyDetailStatus 与文件树状态优先级一致", () => {
  assert.equal(api.classifyDetailStatus(file({ untracked: true })), "untracked");
  assert.equal(api.classifyDetailStatus(file({ conflicted: true })), "conflicted");
  assert.equal(
    api.classifyDetailStatus(file({ indexStatus: "deleted" })),
    "deleted",
  );
  assert.equal(
    api.classifyDetailStatus(file({ indexStatus: "added", worktreeStatus: "deleted" })),
    "deleted",
  );
  assert.equal(
    api.classifyDetailStatus(file({ indexStatus: "renamed" })),
    "renamed",
  );
  assert.equal(
    api.classifyDetailStatus(file({ indexStatus: "copied" })),
    "copied",
  );
  assert.equal(
    api.classifyDetailStatus(file({ indexStatus: "added" })),
    "added",
  );
  assert.equal(
    api.classifyDetailStatus(file({ indexStatus: "added", worktreeStatus: "modified" })),
    "added",
  );
  assert.equal(
    api.classifyDetailStatus(file({ worktreeStatus: "modified" })),
    "modified",
  );
  assert.equal(
    api.classifyDetailStatus(file({ indexStatus: "changed" })),
    "modified",
  );
  assert.equal(api.classifyDetailStatus(file({})), "changed");
});
