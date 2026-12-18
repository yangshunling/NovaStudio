/**
 * 工作流 / 工作区的彻底删除
 *
 * 「删除」必须成套完成，不能只删主表留下孤儿：
 * 1. 运行事件、节点运行、运行主记录
 * 2. 节点运行对应的会话（含 CLI 侧数据与消息）
 * 3. 工作区里的 .novastudio 产物
 *
 * 节点会话的 CLI 文件（JSONL）已由 runner 在每次 attempt 结束时删除，
 * 这里的 releaseSession 只作为兜底，幂等且找不到文件时静默返回。
 * 员工资产（~/.novastudio/employee/<id>）与运行时（~/.novastudio/runtime/<id>）
 * 不随运行 / 工作流删除，只在删除员工时清理。
 *
 * 工作区本身（用户的项目文件夹）永远不删，只清理 Nova 生成的内容。
 */

import { existsSync } from "fs";
import { readdir, rm } from "fs/promises";
import { join } from "path";
import type { AgentService } from "../agents/agent-service";
import type { DbContext } from "../db/context";
import { deleteProject, getProject } from "../db/repositories/projects";
import { deleteGroupsByProject } from "../db/repositories/groups";
import { clearSessionCliRef, deleteSession, listSessionIdsByProject, listWorkflowSessionIdsWithCliRef } from "../db/repositories/sessions";
import { deleteWorkflowRun, deleteWorkflowRuns } from "../db/repositories/workflow-runs";
import { deleteWorkflow, listWorkflowsByWorkspace } from "../db/repositories/workflows";
import {
  clearIngestionsForSession,
  deleteMemoryScopeData,
  detachSessionSource,
} from "../db/repositories/memories";
import { removeScopeMemoryFile } from "../memory/store";
import { removeSessionRuntime } from "../sessions/runtime";
import type { Workflow } from "../../shared/types";

interface CleanupDeps {
  service: AgentService;
  /** 数据库上下文（由调用方注入，便于脱离主进程单测） */
  ctx: DbContext;
}

/** 删除单个工作流的全部数据；返回是否需要继续清理工作区根目录 */
export async function deleteWorkflowData(
  workflow: Workflow,
  deps: CleanupDeps,
): Promise<void> {
  const { ctx } = deps;
  const { sessionIds } = deleteWorkflowRuns(ctx, workflow.id);

  // 先释放 CLI 侧会话数据（需要 session.configDir），再删索引行
  for (const sessionId of sessionIds) {
    await deps.service.releaseSession(sessionId);
    deleteSession(ctx, sessionId);
    // 运行时目录里可能带图片附件，随会话一起清理
    await removeSessionRuntime(sessionId);
  }

  deleteWorkflow(ctx, workflow.id);

  const project = getProject(ctx, workflow.workspaceId);
  if (project?.cwd) {
    await rm(
      join(project.cwd, ".novastudio", "workflows", workflow.id),
      { recursive: true, force: true },
    );
  }
}

/** 删除单次运行：数据库记录、节点会话、产物目录与运行时配置副本 */
export async function deleteRunData(
  runId: string,
  deps: CleanupDeps,
): Promise<boolean> {
  const { ctx } = deps;
  const { run, sessionIds } = deleteWorkflowRun(ctx, runId);
  if (!run) return false;

  for (const sessionId of sessionIds) {
    await deps.service.releaseSession(sessionId);
    deleteSession(ctx, sessionId);
    await removeSessionRuntime(sessionId);
  }

  await rm(run.artifactDir, { recursive: true, force: true }).catch(() => {});
  return true;
}

/**
 * 启动时清理异常退出遗留的工作流会话 JSONL。
 *
 * 正常路径下 attempt 结束就会删除；这里兜底崩溃 / 强制结束留下的文件。
 * 工作流会话不需要 CLI 文件，运行详情统一从 messages 表回放。
 */
export async function purgeStaleWorkflowSessionFiles(
  service: AgentService,
  ctx: DbContext,
): Promise<void> {
  for (const sessionId of listWorkflowSessionIdsWithCliRef(ctx)) {
    await service.releaseSession(sessionId);
    clearSessionCliRef(ctx, sessionId);
  }
}

/** 删除工作区（复用项目实体）及其下所有工作流；返回被删工作流数量 */
export async function deleteWorkspaceData(
  projectId: string,
  deps: CleanupDeps,
): Promise<number> {
  const { ctx } = deps;
  const project = getProject(ctx, projectId);
  const workflows = listWorkflowsByWorkspace(ctx, projectId);

  for (const workflow of workflows) {
    await deleteWorkflowData(workflow, deps);
  }

  // 剩余的是普通聊天会话：先中断并等待运行收尾，再删项目（会话行级联删除）
  const projectSessionIds = listSessionIdsByProject(ctx, projectId);
  await deps.service.releaseProject(projectId);
  // 绑定到该工作区的团队群随工作区一并清理，避免留下孤儿群
  deleteGroupsByProject(ctx, projectId);
  deleteProject(ctx, projectId);

  // 被级联删除的会话：记忆保留，但断开来源会话引用并清掉抽取水位线
  detachSessionSource(ctx, projectSessionIds);
  for (const sessionId of projectSessionIds) {
    clearIngestionsForSession(ctx, sessionId);
  }

  // 工作区的项目记忆随工作区一起清理（全局记忆不受影响）
  const projectScope = { kind: "project" as const, id: projectId };
  deleteMemoryScopeData(ctx, projectScope);
  await removeScopeMemoryFile(projectScope);

  // 会话级运行时目录随会话一起清理；工作流会话没有这类目录，幂等
  await Promise.all(
    projectSessionIds.map((sessionId) => removeSessionRuntime(sessionId)),
  );

  if (project?.cwd) {
    await removeWorkspaceArtifacts(project.cwd);
  }

  return workflows.length;
}

/**
 * 清理工作区内的 Nova 产物。
 * 只删 .novastudio/workflows；根目录里若只剩我们的 .gitignore，则一并移除。
 * 用户自己的文件与工作区目录本身保持不动。
 */
async function removeWorkspaceArtifacts(workspacePath: string): Promise<void> {
  const root = join(workspacePath, ".novastudio");
  await rm(join(root, "workflows"), { recursive: true, force: true });

  if (!existsSync(root)) return;
  try {
    const entries = await readdir(root);
    if (entries.every((name) => name === ".gitignore")) {
      await rm(root, { recursive: true, force: true });
    }
  } catch {
    // 目录不可读时保留，交给用户手动处理
  }
}
