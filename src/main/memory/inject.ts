/**
 * 记忆读取与注入（全局记忆 + 项目记忆 + 员工记忆）
 *
 * 规则：
 * - 置顶记忆必选；其余按重要度 / 更新时间取前 N 条；
 * - 整段字符预算硬上限（含标题与条目），超限截断可选条目；
 * - 全局记忆与项目记忆各有独立预算，互不挤占；
 * - 会话级冻结快照：同一次聊天会话首次运行时编译并写入
 *   ~/.novastudio/runtime/<sessionId>/memory/global.md（全局）
 *   ~/.novastudio/runtime/<sessionId>/memory/project/<projectId>.md（项目），
 *   之后始终复用，保证 --resume 的 prompt cache 稳定；
 * - 新会话 / 工作流节点 / 自动化任务启动时读取最新已提交记忆；
 * - 优先级：当前用户指令 > 代码/文档现状 > 项目记忆 > 员工记忆 > 全局记忆。
 */

import { existsSync } from "fs";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "fs/promises";
import { dirname, join } from "path";
import { RUNTIME_ROOT } from "../utils/runtime-paths";
import { getDbContext } from "../db/default-context";
import { getSession } from "../db/repositories/sessions";
import { getProject } from "../db/repositories/projects";
import { getDigitalEmployee } from "../db/repositories/employees";
import {
  listActiveMemories,
  touchMemoriesUsed,
} from "../db/repositories/memories";
import {
  GLOBAL_SCOPE,
  MEMORY_PROMPT_CHAR_BUDGET,
  MEMORY_PROMPT_CHAR_BUDGET_EMPLOYEE,
  MEMORY_PROMPT_CHAR_BUDGET_PROJECT,
  MEMORY_PROMPT_MAX_ITEMS,
  MEMORY_PROMPT_MAX_ITEMS_EMPLOYEE,
  MEMORY_PROMPT_MAX_ITEMS_PROJECT,
  type MemoryScope,
} from "../../shared/memory";
import type {
  DigitalEmployee,
  MemoryItem,
  MemoryKind,
  Project,
} from "../../shared/types";
import {
  globalMemoryFilePath,
  memoryFilePath,
  memoryKindOrderFor,
  memoryKindTitleFor,
} from "./store";

function snapshotPathFor(sessionId: string): string {
  return join(RUNTIME_ROOT, sessionId, "memory", "global.md");
}

function projectSnapshotPathFor(
  sessionId: string,
  projectId: string,
): string {
  return join(RUNTIME_ROOT, sessionId, "memory", "project", `${projectId}.md`);
}

function employeeSnapshotPathFor(
  sessionId: string,
  employeeId: string,
): string {
  return join(RUNTIME_ROOT, sessionId, "memory", "employee", `${employeeId}.md`);
}

interface SectionSpec {
  scope: MemoryScope;
  headerLines: string[];
  maxItems: number;
  charBudget: number;
  /** 完整记忆物化文件路径（存在时在段落末尾附路径提示） */
  materializedFilePath: string;
  fileHintLabel: string;
  snapshotPath: string;
}

function buildGlobalSpec(sessionId: string): SectionSpec {
  return {
    scope: GLOBAL_SCOPE,
    headerLines: [
      "## 长期记忆",
      "",
      "以下是过往会话沉淀的用户偏好，仅作参考；与当前用户指令或项目文件冲突时，以当前信息为准。",
    ],
    maxItems: MEMORY_PROMPT_MAX_ITEMS,
    charBudget: MEMORY_PROMPT_CHAR_BUDGET,
    materializedFilePath: globalMemoryFilePath(),
    fileHintLabel: "完整记忆文件（需要更多细节时读取）：",
    snapshotPath: snapshotPathFor(sessionId),
  };
}

