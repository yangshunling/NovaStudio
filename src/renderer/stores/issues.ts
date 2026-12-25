/**
 * Issues状态管理
 *
 * 与 chat store 独立，但共享 IPC 事件监听（useAgentStream 注册 issues:updated）。
 * Issue状态由主进程执行器驱动：pending → running → review → completed / failed。
 *
 * 服务端通过 issues:updated 推送权威状态，Store 不再在操作成功后重复全量拉取；
 * 仅首次加载、操作被拒绝或失败时用 listIssues 校正本地列表。
 *
 * 关键：当 Issue 进入 running 且拿到 sessionId 时，设置 streamingBySession=true，
 * 消息由聊天流式事件按 sessionId 正常累积（不再注入本地伪造的用户消息）。
 */

import { create } from "zustand";
import { ipc } from "../lib/ipc";
import { newId, toMessage } from "../lib/utils";
import { toast } from "./toast";
import { useChatStore } from "./chat";
import { usePermissionPromptStore } from "./permissionPrompt";
import type { Issue, IssueComment, Message } from "@shared/types";
import { t } from "../i18n";

interface IssueState {
  issues: Issue[];
  /** 首次加载 / 手动刷新状态；Issue为空时看板据此显示加载态 */
  loading: boolean;
  error: string | null;
  loadIssues: () => Promise<void>;
  createIssue: (
    prompt: string,
    projectId: string,
    agentId: string,
    employeeId?: string | null,
  ) => Promise<void>;
  /** 编辑待指派 Issue（可同时指派执行人）；返回是否保存成功 */
  updateIssue: (
    id: string,
    prompt: string,
    projectId: string,
    employeeId?: string | null,
  ) => Promise<boolean>;
  /** 指派数字员工并开始执行 */
  assignIssue: (id: string, employeeId: string) => Promise<boolean>;
  /** 返回是否真正执行成功；false 时调用方无需再提示（store 已 toast） */
  deleteIssue: (id: string) => Promise<boolean>;
  retryIssue: (id: string) => Promise<boolean>;
  stopIssue: (id: string) => Promise<boolean>;
  /** 验证通过并归档为已完成；返回是否成功 */
  verifyIssue: (id: string) => Promise<boolean>;
  /** 发表评论并触发继续执行；返回评论对象，不可评论或失败时返回 null */
  commentIssue: (id: string, content: string) => Promise<IssueComment | null>;
  _onIssueUpdated: (issue: Issue) => void;
}

