/**
 * 工具授权询问队列
 *
 * 主进程把 CLI 的 can_use_tool 请求推过来，这里维护待处理列表。
 * 多个会话可以同时有请求，界面按到达顺序逐个处理。
 *
 * 请求是带外的：不进入消息流、不落库；重载后由 agent:permission:list 恢复。
 */

import { create } from "zustand";
import { ipc } from "../lib/ipc";
import { toast } from "./toast";
import { errorMessage } from "@shared/error";
import { t } from "../i18n";
import type {
  PermissionPromptResolved,
  PermissionPromptView,
} from "@shared/permission-prompt";

/** 墓碑只用于重载后的短竞态窗口，按容量兜底防止长时间运行无限增长 */
const MAX_RESOLVED_IDS = 200;

function withResolvedId(
  resolvedIds: PermissionPromptState["resolvedIds"],
  requestId: string,
): PermissionPromptState["resolvedIds"] {
  if (resolvedIds[requestId]) return resolvedIds;
  const next = { ...resolvedIds, [requestId]: true as const };
  const keys = Object.keys(next);
  if (keys.length > MAX_RESOLVED_IDS) {
    for (const key of keys.slice(0, keys.length - MAX_RESOLVED_IDS)) {
      delete next[key];
    }
  }
  return next;
}

interface PermissionPromptState {
  /** requestId → 请求视图 */
  byId: Record<string, PermissionPromptView>;
  /** 到达顺序（只存仍待处理的 requestId） */
  order: string[];
  /** 当前展示的 requestId */
  activeId: string | null;
  /** 正在提交回答，防止双击 */
  submitting: boolean;
  /** 每个会话的待处理数量（会话列表角标用；保持引用稳定） */
  countBySession: Record<string, number>;
  /** 回答失败时的错误文案（按 requestId 记录）：请求保留在队列里，可再次点击重试 */
  errors: Record<string, string>;
  /**
   * 已解决 / 已清理的 requestId 墓碑。
   *
   * 重载后会先订阅 resolved 再异步拉取待处理列表：若列表快照生成之后、
   * 响应到达之前请求已解决，resolve 会因本地还没条目而先到达。记录墓碑
   * 让 hydrate / enqueue 跳过，避免已失效的授权请求被“复活”成关不掉的弹窗。
   */
  resolvedIds: Record<string, true>;

  /** 重载后合并主进程的待处理列表 */
  hydrate: (views: PermissionPromptView[]) => void;
  enqueue: (view: PermissionPromptView) => void;
  resolve: (resolved: PermissionPromptResolved) => void;
  /** 会话被删除 / 运行结束时清空 */
  clearSession: (sessionId: string) => void;
  /**
   * 回答指定请求。
   * 只有主进程确认写回成功后才移除；失败时保留请求并记录错误，
   * 用户可以直接再点一次重试，而不是面对一个「消失但任务仍卡住」的界面。
   */
  answer: (
    requestId: string,
    behavior: "allow" | "deny",
    answers?: Record<string, string>,
  ) => Promise<void>;
}

