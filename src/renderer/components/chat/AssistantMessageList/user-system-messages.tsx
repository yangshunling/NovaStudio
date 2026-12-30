import { useContext, useMemo, useState } from "react";
import {
  MessagePrimitive,
  useAuiState,
  useMessagePartImage,
  useMessagePartText,
  type DataMessagePartProps,
} from "@assistant-ui/react";
import { Pencil } from "lucide-react";
import type { ReferenceKind } from "@shared/types";
import { useChatStore } from "../../../stores/chat";
import { useComposerDraftsStore } from "../../../stores/composerDrafts";
import { confirmDialog } from "../../../stores/confirm";
import { requestComposerFocus } from "../../../lib/chat-events";
import { EmojiText } from "../../ui/Emoji";
import { NovaAvatar } from "../../ui/MessageAvatar";
import { UserBubble } from "../../ui/UserBubble";
import { TextButton } from "../../ui/TextButton";
import { ReferenceBlock } from "../ReferenceBlock";
import { useGroupMentionNames } from "../../../hooks/useGroupMentionNames";
import { splitGroupMentions } from "../../../lib/remark-group-mention";
import { GroupMentionNamesContext } from "./parts";
import { useT } from "../../../i18n";
import {
  CopyMessageButton,
  MESSAGE_ACTION_CLASS,
  MESSAGE_ACTION_REVEAL,
} from "./message-actions";
import { useChatThread } from "./thread-context";

/** 新消息入场的判定窗口 */
const FRESH_MESSAGE_MS = 1500;

/**
 * 只有「刚创建」的消息播一次入场。
 * 在挂载时把结论固定下来（而不是每次渲染重新算时间）：
 * 历史消息时间戳早已过去，不会在打开旧会话时集体上浮；
 * 流式期间也不会因为跨过 1.5s 再触发一次重渲染。
 */
export function useFreshMessage(): boolean {
  const createdAt = useAuiState((s) => s.message.createdAt);
  const [fresh] = useState(
    () => Date.now() - createdAt.getTime() < FRESH_MESSAGE_MS,
  );
  return fresh;
}

export function UserMessage() {
  const t = useT();
  const fresh = useFreshMessage();
  /** 团队群聊里用户消息不提供编辑 / 复制操作，保持消息流简洁 */
  const { isGroupChat, groupId } = useChatThread();
  /** 用户消息里的 @成员 与助手消息同样渲染成提及标签 */
  const mentionNames = useGroupMentionNames(isGroupChat, groupId);
  const text = useAuiState((s) =>
    s.message.content
      .map((part) => (part.type === "text" ? part.text : ""))
      .filter(Boolean)
      .join("\n\n"),
  );
  const editInComposer = async () => {
    if (!text.trim()) return;
    const state = useChatStore.getState();
    const key = state.currentSessionId ?? "__new__";
    const composer = useComposerDraftsStore.getState();
    const draft = composer.draftsByKey[key];
    const existing = draft?.text ?? "";
    const hasAttachments =
      (draft?.images.length ?? 0) > 0 || (draft?.references.length ?? 0) > 0;
    // 当前输入框里已有未发送内容时先确认，避免直接覆盖用户正在写的内容
    if ((existing.trim() && existing !== text) || hasAttachments) {
      const confirmed = await confirmDialog({
        title: t("chat.session.discardDraftTitle"),
        message: t("chat.session.discardDraftMessage"),
        confirmLabel: t("chat.session.discardDraftConfirm"),
        tone: "danger",
      });
      if (!confirmed) return;
    }
    // 覆盖草稿为编辑后的正文：同一份记录里清掉旧附件，避免带进这次编辑
    composer.setText(key, text);
    composer.setImages(key, []);
    composer.setReferences(key, []);
    requestComposerFocus();
  };

  return (
    <MessagePrimitive.Root
      className={`group/message relative mx-auto mb-4 flex max-w-[var(--c-layout-content)] flex-wrap justify-end last:mb-0 ${
        fresh ? "ui-msg-in" : ""
      }`}
    >
      <UserBubble>
        <GroupMentionNamesContext.Provider value={mentionNames ?? null}>
          <MessagePrimitive.Parts components={USER_PART_COMPONENTS} />
        </GroupMentionNamesContext.Provider>
      </UserBubble>
      {/*
       * 操作行独占第二行并右对齐，与气泡右缘对齐；按钮常驻占位、
       * 只做透明度过渡，避免悬停时把下方消息整体推下去。
       * 团队群聊不显示编辑 / 复制按钮。
       */}
      {!isGroupChat && (
        <div className="mt-2 flex w-full items-center justify-end gap-1">
          {text.trim() && (
            <div className={MESSAGE_ACTION_REVEAL}>
              <TextButton
                onClick={() => void editInComposer()}
                title={t("chat.messages.editTitle")}
                aria-label={t("chat.messages.editAria")}
                icon={<Pencil className="h-3.5 w-3.5" />}
                className={MESSAGE_ACTION_CLASS}
              >
                {t("chat.messages.edit")}
              </TextButton>
            </div>
          )}
          <CopyMessageButton title={t("chat.messages.copyMessageTitle")} />
        </div>
      )}
      <NovaAvatar className="ui-chat-avatar-right" />
    </MessagePrimitive.Root>
  );
}

