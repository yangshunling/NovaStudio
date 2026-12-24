/**
 * useAgentStream — 流式事件订阅 Hook
 *
 * 在组件挂载时注册 IPC 事件监听，卸载时自动清理。
 * 将主进程推送的事件路由到 Zustand store。
 */

import { useEffect } from "react";
import { ipc } from "../lib/ipc";
import { useChatStore } from "../stores/chat";
import { useAutomationStore } from "../stores/automation";
import { usePermissionPromptStore } from "../stores/permissionPrompt";
import { useGroupsStore } from "../stores/groups";

export function useAgentStream(): void {
  const _onEvent = useChatStore((s) => s._onEvent);
  const _onDone = useChatStore((s) => s._onDone);
  const _onAborted = useChatStore((s) => s._onAborted);
  const _onSessionTitle = useChatStore((s) => s._onSessionTitle);
  const _onGroupRouting = useChatStore((s) => s._onGroupRouting);
  const _onGroupTurn = useChatStore((s) => s._onGroupTurn);
  const _onGroupChain = useChatStore((s) => s._onGroupChain);
  // 用 selector 取 action，保证依赖稳定且绕开 getState 的非响应式调用
  const _onTaskUpdated = useAutomationStore((s) => s._onTaskUpdated);

  useEffect(() => {
    const unsubs: Array<() => void> = [];

    // 事件带 sessionId，按会话路由到对应消息桶（多会话并发）
    unsubs.push(ipc.on.agentEvent((payload) => _onEvent(payload)));
    unsubs.push(
      ipc.on.agentDone((data) => {
        _onDone(data);
        // 群聊一轮结束：刷新群列表的最后一条消息与排序
        const session = useChatStore
          .getState()
          .sessions.find((item) => item.id === data.sessionId);
        if (session?.source === "group") {
          void useGroupsStore.getState().refresh();
        }
      }),
    );
    unsubs.push(ipc.on.agentAborted((data) => _onAborted(data)));
    // 首条消息后的后台标题总结：就地更新列表中的标题
    unsubs.push(ipc.on.sessionTitle((data) => _onSessionTitle(data)));
    // 群聊路由：展示「正在分派」，结束时就地更新指派卡片与回答者
    unsubs.push(ipc.on.groupRouting((data) => _onGroupRouting(data)));
    // 群聊多轮协作换人：切换本轮回答者并切出新消息
    unsubs.push(ipc.on.groupTurn((data) => _onGroupTurn(data)));
    // 群聊协作链路快照：驱动右侧「协作链路」页签
    unsubs.push(ipc.on.groupChain((data) => _onGroupChain(data)));
    // 收到 Agent 检测结果推送后刷新 store
    unsubs.push(
      ipc.on.agentsDetected((agents) => {
        useChatStore.setState({ agents });
      }),
    );
    unsubs.push(ipc.on.automationUpdated((task) => _onTaskUpdated(task)));

    // 工具授权询问：先订阅再拉取，避免重载期间漏掉已经挂起的请求
    unsubs.push(
      ipc.on.permissionRequest((payload) => {
        usePermissionPromptStore.getState().enqueue(payload);
      }),
    );
    unsubs.push(
      ipc.on.permissionResolved((payload) => {
        usePermissionPromptStore.getState().resolve(payload);
      }),
    );
    void ipc
      .listPendingPermissions()
      .then((views) => usePermissionPromptStore.getState().hydrate(views))
      .catch(() => {
        // 主进程尚未就绪 / 没有请求：忽略
      });

    return () => {
      unsubs.forEach((unsub) => unsub());
    };
  }, [_onEvent, _onDone, _onAborted, _onTaskUpdated, _onSessionTitle, _onGroupRouting, _onGroupTurn, _onGroupChain]);
}
