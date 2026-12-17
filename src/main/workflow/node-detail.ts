/**
 * 工作流节点详情装配
 *
 * 把 workflow:run:nodeDetail 的读取与拼装逻辑从 IPC 处理器中抽离：
 * attempts / 轮次消息切片 / 节点产物目录 / 实时对话快照 / 文本日志。
 */

import { readdir, stat } from "fs/promises";
import { join } from "path";
import type { Message, WorkflowArtifactFile } from "../../shared/types";
import type { DbContext } from "../db/context";
import {
  readSessionMessages,
} from "../db/repositories/sessions";
import {
  getWorkflowNodeRun,
  listWorkflowNodeAttempts,
  listWorkflowNodeNotices,
} from "../db/repositories/workflow-runs";
import { t } from "../i18n";
import { readTextFileLimited } from "../utils/fs";
import type { WorkflowRunner } from "./runner";

/** 单文件读取上限：防止把超大日志整段塞进渲染层 */
const TEXT_LIMIT = 200_000;

/** 读取节点文本产物；缺失 / 二进制返回空串，超长附加截断提示 */
export async function readTextFile(path: string | null): Promise<string> {
  if (!path) return "";
  const snapshot = await readTextFileLimited(path, TEXT_LIMIT);
  if (!snapshot || snapshot.binary) return "";
  return snapshot.truncated
    ? `${snapshot.content}\n\n…${t("workflows.ipc.fileTruncated")}`
    : snapshot.content;
}

/** 列出节点产物目录（一层子目录），跳过含环境变量的 mcp.json */
export async function listArtifactFiles(
  dir: string,
): Promise<WorkflowArtifactFile[]> {
  const files: WorkflowArtifactFile[] = [];
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === "mcp.json") continue;
      const full = join(dir, entry.name);

      if (entry.isFile()) {
        const info = await stat(full);
        files.push({ name: entry.name, relativePath: entry.name, size: info.size });
      } else if (entry.isDirectory()) {
        const children = await readdir(full, { withFileTypes: true });
        for (const child of children) {
          if (!child.isFile()) continue;
          const childPath = join(full, child.name);
          const info = await stat(childPath);
          files.push({
            name: child.name,
            relativePath: `${entry.name}/${child.name}`,
            size: info.size,
          });
        }
      }
    }
  } catch {
    // 目录不存在时返回空列表
  }
  return files.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}

export interface WorkflowNodeDetailInput {
  ctx: DbContext;
  runner: WorkflowRunner;
  runId: string;
  nodeRunId: string;
}

/** 读取节点详情：执行 / 结果文本、提示、产物文件、各轮消息与实时快照 */
export async function readWorkflowNodeDetail({
  ctx,
  runner,
  runId,
  nodeRunId,
}: WorkflowNodeDetailInput) {
  const nodeRun = getWorkflowNodeRun(ctx, nodeRunId);
  if (!nodeRun || nodeRun.runId !== runId) return null;

  const dir = nodeRun.artifactDir;

  // 每次调用（执行 / 重试 / 修改）一条记录；旧数据没有 attempt 行时回退到节点自身
  const attempts = listWorkflowNodeAttempts(ctx, nodeRun.id);
  const sources: Array<{
    attempt: number;
    round: number;
    kind: "initial" | "retry" | "revise";
    sessionId: string | null;
    userMessageId: string | null;
    assistantMessageId: string | null;
  }> =
    attempts.length > 0
      ? attempts
      : nodeRun.sessionId
        ? [
            {
              attempt: nodeRun.attempt,
              round: nodeRun.round,
              kind: nodeRun.attempt > 1 ? "retry" : "initial",
              sessionId: nodeRun.sessionId,
              userMessageId: null,
              assistantMessageId: null,
            },
          ]
        : [];

  // 人工要求修改复用同一个会话：整条消息只读一次，再按轮次的消息边界切分。
  const messageCache = new Map<string, Message[]>();
  const loadMessages = (sessionId: string): Message[] => {
    const cached = messageCache.get(sessionId);
    if (cached) return cached;
    const list = readSessionMessages(ctx, sessionId) ?? [];
    messageCache.set(sessionId, list);
    return list;
  };
  const roundMessages = (source: (typeof sources)[number]): Message[] => {
    if (!source.sessionId) return [];
    const all = loadMessages(source.sessionId);
    // 旧数据没有消息边界：只能回放整条会话
    if (!source.userMessageId) return all;
    const start = all.findIndex((item) => item.id === source.userMessageId);
    if (start < 0) return [];
    if (!source.assistantMessageId) return all.slice(start, start + 1);
    const end = all.findIndex(
      (item) => item.id === source.assistantMessageId,
    );
    return end >= start
      ? all.slice(start, end + 1)
      : all.slice(start, start + 1);
  };

  // 先取快照再做文件读取：读取期间事件还在追加，快照保持一致性
  const live = runner.liveTranscript(runId, nodeRun.id);

  return {
    execution: await readTextFile(nodeRun.inputPath),
    result: await readTextFile(nodeRun.outputPath),
    notices: listWorkflowNodeNotices(ctx, nodeRun.id),
    files: dir ? await listArtifactFiles(dir) : [],
    attempts: sources.map((source) => ({
      attempt: source.attempt,
      round: source.round,
      kind: source.kind,
      sessionId: source.sessionId,
      // 工作流会话的完整事件流在 messages 表里（含思考 / 工具调用 / 工具结果）
      messages: roundMessages(source),
    })),
    // 节点仍在执行时，数据库里只有用户消息；已产生的对话从运行器内存取
    live,
  };
}