export const useIssueStore = create<IssueState>((set) => {
  /** 操作后的静默回填：失败只提示，不再向外抛 */
  const refresh = async (): Promise<void> => {
    try {
      const issues = await ipc.listIssues();
      set({ issues, error: null });
    } catch (err) {
      const message = toMessage(err);
      set({ error: message });
      toast.error(message, 5000);
    }
  };

  /**
   * Boolean 操作的统一收尾：被拒绝提示不可用并回填；异常提示并回填；
   * 成功时只执行调用方的本地处理（状态以后端推送为准）。
   */
  const runBooleanAction = async (
    request: () => Promise<boolean>,
    unavailableMessage: string,
    onSuccess?: () => void,
  ): Promise<boolean> => {
    try {
      const ok = await request();
      if (!ok) {
        toast.info(unavailableMessage, 4000);
        await refresh();
        return false;
      }
      onSuccess?.();
      return true;
    } catch (err) {
      toast.error(toMessage(err), 5000);
      await refresh();
      return false;
    }
  };

  return {
    issues: [],
    loading: false,
    error: null,

    loadIssues: async () => {
      set({ loading: true, error: null });
      try {
        const issues = await ipc.listIssues();
        set({ issues, loading: false, error: null });
      } catch (err) {
        set({ loading: false, error: toMessage(err) });
        throw err;
      }
    },

    createIssue: async (prompt, projectId, agentId, employeeId) => {
      // 主进程创建后会推送 issues:updated（含执行器产生的后续状态），无需再全量拉取
      await ipc.createIssue(prompt, projectId, agentId, employeeId);
    },

    updateIssue: async (id, prompt, projectId, employeeId) => {
      try {
        const updated = await ipc.updateIssue(
          id,
          prompt,
          projectId,
          employeeId,
        );
        if (!updated) {
          toast.info(t("issues.toast.updateUnavailable"), 4000);
          await refresh();
          return false;
        }
        set((s) => ({
          issues: s.issues.map((issue) => (issue.id === id ? updated : issue)),
        }));
        return true;
      } catch (err) {
        toast.error(toMessage(err), 5000);
        await refresh();
        return false;
      }
    },

    assignIssue: (id, employeeId) =>
      runBooleanAction(
        () => ipc.assignIssue(id, employeeId),
        t("issues.toast.assignUnavailable"),
      ),

    deleteIssue: (id) =>
      runBooleanAction(
        () => ipc.deleteIssue(id),
        t("issues.toast.deleteUnavailable"),
        () => set((s) => ({ issues: s.issues.filter((t) => t.id !== id) })),
      ),

    retryIssue: (id) =>
      runBooleanAction(
        () => ipc.retryIssue(id),
        t("issues.toast.retryUnavailable"),
      ),

    stopIssue: (id) =>
      runBooleanAction(
        () => ipc.stopIssue(id),
        t("issues.toast.stopUnavailable"),
      ),

    verifyIssue: (id) =>
      runBooleanAction(
        () => ipc.verifyIssue(id),
        t("issues.toast.verifyUnavailable"),
      ),

    commentIssue: async (id, content) => {
      try {
        const comment = await ipc.addIssueComment(id, content);
        if (!comment) {
          toast.info(t("issues.toast.commentUnavailable"), 4000);
          await refresh();
        }
        return comment;
      } catch (err) {
        toast.error(toMessage(err), 5000);
        await refresh();
        return null;
      }
    },

    _onIssueUpdated: (issue) => {
      const sid = issue.sessionId;

      // Issue 进入 running 且拿到 sessionId：只置流式标记，消息由流式事件按桶累积
      if (issue.status === "running" && sid) {
        const chat = useChatStore.getState();
        const existing = chat.messagesBySession[sid];
        if (existing !== undefined) {
          /*
           * 桶已存在说明是同一会话的继续执行（评论触发）：插入一条本地轮次标记，
           * 让事件批处理器切出新的 assistant 消息，避免续跑输出合并进上一轮回复。
           * 详情执行过程会过滤 user 消息，这条标记不会展示。
           */
          const marker: Message = {
            id: newId(),
            role: "user",
            content: [],
            timestamp: Date.now(),
          };
          useChatStore.setState((s) => ({
            messagesBySession: {
              ...s.messagesBySession,
              [sid]: [...(s.messagesBySession[sid] ?? existing), marker],
            },
            streamingBySession: { ...s.streamingBySession, [sid]: true },
          }));
        } else if (!chat.streamingBySession[sid]) {
          useChatStore.setState((s) => ({
            streamingBySession: { ...s.streamingBySession, [sid]: true },
          }));
        }
      }

      // Issue 执行结束（待处理 / 已完成 / 失败）：复位流式标记，并清掉可能残留的授权询问
      if (
        (issue.status === "completed" ||
          issue.status === "failed" ||
          issue.status === "review") &&
        sid
      ) {
        usePermissionPromptStore.getState().clearSession(sid);
        useChatStore.setState((s) => ({
          streamingBySession: { ...s.streamingBySession, [sid]: false },
        }));
      }

      set((s) => {
        const idx = s.issues.findIndex((t) => t.id === issue.id);
        if (idx === -1) {
          return { issues: [issue, ...s.issues] };
        }
        const issues = [...s.issues];
        issues[idx] = issue;
        return { issues };
      });
    },
  };
});
