import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  relativeToWorkspace,
  resolveWorkspaceRoot,
} from "../src/main/git/exec.ts";

test("relativeToWorkspace：工作区就是仓库根时原样返回", () => {
  assert.equal(relativeToWorkspace("src/index.ts", ""), "src/index.ts");
  assert.equal(relativeToWorkspace("README.md", ""), "README.md");
  assert.equal(relativeToWorkspace("src/index.ts", "/"), "src/index.ts");
});

test("relativeToWorkspace：嵌套工作区去掉前缀", () => {
  assert.equal(
    relativeToWorkspace("packages/app/src/index.ts", "packages/app"),
    "src/index.ts",
  );
  assert.equal(
    relativeToWorkspace("packages/app/src/index.ts", "packages/app/"),
    "src/index.ts",
  );
  assert.equal(
    relativeToWorkspace("packages/app/src/index.ts", "packages/app///"),
    "src/index.ts",
  );
});

test("relativeToWorkspace：路径恰好等于前缀或不在工作区内时返回 null", () => {
  assert.equal(relativeToWorkspace("packages/app", "packages/app"), null);
  assert.equal(relativeToWorkspace("packages/other/a.ts", "packages/app"), null);
  // 同前缀的兄弟目录不能误判为工作区内
  assert.equal(relativeToWorkspace("packages/app2/a.ts", "packages/app"), null);
  assert.equal(relativeToWorkspace("README.md", "packages/app"), null);
  assert.equal(relativeToWorkspace("", "packages/app"), null);
});

test("resolveWorkspaceRoot：解析真实路径并计算 POSIX 前缀", async () => {
  const base = await realpath(mkdtempSync(join(tmpdir(), "nova-git-root-")));
  const nested = join(base, "packages", "app");
  mkdirSync(nested, { recursive: true });
  try {
    const root = await resolveWorkspaceRoot(base, base);
    assert.deepEqual(root, { realRoot: base, prefix: "" });

    const nestedRoot = await resolveWorkspaceRoot(nested, base);
    assert.deepEqual(nestedRoot, { realRoot: base, prefix: "packages/app" });
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("resolveWorkspaceRoot：工作区不在仓库内时返回 null", async () => {
  const repo = await realpath(mkdtempSync(join(tmpdir(), "nova-git-repo-")));
  const outside = await realpath(mkdtempSync(join(tmpdir(), "nova-git-out-")));
  try {
    assert.equal(await resolveWorkspaceRoot(outside, repo), null);
  } finally {
    rmSync(repo, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});
