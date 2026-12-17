/**
 * 记忆读取与注入（全局记忆 v1）
 *
 * 规则：
 * - 置顶记忆必选；其余按重要度 / 使用次数 / 更新时间取前 N 条；
 * - 整段字符预算硬上限（含标题与条目），超限截断可选条目；
 * - 会话级冻结快照：同一次聊天会话首次运行时编译并写入
 *   ~/.novastudio/runtime/<sessionId>/memory/global.md，之后始终复用，
 *   保证 --resume 的 prompt cache 稳定；
 * - 新会话 / 工作流节点 / 自动化任务启动时读取最新已提交记忆。
 */

import { existsSync } from "fs";
import { mkdir, readFile, rename, rm, writeFile } from "fs/promises";
import { dirname, join } from "path";
import { RUNTIME_ROOT } from "../utils/runtime-paths";
import { getDbContext } from "../db/default-context";
import {
  listActiveMemories,
  touchMemoriesUsed,
} from "../db/repositories/memories";
import {
  GLOBAL_SCOPE,
  MEMORY_PROMPT_CHAR_BUDGET,
  MEMORY_PROMPT_MAX_ITEMS,
} from "../../shared/memory";
import type { MemoryItem, MemoryKind } from "../../shared/types";
import {
  MEMORY_KIND_TITLES,
  MEMORY_PROMPT_KIND_ORDER,
  globalMemoryFileExists,
  globalMemoryFilePath,
} from "./store";

function snapshotPathFor(sessionId: string): string {
  return join(RUNTIME_ROOT, sessionId, "memory", "global.md");
}

/** 选出进入提示词的条目：置顶必选，其余受条数与字符预算约束 */
function selectPromptItems(
  items: readonly MemoryItem[],
): { selected: MemoryItem[]; section: string } {
  const headerLines = [
    "## 长期记忆",
    "",
    "以下是过往会话沉淀的用户偏好，仅作参考；与当前用户指令或项目文件冲突时，以当前信息为准。",
  ];
  // 预留标题、空行与可能出现的文件路径行
  let used =
    headerLines.join("\n").length + 80 + (globalMemoryFileExists() ? 120 : 0);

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
      optionalCount >= MEMORY_PROMPT_MAX_ITEMS ||
      used + lineCost > MEMORY_PROMPT_CHAR_BUDGET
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
  for (const kind of MEMORY_PROMPT_KIND_ORDER) {
    const list = groups.get(kind);
    if (!list || list.length === 0) continue;
    lines.push("", `### ${MEMORY_KIND_TITLES[kind]}`);
    for (const item of list) lines.push(`- ${item.content}`);
  }
  if (globalMemoryFileExists()) {
    lines.push(
      "",
      `完整记忆文件（需要更多细节时读取）：${globalMemoryFilePath()}`,
    );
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

/**
 * 为某个会话解析「全局记忆」注入段落。
 * 任何失败都返回空串，绝不阻断聊天 / 工作流运行。
 */
export async function resolveGlobalMemorySection(
  sessionId: string,
): Promise<string> {
  if (!sessionId) return "";
  const path = snapshotPathFor(sessionId);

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
    const items = listActiveMemories(ctx, GLOBAL_SCOPE);
    const { selected, section } = selectPromptItems(items);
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
    console.warn("[memory] 编译全局记忆失败：", err);
    return "";
  }
}

/** 清空全部记忆时删除某会话的记忆快照（运行目录随会话删除也会一并清理） */
export async function removeSessionMemorySnapshot(
  sessionId: string,
): Promise<void> {
  await rm(snapshotPathFor(sessionId), { force: true }).catch(() => {});
}
