/**
 * 会话工作区（项目）切换编排
 *
 * 把 session:setProject 的业务流程从 IPC 处理器中抽离：
 * 校验会话 / 运行状态 → 必要时导入旧 CLI 历史 → 落库新目录并重置引用 →
 * 在有旧对话时插入 system 分隔提示。
 */

import { randomUUID } from "node:crypto";
import { homedir } from "os";
import type { Message, Session } from "../../shared/types";
import type { AgentService } from "../agents/agent-service";
import { externalizeImageEvents } from "../attachments/store";
import type { DbContext } from "../db/context";
import { getProject } from "../db/repositories/projects";
import {
  getSession,
  hasSessionMessages,
  importSessionMessages,
  saveSessionMessage,
  setSessionProject as persistSessionProject,
} from "../db/repositories/sessions";
import { getSetting } from "../db/repositories/settings";
import { t } from "../i18n";
import { errorMessage } from "../../shared/error";
import { isSessionPreparing } from "./active-sends";

interface SetSessionProjectInput {
  ctx: DbContext;
  service: AgentService;
  sessionId: string;
  projectId?: string | null;
}

/**
 * 绑定 / 切换 / 解绑会话的项目（工作目录）。
 *
 * 目录变化后旧的 CLI 会话引用不可靠，清空引用开启新上下文；
 * 本地消息记录仍然保留，并在消息流里插入一条 system 分隔提示，
 * 告诉用户「以上为旧对话，不参与当前上下文」。
 */
export async function setSessionProject({
  ctx,
  service,
  sessionId,
  projectId,
}: SetSessionProjectInput): Promise<{ session: Session; marker: Message | null } | null> {
  const session = getSession(ctx, sessionId);
  if (!session) return null;
  if (session.source !== "chat" && session.source !== "group") {
    throw new Error(t("chat.session.error.cannotSwitchWorkspace"));
  }
  // 数字团队必须绑定工作区：群会话可以切换工作区，但不能解绑
  if (session.source === "group" && !projectId) {
    throw new Error(t("groups.error.projectRequired"));
  }

  /*
   * 渲染层的 streaming 状态不是权威来源（刷新 / DevTools reload 后会丢）。
   * 运行中切换目录会改写 cwd 与 agentSessionId，而运行收尾又会把旧引用
   * 写回，导致「提示已重置上下文，实际没有」——必须在主进程拦住。
   */
  if (service.isRunning(sessionId) || isSessionPreparing(sessionId)) {
    throw new Error(t("chat.session.error.runningCannotSwitchWorkspace"));
  }

  const project = projectId ? getProject(ctx, projectId) : null;
  if (projectId && !project) throw new Error(t("chat.session.error.projectNotFound"));

  const nextProjectId = project?.id ?? null;
  const changed = (session.projectId ?? null) !== nextProjectId;
  const cwd = service.resolveCwd(
    project?.cwd,
    getSetting(ctx, "defaultCwd"),
    homedir(),
  );
  const hadContext =
    Boolean(session.agentSessionId) || hasSessionMessages(ctx, sessionId);

  /*
   * 旧会话的历史可能只存在于 CLI 侧。清空引用后就无法再回放，
   * 因此在改动 cwd 之前先把 CLI 历史导入本地，保证切换后旧对话仍可查看。
   */
  if (changed && session.agentSessionId && !hasSessionMessages(ctx, sessionId)) {
    try {
      const withHistory = await service.getSessionWithHistory(sessionId);
      if (withHistory?.messages?.length) {
        // 导入前把 CLI 历史里的 base64 图片转成附件 ref
        const persisted = await Promise.all(
          withHistory.messages.map(async (message) => ({
            ...message,
            content: await externalizeImageEvents(sessionId, message.content),
          })),
        );
        importSessionMessages(ctx, sessionId, persisted);
      }
    } catch (err) {
      // 导入失败时不能重置 agentSessionId，否则仅存于 CLI 侧的旧历史会永久丢失
      console.warn("[session] 切换工作区前导入 CLI 历史失败：", err);
      throw new Error(
        t("chat.session.error.importHistoryFailed", {
          error: errorMessage(err),
        }),
      );
    }
  }

  // 只在确实换了目录、且会话已有上下文时才重置引用
  const resetAgentSession = changed && Boolean(session.agentSessionId);

  /*
   * 重置引用前先清理旧的 CLI 会话文件与历史缓存：引用清空后再也找不到
   * 这些文件，不清理会随每次切换工作区持续累积。
   * 清理失败不阻断切换（本地消息已保留，最坏只留下无主文件）。
   */
  if (resetAgentSession) {
    try {
      await service.releaseSession(sessionId);
    } catch (err) {
      console.warn("[session] 切换工作区前清理旧 CLI 会话失败：", err);
    }
  }

  persistSessionProject(ctx, sessionId, nextProjectId, cwd, resetAgentSession);

  // 有旧对话才插入分隔提示；空会话直接换目录，不需要提醒
  let marker: Message | null = null;
  if (changed && hadContext) {
    marker = {
      id: randomUUID(),
      role: "system",
      content: [
        {
          type: "text",
          content: project
            ? t("chat.session.marker.switchedWorkspace", { name: project.name })
            : t("chat.session.marker.unboundWorkspace"),
        },
      ],
      timestamp: Date.now(),
    };
    saveSessionMessage(ctx, sessionId, marker);
  }

  const updated = getSession(ctx, sessionId);
  return updated ? { session: updated, marker } : null;
}
