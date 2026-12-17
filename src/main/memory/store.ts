/**
 * 记忆物化文件（只读派生）
 *
 * 数据库是唯一事实来源；这里按作用域生成人类 / Agent 可读的 Markdown：
 *
 *   ~/.novastudio/memory/global.md
 *   ~/.novastudio/memory/employee/<id>.md   （后续扩展）
 *   ~/.novastudio/memory/project/<id>.md    （后续扩展）
 *
 * 只由主进程写入；Agent 不允许直接编辑。文件失败不影响数据库写入。
 */

import { existsSync } from "fs";
import { mkdir, rename, rm, writeFile } from "fs/promises";
import { dirname, join } from "path";
import { DATA_DIR } from "../utils/paths";
import type { DbContext } from "../db/context";
import { listActiveMemories } from "../db/repositories/memories";
import { GLOBAL_SCOPE, type MemoryScope } from "../../shared/memory";
import type { MemoryItem, MemoryKind } from "../../shared/types";

/** 文件里的分类标题（prompt 与 global.md 共用同一套中文标题） */
export const MEMORY_KIND_TITLES: Record<MemoryKind, string> = {
  identity: "身份与背景",
  communication: "沟通与表达",
  collaboration: "协作方式",
  feedback: "纠偏与红线",
  output: "产出与规范",
  environment: "环境与工具",
  other: "其他",
};

/** 提示词中的分类展示顺序：纠偏、协作优先 */
export const MEMORY_PROMPT_KIND_ORDER: readonly MemoryKind[] = [
  "feedback",
  "collaboration",
  "communication",
  "output",
  "environment",
  "identity",
  "other",
];

export function memoryRootDir(): string {
  return join(DATA_DIR, "memory");
}

/** 作用域 → 物化文件路径（预留员工 / 项目作用域） */
export function memoryFilePath(scope: MemoryScope): string {
  if (scope.kind === "employee") {
    return join(memoryRootDir(), "employee", `${scope.id}.md`);
  }
  if (scope.kind === "project") {
    return join(memoryRootDir(), "project", `${scope.id}.md`);
  }
  return join(memoryRootDir(), "global.md");
}

export function globalMemoryFilePath(): string {
  return memoryFilePath(GLOBAL_SCOPE);
}

/** 按分类分组渲染全量 active 记忆的 Markdown */
export function renderMemoryMarkdown(items: readonly MemoryItem[]): string {
  const lines: string[] = [
    "# 全局记忆",
    "",
    "> 由 Nova 从数据库生成，是只读派生视图；修改请通过应用内的「记忆管理」页面进行。",
    "",
  ];
  const groups = new Map<MemoryKind, MemoryItem[]>();
  for (const item of items) {
    const list = groups.get(item.kind) ?? [];
    list.push(item);
    groups.set(item.kind, list);
  }
  for (const kind of MEMORY_PROMPT_KIND_ORDER) {
    const list = groups.get(kind);
    if (!list || list.length === 0) continue;
    lines.push(`## ${MEMORY_KIND_TITLES[kind]}`);
    for (const item of list) {
      lines.push(`- ${item.pinned ? "📌 " : ""}${item.content}`);
    }
    lines.push("");
  }
  if (items.length === 0) {
    lines.push("_暂无全局记忆_", "");
  }
  return lines.join("\n");
}

async function writeFileAtomic(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.${Date.now()}.tmp`;
  try {
    await writeFile(temp, content, "utf8");
    await rename(temp, path);
  } catch (err) {
    await rm(temp, { force: true }).catch(() => {});
    throw err;
  }
}

/** 重建全局记忆物化文件；失败只记日志，不影响主流程 */
export async function materializeGlobalMemory(ctx: DbContext): Promise<void> {
  try {
    const items = listActiveMemories(ctx, GLOBAL_SCOPE);
    await writeFileAtomic(globalMemoryFilePath(), renderMemoryMarkdown(items));
  } catch (err) {
    console.warn("[memory] 重建 global.md 失败：", err);
  }
}

/** 写入任意作用域的物化文件（后续员工 / 项目启用时直接复用） */
export async function materializeScopeMemory(
  ctx: DbContext,
  scope: MemoryScope,
): Promise<void> {
  try {
    const items = listActiveMemories(ctx, scope);
    await writeFileAtomic(memoryFilePath(scope), renderMemoryMarkdown(items));
  } catch (err) {
    console.warn(`[memory] 重建 ${scope.kind} 记忆文件失败：`, err);
  }
}

export async function removeGlobalMemoryFile(): Promise<void> {
  await rm(globalMemoryFilePath(), { force: true }).catch(() => {});
}

export function globalMemoryFileExists(): boolean {
  return existsSync(globalMemoryFilePath());
}