function buildProjectSpec(
  sessionId: string,
  project: Project,
): SectionSpec {
  const scope: MemoryScope = { kind: "project", id: project.id };
  return {
    scope,
    headerLines: [
      `## 项目记忆（${project.name}）`,
      "",
      "以下是本项目过往会话沉淀的事实、约定与决策，仅作参考；与当前用户指令或代码/文档现状冲突时，以当前信息为准；如与下方全局偏好冲突，以项目记忆为准。",
    ],
    maxItems: MEMORY_PROMPT_MAX_ITEMS_PROJECT,
    charBudget: MEMORY_PROMPT_CHAR_BUDGET_PROJECT,
    materializedFilePath: memoryFilePath(scope),
    fileHintLabel: "完整项目记忆文件（需要更多细节时读取）：",
    snapshotPath: projectSnapshotPathFor(sessionId, project.id),
  };
}

function buildEmployeeSpec(
  sessionId: string,
  employee: DigitalEmployee,
): SectionSpec {
  const scope: MemoryScope = { kind: "employee", id: employee.id };
  return {
    scope,
    headerLines: [
      `## 员工记忆（${employee.name}）`,
      "",
      "以下是只对当前数字员工沉淀的工作约定与偏好，仅作参考；与当前用户指令或代码/文档现状冲突时，以当前信息为准；如与下方全局偏好冲突，以员工记忆为准。",
    ],
    maxItems: MEMORY_PROMPT_MAX_ITEMS_EMPLOYEE,
    charBudget: MEMORY_PROMPT_CHAR_BUDGET_EMPLOYEE,
    materializedFilePath: memoryFilePath(scope),
    fileHintLabel: "完整员工记忆文件（需要更多细节时读取）：",
    snapshotPath: employeeSnapshotPathFor(sessionId, employee.id),
  };
}

/** 选出进入提示词的条目：置顶必选，其余受条数与字符预算约束 */
function selectPromptItems(
  items: readonly MemoryItem[],
  spec: SectionSpec,
): { selected: MemoryItem[]; section: string } {
  const { headerLines } = spec;
  const hasFile = existsSync(spec.materializedFilePath);
  // 预留标题、空行与可能出现的文件路径行
  let used = headerLines.join("\n").length + 80 + (hasFile ? 120 : 0);

  const selected: MemoryItem[] = [];
  let optionalCount = 0;
  for (const item of items) {
    const lineCost = item.content.length + 2;
    if (item.pinned) {
      selected.push(item);
      used += lineCost;
      continue;
    }
    if (
      optionalCount >= spec.maxItems ||
      used + lineCost > spec.charBudget
    ) {
      continue;
    }
    selected.push(item);
    optionalCount += 1;
    used += lineCost;
  }

  if (selected.length === 0) return { selected: [], section: "" };

  const groups = new Map<MemoryKind, MemoryItem[]>();
  for (const item of selected) {
    const list = groups.get(item.kind) ?? [];
    list.push(item);
    groups.set(item.kind, list);
  }

  const lines: string[] = [...headerLines];
  for (const kind of memoryKindOrderFor(spec.scope.kind)) {
    const list = groups.get(kind);
    if (!list || list.length === 0) continue;
    lines.push("", `### ${memoryKindTitleFor(spec.scope.kind, kind)}`);
    for (const item of list) lines.push(`- ${item.content}`);
  }
  if (hasFile) {
    lines.push("", `${spec.fileHintLabel}${spec.materializedFilePath}`);
  }
  return { selected, section: lines.join("\n") };
}

