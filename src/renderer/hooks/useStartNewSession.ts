/**
 * 新建会话动作
 *
 * 会话列表表头与窄屏图标栏都需要「+」入口，这里收敛两者的相同流程：
 * - 已在「新会话」草稿态且有未发送内容时先确认，避免静默丢弃草稿；
 * - 清空新会话草稿 → 进入新会话态 → 切回对话标签 → 聚焦输入框。
 *
 * 返回是否真正新建（用户取消确认时为 false），便于窄屏抽屉只在成功时收起。
 */

import { useCallback } from "react";
import { NEW_SESSION_DRAFT_KEY, useChatStore } from "../stores/chat";
import { useComposerDraftsStore } from "../stores/composerDrafts";
import { useFileViewerStore } from "../stores/fileViewer";
import { confirmDialog } from "../stores/confirm";
import { requestComposerFocus } from "../lib/chat-events";
import { useT } from "../i18n";

export function useStartNewSession(): () => Promise<boolean> {
  const t = useT();

  return useCallback(async () => {
    const state = useChatStore.getState();
    // 已在「新会话」草稿态：清空后不可恢复，有未发送内容时先确认
    if (state.currentSessionId === null) {
      const composer = useComposerDraftsStore.getState();
      const hasDraft =
        Boolean(state.draftsBySession[NEW_SESSION_DRAFT_KEY]?.trim()) ||
        (composer.imagesByKey[NEW_SESSION_DRAFT_KEY]?.length ?? 0) > 0 ||
        (composer.referencesByKey[NEW_SESSION_DRAFT_KEY]?.length ?? 0) > 0;
      if (hasDraft) {
        const confirmed = await confirmDialog({
          title: t("chat.session.discardDraftTitle"),
          message: t("chat.session.discardDraftMessage"),
          confirmLabel: t("chat.session.discardDraftConfirm"),
          tone: "danger",
        });
        if (!confirmed) return false;
      }
    }
    useComposerDraftsStore.getState().clearDraft(NEW_SESSION_DRAFT_KEY);
    useChatStore.getState().newSession();
    useFileViewerStore.getState().activateTab(null);
    requestComposerFocus();
    return true;
  }, [t]);
}
