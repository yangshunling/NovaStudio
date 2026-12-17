import { t } from "../../i18n";
import { ipc } from "../../lib/ipc";
import type { ChatActions, ChatStoreDeps } from "./types";

export function createAgentActions(
  deps: ChatStoreDeps,
): Pick<
  ChatActions,
  | "detectAgents"
  | "selectAgent"
  | "selectEmployee"
  | "setPermissionMode"
  | "setModel"
> {
  const { get, set } = deps;

  return {
    detectAgents: async () => {
      const agents = await ipc.detectAgents();
      set({ agents });

      const installed = agents.filter((a) => a.status.installed);
      if (installed.length === 0) return;

      // 从设置恢复上次选择的 Agent；未指定或已卸载则回退到第一个已安装的
      const settings = await ipc.getSettings();
      const saved = settings.defaultAgent;
      if (saved && installed.some((a) => a.id === saved)) {
        set({ selectedAgentId: saved });
      } else if (!installed.some((a) => a.id === get().selectedAgentId)) {
        set({ selectedAgentId: installed[0].id });
      }
    },

    selectAgent: (id) => {
      set({ selectedAgentId: id });
      void ipc.setSettings({ defaultAgent: id });
    },

    selectEmployee: async (id) => {
      const { currentSessionId, employeeIdBySession } = get();

      // 新会话：只更新默认选择，首条消息创建会话时再落库
      if (!currentSessionId) {
        set({ selectedEmployeeId: id });
        return;
      }

      // 记录乐观更新前的快照状态，失败时精确回滚
      const hadSnapshot = currentSessionId in employeeIdBySession;
      const previousSnapshot = employeeIdBySession[currentSessionId] ?? null;

      /*
       * 乐观更新：选择器和下一条消息立即使用新员工（null 也要写入，
       * 表示明确选择默认回答者，而不是回退到会话列表里的旧值）。
       */
      set((s) => ({
        employeeIdBySession: {
          ...s.employeeIdBySession,
          [currentSessionId]: id,
        },
      }));

      try {
        const session = await ipc.setSessionEmployee(currentSessionId, id);
        if (!session) throw new Error(t("chat.session.error.sessionNotFound"));
        set((s) => ({
          sessions: s.sessions.map((item) =>
            item.id === session.id
              ? { ...item, employeeId: session.employeeId ?? null }
              : item,
          ),
        }));
      } catch (err) {
        set((s) => {
          const next = { ...s.employeeIdBySession };
          if (hadSnapshot) next[currentSessionId] = previousSnapshot;
          else delete next[currentSessionId];
          return { employeeIdBySession: next };
        });
        throw err;
      }
    },

    setPermissionMode: async (mode) => {
      const { currentSessionId } = get();

      // 新会话：只更新草稿，首条消息创建会话时随 session:create 落库
      if (!currentSessionId) {
        set({ selectedPermissionMode: mode });
        return;
      }

      /*
       * 乐观更新选择器，同时把草稿同步成当前选择：
       * 下一次新建会话沿用「上一次用过的档位」，而不是永远回到 Agent 默认值。
       */
      set((s) => ({
        selectedPermissionMode: mode,
        sessions: s.sessions.map((item) =>
          item.id === currentSessionId
            ? { ...item, permissionMode: mode }
            : item,
        ),
      }));
      try {
        const session = await ipc.setSessionPermissionMode(
          currentSessionId,
          mode,
        );
        if (!session) throw new Error(t("chat.session.error.sessionNotFound"));
        set((s) => ({
          sessions: s.sessions.map((item) =>
            item.id === session.id
              ? { ...item, permissionMode: session.permissionMode ?? mode }
              : item,
          ),
        }));
      } catch (err) {
        // 失败时用主进程返回的旧值回滚；拿不到就重新拉一次列表
        try {
          await get().loadSessions();
        } catch {
          // 忽略：下一次打开会话列表时会再同步
        }
        throw err;
      }
    },

    setModel: async (model) => {
      const value = model?.trim() || null;
      const { currentSessionId } = get();

      // 新会话：只更新草稿，首条消息创建会话时随 session:create 落库
      if (!currentSessionId) {
        set({ selectedModel: value });
        return;
      }

      // 乐观更新，避免等主进程写库期间下拉又跳回旧值
      set((s) => ({
        selectedModel: value,
        sessions: s.sessions.map((item) =>
          item.id === currentSessionId ? { ...item, model: value } : item,
        ),
      }));
      try {
        const session = await ipc.setSessionModel(currentSessionId, value);
        if (!session) throw new Error(t("chat.session.error.sessionNotFound"));
        set((s) => ({
          sessions: s.sessions.map((item) =>
            item.id === session.id
              ? { ...item, model: session.model ?? value }
              : item,
          ),
        }));
      } catch (err) {
        try {
          await get().loadSessions();
        } catch {
          // 忽略：下一次打开会话列表时会再同步
        }
        throw err;
      }
    },
  };
}