async function writeSnapshot(path: string, content: string): Promise<void> {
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

/** 读取冻结快照，不存在则编译并写入；任何失败返回空串 */
async function ensureScopeSection(
  spec: SectionSpec,
): Promise<string> {
  const path = spec.snapshotPath;

  // 已有冻结快照：直接复用（保持 prompt cache 稳定）
  if (existsSync(path)) {
    try {
      return (await readFile(path, "utf8")).trim();
    } catch (err) {
      console.warn("[memory] 读取会话记忆快照失败，将重新编译：", err);
    }
  }

  try {
    const ctx = getDbContext();
    const items = listActiveMemories(ctx, spec.scope);
    const { selected, section } = selectPromptItems(items, spec);
    try {
      await writeSnapshot(path, section);
      touchMemoriesUsed(
        ctx,
        selected.map((item) => item.id),
      );
    } catch (err) {
      console.warn("[memory] 写入会话记忆快照失败：", err);
    }
    return section;
  } catch (err) {
    console.warn(`[memory] 编译 ${spec.scope.kind} 记忆失败：`, err);
    return "";
  }
}

/**
 * 为某个会话解析「全局记忆」注入段落。
 * 任何失败都返回空串，绝不阻断聊天 / 工作流运行。
 */
export async function resolveGlobalMemorySection(
  sessionId: string,
): Promise<string> {
  if (!sessionId) return "";
  return ensureScopeSection(buildGlobalSpec(sessionId));
}

/**
 * 为某个会话解析「项目记忆」注入段落。
 * 任何失败都返回空串，绝不阻断聊天 / 工作流运行。
 */
export async function resolveProjectMemorySection(
  sessionId: string,
  project: Project,
): Promise<string> {
  if (!sessionId || !project?.id) return "";
  if (!/^[A-Za-z0-9_-]+$/.test(project.id)) return "";
  return ensureScopeSection(buildProjectSpec(sessionId, project));
}

/**
 * 为某个会话解析「员工记忆」注入段落。
 * 任何失败都返回空串，绝不阻断聊天 / 工作流运行。
 */
export async function resolveEmployeeMemorySection(
  sessionId: string,
  employee: DigitalEmployee,
): Promise<string> {
  if (!sessionId || !employee?.id) return "";
  if (!/^[A-Za-z0-9_-]+$/.test(employee.id)) return "";
  return ensureScopeSection(buildEmployeeSpec(sessionId, employee));
}

/**
 * 为某个会话解析完整记忆注入段落：
 * 优先级为 项目记忆 > 员工记忆 > 全局记忆，各自有独立预算。
 * employeeId 缺省时回退到会话当前绑定的员工；显式传 null 表示本轮不使用员工记忆
 * （例如通用助手会话）。
 */
export async function resolveMemorySection(
  sessionId: string,
  employeeId?: string | null,
): Promise<string> {
  if (!sessionId) return "";
  let projectSection = "";
  let employeeSection = "";
  try {
    const ctx = getDbContext();
    const session = getSession(ctx, sessionId);
    if (session?.projectId) {
      const project = getProject(ctx, session.projectId);
      if (project) {
        projectSection = await resolveProjectMemorySection(sessionId, project);
      }
    }
    const effectiveEmployeeId =
      employeeId === undefined ? (session?.employeeId ?? null) : employeeId;
    if (effectiveEmployeeId) {
      const employee = getDigitalEmployee(ctx, effectiveEmployeeId);
      if (employee) {
        employeeSection = await resolveEmployeeMemorySection(
          sessionId,
          employee,
        );
      }
    }
  } catch (err) {
    console.warn("[memory] 解析项目 / 员工记忆失败：", err);
  }
  const globalSection = await resolveGlobalMemorySection(sessionId);
  return [projectSection, employeeSection, globalSection]
    .filter((part) => part && part.trim())
    .join("\n\n");
}

/** 删除某会话的记忆快照（运行目录随会话删除也会一并清理） */
export async function removeSessionMemorySnapshot(
  sessionId: string,
): Promise<void> {
  await rm(join(RUNTIME_ROOT, sessionId, "memory"), {
    recursive: true,
    force: true,
  }).catch(() => {});
}

/**
 * 清除全部会话的记忆快照（派生物，可安全重建）。
 * 返回被清理的会话数；这些会话下次运行时将按最新已提交记忆重新编译快照。
 */
export async function clearAllMemorySnapshots(): Promise<number> {
  let entries: Array<{ name: string; isDirectory(): boolean }>;
  try {
    entries = await readdir(RUNTIME_ROOT, { withFileTypes: true });
  } catch {
    return 0;
  }
  let cleared = 0;
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const memoryDir = join(RUNTIME_ROOT, entry.name, "memory");
    if (!existsSync(memoryDir)) continue;
    await removeSessionMemorySnapshot(entry.name);
    cleared += 1;
  }
  return cleared;
}
