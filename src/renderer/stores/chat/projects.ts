import type { Project } from "@shared/types";
import { t } from "../../i18n";
import { ipc } from "../../lib/ipc";
import { toast } from "../toast";
import type { ChatActions, ChatState, ChatStoreDeps } from "./types";
import {
  purgeSessionSideEffects,
  purgeSessionsFromState,
} from "./purgeSessions";

/**
 * 本次进程内「上一次选择的工作区」。
 *
 * 只放内存、不落库：
 * - 新建会话时默认带回上次选中的工作区，省去每次手动再选一遍；
 * - 重启程序后内存清空，新会话回到「不绑定工作区」；
 * - 只在用户显式选择工作区（bindProject）时更新，浏览历史会话不改写它。
 */
let lastUsedProjectId: string | null = null;

/**
 * 取回可默认选中的工作区。
 * 工作区可能已在别处被删除（或项目列表尚未就绪），此时不能默认选中，
 * 否则输入框会显示一个绑定了不存在目录的标签。
 */
export function rememberedProjectId(projects: Project[]): string | null {
  if (!lastUsedProjectId) return null;
  return projects.some((project) => project.id === lastUsedProjectId)
    ? lastUsedProjectId
    : null;
}

export function createProjectActions(
  deps: ChatStoreDeps,
): Pick<
  ChatActions,
  | "loadProjects"
  | "createProject"
  | "reorderProjects"
  | "deleteProject"
  | "bindProject"
  | "pickDirectory"
> {
  const { get, set, getCoordinator, getEventBatcher } = deps;

  return {
    loadProjects: async () => {
      // 项目只作为「可绑定的工作目录」存在，不再自动选中第一个：
      // 新会话默认不绑定项目，用户需要时在输入框处选择。
      try {
        const projects = await ipc.listProjects();
        set({ projects, projectsLoaded: true });
      } catch (err) {
        // 失败也要结束加载态，否则页面会永远停在骨架屏
        set({ projectsLoaded: true });
        throw err;
      }
    },

    createProject: async (name, cwd) => {
      const project = await ipc.createProject(name, cwd);
      set((s) => ({ projects: [project, ...s.projects] }));
      return project;
    },

    reorderProjects: async (ids) => {
      const prev = get().projects;
      const byId = new Map(prev.map((project) => [project.id, project]));
      const next = ids
        .map((id) => byId.get(id))
        .filter((project): project is Project => Boolean(project));
      // 参数缺项时不做乐观更新，避免列表被重排成残缺集合
      if (next.length !== prev.length) return;

      set({ projects: next });
      try {
        await ipc.reorderProjects(ids);
      } catch (err) {
        // 持久化失败就回到拖动前的顺序，避免界面与服务端状态不一致
        set({ projects: prev });
        throw err;
      }
    },

    deleteProject: async (id) => {
      await ipc.deleteProject(id);
      // 记住的工作区已被删除：新会话不能默认再选中它
      if (lastUsedProjectId === id) lastUsedProjectId = null;
      const removed = new Set(
        get()
          .sessions.filter((s) => s.projectId === id)
          .map((s) => s.id),
      );
      purgeSessionSideEffects(removed, {
        clearActiveEmployee: (sessionId) =>
          getCoordinator().clearActiveEmployee(sessionId),
        dropBatchedEvents: (set) => getEventBatcher().dropSessions(set),
        cancelReplay: (sessionId) =>
          getCoordinator().cancelReplayRequest(sessionId),
      });
      set((state) => ({
        ...purgeSessionsFromState(state, removed),
        projects: state.projects.filter((p) => p.id !== id),
        currentProjectId:
          state.currentProjectId === id ? null : state.currentProjectId,
      }));
    },

    bindProject: async (projectId) => {
      const state = get();
      const sessionId = state.currentSessionId;

      // 新会话草稿：只记下选择，首条消息创建会话时一并写入
      if (!sessionId) {
        // 记住本次选择，下个新会话默认沿用（含「不使用工作区」= null）
        lastUsedProjectId = projectId;
        set({ currentProjectId: projectId });
        return;
      }

      if (state.streamingBySession[sessionId]) {
        throw new Error(t("chat.store.error.runningSwitchProject"));
      }

      const result = await ipc.setSessionProject(sessionId, projectId);
      if (!result) throw new Error(t("chat.session.error.sessionNotFound"));
      const { session, marker } = result;
      // 切换成功才写入内存：失败的选择不应影响下一个新会话的默认值
      lastUsedProjectId = session.projectId;

      /*
       * 暂存队列绑定的是「旧工作区」里的任务。
       *
       * 主进程只在会话已有上下文时写分隔提示（marker），但队列与上下文无关：
       * 中断后暂停的队列 + 换到一个没有上下文的新工作区时 marker 为空，
       * 旧队列会留着，恢复发送就在新 cwd 下跑旧任务，可能写错文件。
       * 所以只要 projectId 真的变了，队列一律作废。
       */
      const current = get();
      // 与发起时的会话项目比较；等待期间用户可能已切到别的会话，
      // 不能拿别的会话的 currentProjectId 来判断本会话是否换了工作区。
      const projectChanged = state.currentProjectId !== session.projectId;
      const clearedQueueCount = projectChanged
        ? (current.queuedBySession[sessionId] ?? []).length
        : 0;

      set((s) => {
        const next: Partial<ChatState> = {
          // 只有用户还停在这个会话时才更新「当前」工作区；
          // 若等待期间已切到别的会话，只更新该会话自身的记录
          ...(s.currentSessionId === sessionId
            ? { currentProjectId: session.projectId }
            : {}),
          sessions: s.sessions.map((se) =>
            se.id === session.id
              ? {
                  ...se,
                  projectId: session.projectId,
                  cwd: session.cwd,
                  agentSessionId: session.agentSessionId,
                  updatedAt: session.updatedAt,
                }
              : se,
          ),
        };

        if (marker) {
          /*
           * 主进程已经落库分隔提示；历史已完整回放过（或正在回放）时
           * 补进当前会话的消息桶。若上次回放失败过，桶里只有本地拼出来的
           * 片段，不能只把 marker 塞进空桶——否则重试回放会被「已有桶」短路，
           * 旧历史永久不可见；此时交给重新回放从数据库取回完整历史。
           */
          if (!s.historyErrorBySession[sessionId]) {
            next.messagesBySession = {
              ...s.messagesBySession,
              [sessionId]: [...(s.messagesBySession[sessionId] ?? []), marker],
            };
          }
          const usage = { ...s.usageBySession };
          delete usage[sessionId];
          next.usageBySession = usage;
        }

        // 队列在「有分隔提示」或「工作区真的换了」时都要清（见上）
        if ((marker || projectChanged) && s.queuedBySession[sessionId]) {
          const queued = { ...s.queuedBySession };
          delete queued[sessionId];
          next.queuedBySession = queued;
        }

        return next;
      });

      if (clearedQueueCount > 0) {
        toast.info(t("chat.store.toast.workspaceSwitchedQueueCleared"), 4000);
      }
    },

    pickDirectory: () => ipc.pickDirectory(),
  };
}
