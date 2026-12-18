/**
 * 记忆物化文件（只读派生）
 *
 * 数据库是唯一事实来源；这里按作用域生成人类 / Agent 可读的 Markdown：
 *
 *   ~/.novastudio/memory/global.md
 *   ~/.novastudio/memory/employee/<id>.md   （员工记忆）
 *   ~/.novastudio/memory/project/<id>.md    （项目记忆）
 *
 * 只由主进程写入；Agent 不允许直接编辑。文件失败不影响数据库写入。
 */

import { existsSync } from "fs";
import { mkdir, rename, rm, writeFile } from "fs/promises";
import { dirname, join } from "path";
import { DATA_DIR } from "../utils/paths";
import { createSerialQueue } from "../utils/serial-queue";
import type { DbContext } from "../db/context";
import { listActiveMemories } from "../db/repositories/memories";
import { getProject } from "../db/repositories/projects";
import { GLOBAL_SCOPE, type MemoryScope } from "../../shared/memory";
import type {
  MemoryItem,
  MemoryKind,
  MemoryScopeKind,
} from "../../shared/types";

/** 文件里的分类标题（prompt 与物化文件共用同一套中文标题） */
export const MEMORY_KIND_TITLES: Record<MemoryKind, string> = {
  identity: "身份与背景",
  communication: "沟通与表达",
  collaboration: "协作方式",
  feedback: "纠偏与红线",
  output: "产出与规范",
  environment: "环境与工具",
  convention: "约定",
  decision: "技术决策",
  pitfall: "踩坑",
  fact: "事实",
  term: "术语",
  preference: "偏好",
  other: "其他",
};

/** 项目记忆分类标题 */
export const PROJECT_MEMORY_KIND_TITLES: Partial<
  Record<MemoryKind, string>
> = {
  convention: "项目约定",
  decision: "技术决策",
  pitfall: "踩坑与注意",
  fact: "项目事实",
  term: "领域术语",
  other: "其他",
};

/** 提示词中的分类展示顺序：纠偏、协作优先（全局记忆） */
export const MEMORY_PROMPT_KIND_ORDER: readonly MemoryKind[] = [
  "feedback",
  "collaboration",
  "communication",
  "output",
  "environment",
  "identity",
  "other",
];

/** 项目记忆分类展示顺序：约定与决策优先 */
export const PROJECT_MEMORY_PROMPT_KIND_ORDER: readonly MemoryKind[] = [
  "convention",
  "decision",
  "pitfall",
  "fact",
  "term",
  "other",
];

export function memoryKindOrderFor(
  scopeKind: MemoryScopeKind,
): readonly MemoryKind[] {
  if (scopeKind === "project") return PROJECT_MEMORY_PROMPT_KIND_ORDER;
  if (scopeKind === "employee") {
    return ["preference", "convention", "pitfall", "fact", "other"];
  }
  return MEMORY_PROMPT_KIND_ORDER;
}

export function memoryKindTitleFor(
  scopeKind: MemoryScopeKind,
  kind: MemoryKind,
): string {
  if (scopeKind === "project") {
    return PROJECT_MEMORY_KIND_TITLES[kind] ?? MEMORY_KIND_TITLES[kind];
  }
  return MEMORY_KIND_TITLES[kind];
}

export function memoryRootDir(): string {
  return join(DATA_DIR, "memory");
}

/** 作用域 → 物化文件路径 */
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
export function renderMemoryMarkdown(
  items: readonly MemoryItem[],
  scope: MemoryScope = GLOBAL_SCOPE,
  projectName?: string,
): string {
  const isProject = scope.kind === "project";
  const isEmployee = scope.kind === "employee";
  const title = isProject
    ? projectName
      ? `# 项目记忆：${projectName}`
      : "# 项目记忆"
    : isEmployee
      ? "# 员工记忆"
      : "# 全局记忆";
  const emptyText = isProject
    ? "_暂无项目记忆_"
    : isEmployee
      ? "_暂无员工记忆_"
      : "_暂无全局记忆_";
  const lines: string[] = [
    title,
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
  const order = memoryKindOrderFor(scope.kind);
  const renderedKinds = new Set<MemoryKind>();
  for (const kind of order) {
    const list = groups.get(kind);
    if (!list || list.length === 0) continue;
    renderedKinds.add(kind);
    lines.push(`## ${memoryKindTitleFor(scope.kind, kind)}`);
    for (const item of list) {
      lines.push(`- ${item.pinned ? "📌 " : ""}${item.content}`);
    }
    lines.push("");
  }
  // 顺序表之外的历史分类兜底渲染，避免数据丢失
  for (const [kind, list] of groups) {
    if (renderedKinds.has(kind) || list.length === 0) continue;
    lines.push(`## ${memoryKindTitleFor(scope.kind, kind)}`);
    for (const item of list) {
      lines.push(`- ${item.pinned ? "📌 " : ""}${item.content}`);
    }
    lines.push("");
  }
  if (items.length === 0) {
    lines.push(emptyText, "");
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

/**
 * 物化写入队列：按文件路径串行。
 *
 * 物化是「读 DB → 写文件」的派生流程，并发调用（多会话同时归档 / 归档与
 * 手动编辑撞车）时若不串行，先读后写的任务可能后落盘，把已提交的新记忆
 * 覆盖成旧快照。
 */
const enqueueMaterialize = createSerialQueue<string>();

/** 重建全局记忆物化文件；失败只记日志，不影响主流程 */
export async function materializeGlobalMemory(ctx: DbContext): Promise<void> {
  await materializeScopeMemory(ctx, GLOBAL_SCOPE);
}

/** 写入任意作用域的物化文件（全局 / 项目 / 员工） */
export async function materializeScopeMemory(
  ctx: DbContext,
  scope: MemoryScope,
): Promise<void> {
  await enqueueMaterialize(memoryFilePath(scope), async () => {
    try {
      let projectName: string | undefined;
      if (scope.kind === "project") {
        const project = getProject(ctx, scope.id);
        if (!project) return;
        projectName = project.name;
      }
      const items = listActiveMemories(ctx, scope);
      const content = renderMemoryMarkdown(items, scope, projectName);
      await writeFileAtomic(memoryFilePath(scope), content);
    } catch (err) {
      console.warn(`[memory] 重建 ${scope.kind} 记忆文件失败：`, err);
    }
  });
}

export async function removeGlobalMemoryFile(): Promise<void> {
  await rm(globalMemoryFilePath(), { force: true }).catch(() => {});
}

export function globalMemoryFileExists(): boolean {
  return existsSync(globalMemoryFilePath());
}

/** 判断任意作用域的物化文件是否存在 */
export function scopeMemoryFileExists(scope: MemoryScope): boolean {
  return existsSync(memoryFilePath(scope));
}

/** 删除某作用域的物化文件（如工作区删除时） */
export async function removeScopeMemoryFile(scope: MemoryScope): Promise<void> {
  await rm(memoryFilePath(scope), { force: true }).catch(() => {});
}
