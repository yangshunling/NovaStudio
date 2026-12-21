/**
 * 新建会话动作
 *
 * 会话列表表头、窄屏图标栏与命令面板共用同一流程：
 * - 已在新会话草稿态且有未发送内容时先确认，避免静默丢弃草稿；
 * - 停在历史会话且还留着新会话草稿时，点击新建 = 回到那份草稿，不弹确认也不清空；
 * - 清空新会话草稿（正文 / 图片 / 引用）→ 进入新会话态 → 切回对话标签 → 聚焦输入框。
 *
 * 返回是否真正新建（用户取消确认时为 false），便于窄屏抽屉只在成功时收起。
 */

import { useCallback } from "react";
import { NEW_SESSION_DRAFT_KEY, useChatStore } from "../stores/chat";
import { useComposerDraftsStore } from "../stores/composerDrafts";
import { useFileViewerStore } from "../stores/fileViewer";
import { confirmDialog } from "../stores/confirm";
import { requestComposerFocus } from "../lib/chat-events";
import { useT, type TFunction } from "../i18n";

/**
 * 执行「新建会话」的完整流程。
 *
 * 不依赖 React 状态，命令面板等非 Hook 回调也可以直接调用，避免两处实现分叉。
 */
export async function startNewSession(t: TFunction): Promise<boolean> {
  const state = useChatStore.getState();
  const composer = useComposerDraftsStore.getState();
  const hasNewSessionDraft =
    Boolean(state.draftsBySession[NEW_SESSION_DRAFT_KEY]?.trim()) ||
    (composer.imagesByKey[NEW_SESSION_DRAFT_KEY]?.length ?? 0) > 0 ||
    (composer.referencesByKey[NEW_SESSION_DRAFT_KEY]?.length ?? 0) > 0;
  /*
   * 只有已经停在新会话态时，「新建」才会覆盖掉眼前这份未发送草稿，需要确认。
   * 停在历史会话时点击新建，用户预期是回到新会话草稿，直接恢复视图、保留草稿。
   */
  const returningToDraft = state.currentSessionId !== null && hasNewSessionDraft;
  if (state.currentSessionId === null && hasNewSessionDraft) {
    const confirmed = await confirmDialog({
      title: t("chat.session.discardDraftTitle"),
      message: t("chat.session.discardDraftMessage"),
      confirmLabel: t("chat.session.discardDraftConfirm"),
      tone: "danger",
    });
    if (!confirmed) return false;
  }
  useChatStore.getState().newSession({ keepDraft: returningToDraft });
  useFileViewerStore.getState().activateTab(null);
  requestComposerFocus();
  return true;
}

export function useStartNewSession(): () => Promise<boolean> {
  const t = useT();

  return useCallback(() => startNewSession(t), [t]);
}