export const usePermissionPromptStore = create<PermissionPromptState>(
  (set, get) => ({
    byId: {},
    order: [],
    activeId: null,
    submitting: false,
    countBySession: {},
    errors: {},
    resolvedIds: {},

    hydrate: (views) => {
      if (views.length === 0) return;
      set((state) => {
        const byId = { ...state.byId };
        const order = [...state.order];
        const countBySession = { ...state.countBySession };
        for (const view of views) {
          if (byId[view.requestId] || state.resolvedIds[view.requestId]) continue;
          byId[view.requestId] = view;
          order.push(view.requestId);
          countBySession[view.sessionId] =
            (countBySession[view.sessionId] ?? 0) + 1;
        }
        return {
          byId,
          order,
          countBySession,
          activeId: state.activeId ?? order[0] ?? null,
        };
      });
    },

    enqueue: (view) => {
      const state = get();
      if (state.byId[view.requestId] || state.resolvedIds[view.requestId]) return;
      set((state) => ({
        byId: { ...state.byId, [view.requestId]: view },
        order: [...state.order, view.requestId],
        activeId: state.activeId ?? view.requestId,
        countBySession: {
          ...state.countBySession,
          [view.sessionId]: (state.countBySession[view.sessionId] ?? 0) + 1,
        },
      }));
    },

    resolve: (resolved) => {
      set((state) => {
        const resolvedIds = withResolvedId(
          state.resolvedIds,
          resolved.requestId,
        );
        if (!state.byId[resolved.requestId]) {
          // 本地还没有这条请求（如 hydrate 快照在途）：仍要记下墓碑
          return resolvedIds === state.resolvedIds ? state : { resolvedIds };
        }
        const byId = { ...state.byId };
        delete byId[resolved.requestId];
        const order = state.order.filter((id) => id !== resolved.requestId);
        const count = state.countBySession[resolved.sessionId] ?? 0;
        const countBySession = { ...state.countBySession };
        if (count <= 1) delete countBySession[resolved.sessionId];
        else countBySession[resolved.sessionId] = count - 1;
        const errors = { ...state.errors };
        delete errors[resolved.requestId];
        return {
          byId,
          order,
          countBySession,
          errors,
          resolvedIds,
          activeId:
            state.activeId === resolved.requestId
              ? (order[0] ?? null)
              : state.activeId,
        };
      });
    },

    clearSession: (sessionId) => {
      set((state) => {
        const removed = Object.values(state.byId)
          .filter((view) => view.sessionId === sessionId)
          .map((view) => view.requestId);
        if (removed.length === 0) return state;
        const byId = { ...state.byId };
        for (const id of removed) delete byId[id];
        const order = state.order.filter((id) => !removed.includes(id));
        const countBySession = { ...state.countBySession };
        delete countBySession[sessionId];
        const errors = { ...state.errors };
        for (const id of removed) delete errors[id];
        // 会话结束 / 被删：同样留墓碑，防止在途 hydrate 把请求写回来
        let resolvedIds = state.resolvedIds;
        for (const id of removed) resolvedIds = withResolvedId(resolvedIds, id);
        return {
          byId,
          order,
          countBySession,
          errors,
          resolvedIds,
          activeId:
            state.activeId && removed.includes(state.activeId)
              ? (order[0] ?? null)
              : state.activeId,
        };
      });
    },

    answer: async (requestId, behavior, answers) => {
      const { byId, submitting, resolve } = get();
      const view = byId[requestId];
      if (!view || submitting) return;

      // 重新尝试前清掉上一次的错误提示
      set((state) => {
        if (!state.errors[requestId]) return { submitting: true };
        const errors = { ...state.errors };
        delete errors[requestId];
        return { submitting: true, errors };
      });
      const fail = (message: string) => {
        set((state) => ({
          errors: { ...state.errors, [requestId]: message },
        }));
        toast.error(t("chat.permissionPrompt.error.notDelivered", { message }), 6000);
      };
      try {
        const result = await ipc.respondPermission(
          view.sessionId,
          view.requestId,
          behavior === "allow"
            ? { behavior: "allow", ...(answers ? { answers } : {}) }
            : {
                behavior: "deny",
                message: t("chat.permissionPrompt.denyMessage"),
                interrupt: false,
              },
        );
        if (!result.ok) {
          if (result.expired) {
            /*
             * 主进程已无这条待处理请求（超时 / 中止 / 已由别处回答）：
             * 界面必须同步移除，否则会留下一条永远点不掉的弹窗。
             */
            resolve({
              sessionId: view.sessionId,
              requestId: view.requestId,
              reason: "canceled",
            });
            return;
          }
          /*
           * 写回失败：请求必须保留，否则 CLI 仍在等待授权而界面已无入口。
           * 若主进程随后推送了 resolved，resolve 会把它正常清掉。
           */
          fail(result.error || t("chat.permissionPrompt.error.notAccepted"));
          return;
        }
        // 主进程可能已先推 resolved：resolve 幂等，重复调用无副作用
        resolve({
          sessionId: view.sessionId,
          requestId: view.requestId,
          reason: "answered",
          behavior,
        });
      } catch (err) {
        fail(errorMessage(err));
      } finally {
        set({ submitting: false });
      }
    },
  }),
);
