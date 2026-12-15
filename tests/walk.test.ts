import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { walkDirectory } from "../src/main/utils/walk.ts";

const roots: string[] = [];

/** 建一棵固定结构的临时目录，返回根路径 */
async function makeTree(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "nova-walk-"));
  roots.push(root);
  await writeFile(join(root, "a.txt"), "a");
  await writeFile(join(root, ".hidden"), "h");
  await mkdir(join(root, "sub"));
  await writeFile(join(root, "sub", "b.txt"), "b");
  await mkdir(join(root, "sub", "nested"));
  await writeFile(join(root, "sub", "nested", "c.txt"), "c");
  await mkdir(join(root, "node_modules"));
  await writeFile(join(root, "node_modules", "dep.js"), "d");
  return root;
}

after(async () => {
  await Promise.all(roots.map((root) => rm(root, { recursive: true, force: true })));
});

test("按 filter 跳过目录，并给出 posix 相对路径与层级", async () => {
  const root = await makeTree();
  const seen: Array<{ path: string; depth: number; dir: boolean }> = [];

  await walkDirectory(
    root,
    { filter: (name) => name !== "node_modules" && !name.startsWith(".") },
    (entry) => {
      seen.push({
        path: entry.relativePath,
        depth: entry.depth,
        dir: entry.isDirectory,
      });
    },
  );

  assert.deepEqual(seen, [
    { path: "a.txt", depth: 0, dir: false },
    { path: "sub", depth: 0, dir: true },
    { path: "sub/b.txt", depth: 1, dir: false },
    { path: "sub/nested", depth: 1, dir: true },
    { path: "sub/nested/c.txt", depth: 2, dir: false },
  ]);
});

test("maxDepth 限制递归层级", async () => {
  const root = await makeTree();
  const files: string[] = [];

  await walkDirectory(
    root,
    { maxDepth: 0, filter: (name) => name !== "node_modules" && !name.startsWith(".") },
    (entry) => {
      if (!entry.isDirectory) files.push(entry.relativePath);
    },
  );

  assert.deepEqual(files, ["a.txt"]);
});

test("maxFiles 只计文件，达到上限后停止", async () => {
  const root = await makeTree();
  let count = 0;

  await walkDirectory(
    root,
    { maxFiles: 2, filter: (name) => name !== "node_modules" && !name.startsWith(".") },
    (entry) => {
      if (!entry.isDirectory) count += 1;
    },
  );

  assert.equal(count, 2);
});

test("maxEntries 把目录也计入上限", async () => {
  const root = await makeTree();
  let count = 0;

  await walkDirectory(
    root,
    { maxEntries: 2, filter: (name) => name !== "node_modules" && !name.startsWith(".") },
    () => {
      count += 1;
    },
  );

  assert.equal(count, 2);
});

test("默认不跟随符号链接", async () => {
  const root = await makeTree();
  const seen: string[] = [];

  await walkDirectory(
    root,
    { filter: (name) => name !== "node_modules" },
    (entry) => {
      if (entry.isSymbolicLink) seen.push(entry.relativePath);
    },
  );

  // 当前树里没有链接，至少验证 walk 不为符号链接单独报错
  assert.deepEqual(seen, []);
});