function UserTextPart() {
  const part = useMessagePartText();
  const mentionNames = useContext(GroupMentionNamesContext);
  /** 气泡里先有引用块 / 图片时，正文与它们拉开一档间距 */
  const hasLeadingBlocks = useAuiState((s) =>
    s.message.content.some(
      (item) =>
        item.type === "image" ||
        (item.type === "data" && item.name === "novaReference"),
    ),
  );
  // 正文里的 @成员 切成提及标签，其余文本仍按表情图标渲染
  const segments = useMemo(() => {
    if (!part.text) return [];
    if (!mentionNames || mentionNames.length === 0) {
      return [{ type: "text" as const, value: part.text }];
    }
    return splitGroupMentions(part.text, mentionNames);
  }, [part.text, mentionNames]);
  // 纯图片消息没有正文：空字符串不要占出行高
  if (!part.text) return null;
  // 正文里的表情按 Fluent Emoji Color 渲染，未收录的保持原字符
  const body = segments.map((segment, index) =>
    segment.type === "mention" ? (
      <span key={index} className="nova-md-mention">
        {segment.value}
      </span>
    ) : (
      <EmojiText key={index} text={segment.value} />
    ),
  );
  return hasLeadingBlocks ? <span className="mt-3 block">{body}</span> : <>{body}</>;
}

function UserImagePart() {
  const t = useT();
  const part = useMessagePartImage();
  return (
    <img
      src={part.image}
      alt={part.filename ?? t("chat.common.imageAlt")}
      className="mb-1.5 max-h-64 w-auto max-w-full rounded-lg border border-border/50 object-contain last:mb-0"
    />
  );
}

/** 用户消息里的引用块：文件 / 会话 / 工具 / 技能 / 知识库 */
function UserReferencePart(
  props: DataMessagePartProps<{
    kind: ReferenceKind;
    name: string;
    detail?: string;
  }>,
) {
  return <ReferenceBlock {...props.data} />;
}

/**
 * system 消息：时间线上的上下文分界。
 *
 * 切换工作区后由主进程写入，显示为一条安静的分界提示。
 * 不带头像，也不套助手回复的气泡。
 */
export function SystemMessage() {
  return (
    <MessagePrimitive.Root className="mx-auto mb-4 flex max-w-[var(--c-layout-content)] items-center gap-3 last:mb-0">
      <span aria-hidden className="h-px min-w-4 flex-1 bg-border/80" />
      <div className="min-w-0 shrink-0 px-1 text-center ui-type-sub text-text-muted">
        <MessagePrimitive.Parts components={SYSTEM_PART_COMPONENTS} />
      </div>
      <span aria-hidden className="h-px min-w-4 flex-1 bg-border/80" />
    </MessagePrimitive.Root>
  );
}

function SystemTextPart() {
  const part = useMessagePartText();
  return <EmojiText text={part.text} />;
}

/** system 消息只有纯文本，保持引用稳定以命中 assistant-ui 的 components 缓存 */
const SYSTEM_PART_COMPONENTS = { Text: SystemTextPart };

/** 用户消息的 part 表：正文 + 随消息发送的图片 */
const USER_PART_COMPONENTS = {
  Text: UserTextPart,
  Image: UserImagePart,
  data: {
    by_name: {
      novaReference: UserReferencePart,
    },
  },
};
