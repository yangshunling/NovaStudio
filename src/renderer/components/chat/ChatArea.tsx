/**
 * 对话区域 — 消息列表 + 输入框
 *
 * 事件按 type 路由渲染（细粒度渲染在 MessageList 内）：
 * text / thinking / tool_call / tool_result / error / done。
 *
 * 布局：
 * - 顶栏 / 输入区为玻璃拟态
 * - 助手正文为描边圆角卡片（外观由皮肤 token 决定）
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent as ReactChangeEvent,
  type DragEvent as ReactDragEvent,
} from "react";
import {
  EMPTY_QUEUE,
  NEW_SESSION_DRAFT_KEY,
  useChatStore,
  selectCurrentStreaming,
  selectEffectiveAgentId,
} from "../../stores/chat";
import {
  Send,
  Square,
  MessageSquare,
  MessagesSquare,
  PanelRightOpen,
  Sparkles,
  Wrench,
  Library,
  ListOrdered,
  Keyboard,
  Smile,
  AtSign,
  Hash,
  Users,
  X,
  Copy,
  Scissors,
  ClipboardPaste,
  TextSelect,
} from "lucide-react";
import { AgentSelector } from "./AgentSelector";
import { PermissionPromptBanner } from "./PermissionPromptBanner";
import { PermissionSelector } from "./PermissionSelector";
import { ModelSelector } from "./ModelSelector";
import { ProjectSelector } from "./ProjectSelector";
import {
  useMention,
  MentionPopup,
  type MentionReference,
} from "./MentionPicker";
import { AssistantMessageList } from "./AssistantMessageList";
import { EmojiPicker } from "./EmojiPicker";
import { ContextGauge } from "./ContextGauge";
import { useInputHistory } from "../../hooks/useInputHistory";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { useComposerSubmit, usePasteNormalizer } from "./useComposer";
import { fileToInputImage } from "../../lib/image-attachment";
import { warmEmojiAssets } from "../../lib/emoji-assets";
import { useComposerDraftsStore } from "../../stores/composerDrafts";
import { useGroupsStore } from "../../stores/groups";
import { GroupHeaderActions } from "../groups/GroupHeaderActions";
import { DEFAULT_ASSISTANT } from "../../lib/default-assistant";
import { resolveGroupMentions } from "../../lib/group-mention";
import { useUnsavedGuard } from "../../lib/unsaved-guard";
import { newId } from "../../lib/utils";
import { ipc } from "../../lib/ipc";
import { useContextMenu } from "../../hooks/useContextMenu";
import { MenuPanel, MenuToolbarItem } from "../ui/Menu";
import type { InputImage } from "@shared/types";
import { QuestionNav } from "./QuestionNav";
import { ChatScrollOverlay } from "./ChatScrollOverlay";
import { Button } from "../ui/Button";
import { Collapsible } from "../ui/Collapsible";
import { FileTypeIcon } from "../ui/FileTypeIcon";
import { FolderTypeIcon } from "../ui/FolderTypeIcon";
import { PageHeader } from "../ui/Page";
import { TextArea } from "../ui/Field";
import { IconButton } from "../ui/IconButton";
import { IconAction } from "../ui/IconAction";
import { TextButton } from "../ui/TextButton";
import { Tooltip } from "../ui/Tooltip";
import { toast } from "../../stores/toast";
import { useT } from "../../i18n";
import { toMessage } from "../../lib/utils";
import {
  ADD_COMPOSER_REFERENCE_EVENT,
  FOCUS_COMPOSER_EVENT,
  type ComposerReference,
} from "../../lib/chat-events";

/** 输入区里待发送的图片：带本地 key，便于预览列表增删 */
type PendingImage = InputImage & { id: string };

/** 空草稿的稳定引用，避免 selector 每次返回新数组触发重渲染 */
const EMPTY_PENDING_IMAGES: PendingImage[] = [];

/** 单条消息的图片上限：与主进程 agent:send 的校验保持一致 */
const MAX_PENDING_IMAGES = 8;
/** 编码前（base64 字符串）的总量上限，约 20MB 原始字节 */
const MAX_PENDING_IMAGE_BASE64 = 28 * 1024 * 1024;

/** 粗略估算 base64 对应的原始字节数，用于总量限制 */
function base64Bytes(data: string): number {
  return Math.floor((data.length * 3) / 4);
}

/** 拖入内容里是否带文件；纯文本拖拽保持浏览器默认行为 */
function isFileDrag(event: ReactDragEvent): boolean {
  return event.dataTransfer.types.includes("Files");
}

/** 拖入路径是否位于工作区内；是则返回相对路径（统一用 /） */
function relativePathIn(root: string | undefined, target: string): string | null {
  if (!root) return null;
  const normalizedRoot = root.replace(/\\/g, "/").replace(/\/+$/, "");
  const normalizedTarget = target.replace(/\\/g, "/");
  // Windows 路径大小写不敏感；其它平台保持原样
  const caseInsensitive = /^[a-zA-Z]:\//.test(normalizedRoot);
  const lhs = caseInsensitive ? normalizedRoot.toLowerCase() : normalizedRoot;
  const rhs = caseInsensitive ? normalizedTarget.toLowerCase() : normalizedTarget;
  if (rhs === lhs) return null;
  if (!rhs.startsWith(`${lhs}/`)) return null;
  return normalizedTarget.slice(normalizedRoot.length + 1);
}

/** 引用标签的图标：文件按扩展名，其余按引用类型 */
function ReferenceIcon({ reference }: { reference: MentionReference }) {
  switch (reference.category) {
    case "file":
      return reference.isDirectory ? (
        <FolderTypeIcon size={13} />
      ) : (
        <FileTypeIcon name={reference.name} size={13} />
      );
    case "tool":
      return <Wrench className="h-3.5 w-3.5" />;
    case "skill":
      return <Sparkles className="h-3.5 w-3.5" />;
    case "knowledge":
      return <Library className="h-3.5 w-3.5" />;
    case "session":
      return <MessagesSquare className="h-3.5 w-3.5" />;
  }
}

// ============================================================================
// 对话主区域
// ============================================================================

export function ChatArea({ embedded = false }: { embedded?: boolean } = {}) {
  const t = useT();
  const isStreaming = useChatStore(selectCurrentStreaming);
  /** 已发出停止、但主进程还在收尾：此时发送应进入暂存区，不能开新轮 */
  const isStopping = useChatStore((s) =>
    s.currentSessionId ? !!s.stoppingBySession[s.currentSessionId] : false,
  );
  const isBusy = isStreaming || isStopping;
  const sendMessage = useChatStore((s) => s.sendMessage);
  const abort = useChatStore((s) => s.abort);
  /** 当前会话的暂存区：运行中继续发送的消息排在这里 */
  const queued = useChatStore((s) =>
    s.currentSessionId
      ? (s.queuedBySession[s.currentSessionId] ?? EMPTY_QUEUE)
      : EMPTY_QUEUE,
  );
  const removeQueuedMessage = useChatStore((s) => s.removeQueuedMessage);
  const resumeQueue = useChatStore((s) => s.resumeQueue);
  const projects = useChatStore((s) => s.projects);
  const sessions = useChatStore((s) => s.sessions);
  const currentProjectId = useChatStore((s) => s.currentProjectId);
  const currentSessionId = useChatStore((s) => s.currentSessionId);
  /** 当前会话的上下文占用；切换会话 / 每轮 usage 到达时自动更新 */
  const usage = useChatStore((s) =>
    s.currentSessionId
      ? (s.usageBySession[s.currentSessionId] ?? null)
      : null,
  );

  const currentProject = projects.find((p) => p.id === currentProjectId);
  const currentSession = sessions.find((s) => s.id === currentSessionId);
  /** 群聊会话：@ 用于直接指派成员，输入框不显示工作区 / 权限 / 模型选择器，头部展示群信息与成员管理 */
  const isGroupChat = currentSession?.source === "group" && Boolean(currentSession.groupId);
  const currentGroup = useGroupsStore((s) =>
    currentSession?.groupId
      ? (s.groups.find((group) => group.id === currentSession.groupId) ?? null)
      : null,
  );
  /**
   * 会话一旦创建（currentSessionId 已确定），本次会话由哪个 Agent 执行就定死了：
   * 输入框旁的 Agent 选择器随之锁定。未创建时它决定"新会话用谁"。
   */
  const agentLocked = currentSessionId !== null;
  const effectiveAgentId = useChatStore(selectEffectiveAgentId);
  const agents = useChatStore((s) => s.agents);
  const selectAgent = useChatStore((s) => s.selectAgent);
  /**
   * 只有一个可用 Agent 时选择器没有意义（当前只有 Claude Code）：
   * 自动选中即可，不占输入框的空间。将来接入第二个 Agent 时自动出现。
   */
  const hasAgentChoice =
    agents.filter((agent) => agent.status.installed).length > 1;
  const showWorkspace = useChatStore((s) => s.showWorkspace);
  const setShowWorkspace = useChatStore((s) => s.setShowWorkspace);
  /**
   * 草稿按会话隔离：未创建会话时放在 __new__ 桶里。
   * 这样切走再回来内容还在，也不会把 A 会话的草稿带进 B 会话。
   */
  const draftKey = currentSessionId ?? NEW_SESSION_DRAFT_KEY;
  const input = useChatStore((s) => s.draftsBySession[draftKey] ?? "");
  const setDraft = useChatStore((s) => s.setDraft);
  const setInput = useCallback(
    (value: string) => setDraft(draftKey, value),
    [draftKey, setDraft],
  );
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  /** 输入框右键编辑菜单：横排浮层，记录打开时是否已有选区 */
  const {
    menu: composerMenu,
    openAt: openComposerMenuAt,
    close: closeComposerMenu,
  } = useContextMenu<{ hasSelection: boolean }>();
  const runComposerEdit = useCallback(
    (command: "paste" | "copy" | "cut" | "selectAll") => {
      closeComposerMenu();
      // 等菜单卸载并把焦点交还输入框后，再执行原生编辑命令
      requestAnimationFrame(() => {
        const textarea = textareaRef.current;
        if (!textarea) return;
        textarea.focus();
        void ipc.editCommand(command);
      });
    },
    [closeComposerMenu],
  );

  /**
   * 待发送图片：按草稿（会话）存放在 composerDrafts store 里。
   * 切走会话再回来时正文、图片与引用都还在，不会只剩正文。
   */
  const pendingImages = useComposerDraftsStore(
    (s) => s.imagesByKey[draftKey] ?? EMPTY_PENDING_IMAGES,
  );
  const setPendingImages = useCallback(
    (
      updater:
        | PendingImage[]
        | ((previous: PendingImage[]) => PendingImage[]),
    ) => {
      useComposerDraftsStore.getState().setImages(draftKey, updater);
    },
    [draftKey],
  );
  const [imagesBusy, setImagesBusy] = useState(false);
  /** 群聊表情面板：开关状态（定位 / 外部点击关闭由 Radix Popover 负责） */
  const [emojiOpen, setEmojiOpen] = useState(false);
  /**
   * 文件拖入输入区的高亮。
   * dragenter / dragleave 会随子元素冒泡反复触发，用计数判断「真正离开」，
   * 否则鼠标划过文字就会让高亮闪一下。
   */
  const [dragActive, setDragActive] = useState(false);
  const dragDepth = useRef(0);
  const resetDrag = useCallback(() => {
    dragDepth.current = 0;
    setDragActive(false);
  }, []);
  /** 异步处理完成时读取最新的待发送列表，避免闭包拿到旧值 */
  const pendingImagesRef = useRef<PendingImage[]>([]);
  pendingImagesRef.current = pendingImages;
  /**
   * 草稿代次：切换会话（draftKey 变化）时递增。
   * 图片编码是异步的，完成时必须比对发起时的代次，防止旧会话的图片
   * 追加到新会话的草稿里；同代次内才允许结束 imagesBusy。
   */
  const draftGenerationRef = useRef(0);
  const prevDraftKeyRef = useRef(draftKey);
  if (prevDraftKeyRef.current !== draftKey) {
    prevDraftKeyRef.current = draftKey;
    draftGenerationRef.current += 1;
  }
  useEffect(() => {
    // 图片按草稿保留；切换会话只复位本组件里「正在编码」的短暂忙碌态
    setImagesBusy(false);
    // 表情面板属于当前输入焦点，切走会话时收起
    setEmojiOpen(false);
  }, [draftKey]);

  useEffect(() => {
    // 群聊进入后空闲预热表情图标：首次点开面板时图标已在已解码缓存里
    if (isGroupChat) warmEmojiAssets();
  }, [isGroupChat]);

  /**
   * 粘贴 / 选择 / 拖入的图片统一在这里预处理（缩放 + 编码）。
   * 单张失败不影响同批其它图片，逐张给出提示。
   */
  const addImageFiles = useCallback(async (files: File[]) => {
    if (files.length === 0) return;

    // 先按数量裁剪，避免为注定被拒绝的图片做缩放 / 编码
    const room = Math.max(
      0,
      MAX_PENDING_IMAGES - pendingImagesRef.current.length,
    );
    if (room === 0) {
      toast.info(
        t("chat.composer.images.maxCount", { max: MAX_PENDING_IMAGES }),
        4000,
      );
      return;
    }
    const candidates = files.slice(0, room);
    if (files.length > room) {
      toast.info(
        t("chat.composer.images.countTrimmed", {
          max: MAX_PENDING_IMAGES,
          skipped: files.length - room,
        }),
        4000,
      );
    }

    const generation = draftGenerationRef.current;
    setImagesBusy(true);
    try {
      const results = await Promise.allSettled(
        candidates.map(fileToInputImage),
      );
      // 编码期间已经切换到别的会话 / 新草稿：旧会话的图片直接丢弃
      if (draftGenerationRef.current !== generation) return;
      const added: PendingImage[] = [];
      for (const result of results) {
        if (result.status === "fulfilled") {
          added.push({ ...result.value, id: newId() });
        } else {
          toast.error(toMessage(result.reason), 5000);
        }
      }

      if (added.length > 0) {
        let total = pendingImagesRef.current.reduce(
          (sum, image) => sum + base64Bytes(image.data),
          0,
        );
        const accepted: PendingImage[] = [];
        let rejectedByBytes = false;

        for (const image of added) {
          const bytes = base64Bytes(image.data);
          if (total + bytes > MAX_PENDING_IMAGE_BASE64) {
            rejectedByBytes = true;
            continue;
          }
          total += bytes;
          accepted.push(image);
        }

        if (rejectedByBytes) {
          toast.info(t("chat.composer.images.totalSizeExceeded"), 5000);
        }
        if (accepted.length > 0) {
          setPendingImages((previous) => [...previous, ...accepted]);
        }
      }
    } finally {
      // 只在仍属于同一草稿时复位忙碌态：新草稿可能已开始自己的编码
      if (draftGenerationRef.current === generation) setImagesBusy(false);
    }
  }, [setPendingImages, t]);

  const clearImages = useCallback(() => setPendingImages([]), [setPendingImages]);
  /** 发送失败时还原：重新分配本地 key，预览列表才能正常渲染 */
  const restoreImages = useCallback((snapshot: InputImage[]) => {
    setPendingImages(snapshot.map((image) => ({ ...image, id: newId() })));
  }, [setPendingImages]);

  const removeImage = useCallback((id: string) => {
    setPendingImages((previous) =>
      previous.filter((image) => image.id !== id),
    );
  }, [setPendingImages]);

  const pendingPrompt = useChatStore((s) => s.pendingPrompt);
  const consumePendingPrompt = useChatStore((s) => s.consumePendingPrompt);

  /*
   * 点击左侧会话时，把焦点交还输入框。
   *
   * 输入框常驻挂载，autoFocus 只在首次挂载生效，切换会话不会再次聚焦；
   * 这里监听会话列表广播的意图事件，等标签切换完成后再落焦点。
   */
  useEffect(() => {
    const focusComposer = () => {
      requestAnimationFrame(() => {
        const textarea = textareaRef.current;
        // 文件预览 / 终端标签可能仍盖在对话区上：不可见时不抢焦点
        if (!textarea || textarea.offsetParent === null) return;
        textarea.focus({ preventScroll: true });
      });
    };
    window.addEventListener(FOCUS_COMPOSER_EVENT, focusComposer);
    return () =>
      window.removeEventListener(FOCUS_COMPOSER_EVENT, focusComposer);
  }, []);

  /** 把提示词正文接到现有草稿后面，并把光标移到末尾 */
  const appendToInput = useCallback(
    (content: string) => {
      const text = content.trim();
      if (!text) return;
      const previous =
        useChatStore.getState().draftsBySession[draftKey] ?? "";
      setDraft(draftKey, previous.trim() ? `${previous}\n\n${text}` : text);
      requestAnimationFrame(() => {
        const textarea = textareaRef.current;
        if (!textarea) return;
        textarea.focus();
        const end = textarea.value.length;
        textarea.setSelectionRange(end, end);
        textarea.scrollTop = textarea.scrollHeight;
      });
    },
    [draftKey, setDraft],
  );

  // 从「提示词」页点「在对话中使用」后，正文在这里落进输入框
  useEffect(() => {
    if (pendingPrompt === null) return;
    const content = consumePendingPrompt();
    if (content) appendToInput(content);
  }, [pendingPrompt, consumePendingPrompt, appendToInput]);

  /**
   * 输入框随内容自动增高。
   *
   * textarea 的 rows={1} 只决定初始高度，多行内容（例如带格式的提示词）
   * 会被压在一行里只露出第一行。这里按 scrollHeight 撑开，最大高度由
   * CSS 的 max-h-48 限制，超过后在框内滚动。
   */
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const measure = () => {
      if (!textarea.isConnected) return;
      textarea.style.height = "auto";
      // 隐藏状态下量不到内容高度，退回 CSS 的 min-height
      textarea.style.height =
        textarea.scrollHeight > 0 ? `${textarea.scrollHeight}px` : "";
    };
    measure();
    /*
     * 高度不仅随文本变化：窗口宽度变化或右侧工作区面板开关会改变换行，
     * 需要重新测量，否则会多出空白或提前出现内部滚动。
     */
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [input, showWorkspace]);

  /** ↑ / ↓ 翻找已发送正文：跨会话共享，草稿在翻回底部时原样还原 */
  const history = useInputHistory({
    value: input,
    setValue: setInput,
    textareaRef,
    scopeKey: draftKey,
  });

  const mention = useMention({
    draftKey,
    projectId: currentProject?.id ?? "",
    input,
    setInput,
    textareaRef,
  });
  const handleImageFiles = useCallback(
    (files: File[]) => {
      void addImageFiles(files);
    },
    [addImageFiles],
  );
  const handlePaste = usePasteNormalizer(setInput, handleImageFiles);

  /**
   * 把表情插入输入框当前光标位置（有选区时替换选区）。
   * 表情以标准 Unicode 字符写入草稿，发送、复制、编辑仍是纯文本；
   * 插入后把焦点和光标交还输入框，方便继续输入。
   */
  const insertEmoji = useCallback(
    (emoji: string) => {
      const textarea = textareaRef.current;
      const current = useChatStore.getState().draftsBySession[draftKey] ?? "";
      const start = textarea?.selectionStart ?? current.length;
      const end = textarea?.selectionEnd ?? current.length;
      const next = current.slice(0, start) + emoji + current.slice(end);
      history.handleManualEdit();
      mention.closeMention();
      setInput(next);
      requestAnimationFrame(() => {
        const element = textareaRef.current;
        if (!element || element.offsetParent === null) return;
        element.focus();
        const caret = Math.min(start + emoji.length, next.length);
        element.setSelectionRange(caret, caret);
      });
    },
    [draftKey, history, mention, setInput],
  );

  /**
   * 群聊左下角触发器按钮：`@` 调用成员、`#` 引用内容（普通会话用 `@` 引用内容）。
   * 在光标处插入触发字符并直接打开对应选择弹窗，与直接键入走同一条
   * handleChange 逻辑，后续继续键入即可筛选。
   */
  const insertTrigger = useCallback(
    (trigger: "@" | "#") => {
      const textarea = textareaRef.current;
      const current = useChatStore.getState().draftsBySession[draftKey] ?? "";
      const start = textarea?.selectionStart ?? current.length;
      const end = textarea?.selectionEnd ?? current.length;
      const next = current.slice(0, start) + trigger + current.slice(end);
      history.handleManualEdit();
      setEmojiOpen(false);
      mention.handleChange({
        target: {
          value: next,
          selectionStart: start + 1,
          selectionEnd: start + 1,
        },
      } as unknown as ReactChangeEvent<HTMLTextAreaElement>);
      requestAnimationFrame(() => {
        const element = textareaRef.current;
        if (!element || element.offsetParent === null) return;
        element.focus();
        const caret = Math.min(start + 1, next.length);
        element.setSelectionRange(caret, caret);
      });
    },
    [draftKey, history, mention],
  );

  /*
   * 工作区文件树等外部面板发起的「引用到输入框」。
   * 引用标签属于当前草稿（useMention 内部状态），这里只负责追加并聚焦，
   * 焦点让用户可以直接接着写指令。
   */
  useEffect(() => {
    const handleReference = (event: Event) => {
      const reference = (event as CustomEvent<ComposerReference>).detail;
      if (!reference) return;
      mention.addReference(reference);
      requestAnimationFrame(() => textareaRef.current?.focus());
    };
    window.addEventListener(ADD_COMPOSER_REFERENCE_EVENT, handleReference);
    return () =>
      window.removeEventListener(
        ADD_COMPOSER_REFERENCE_EVENT,
        handleReference,
      );
  }, [mention.addReference]);

  /**
   * 拖入非图片文件 → 作为文件引用挂到输入框上方。
   *
   * CLI 的输入只接受文本与图片，不能直接传二进制；因此文件以路径引用
   * 的形式交给 Agent，由它按需读取。工作区内的文件用相对路径（与输入框
   * 引用一致），工作区外保留绝对路径。
   */
  const handleDroppedFiles = useCallback(
    (files: File[]) => {
      const bridge = (window as unknown as {
        nova?: { getPathForFile?: (file: File) => string };
      }).nova;
      const root = currentProject?.cwd;
      let added = 0;

      for (const file of files) {
        const rawPath = bridge?.getPathForFile?.(file) ?? "";
        if (!rawPath) {
          toast.info(t("chat.composer.dropPathUnavailable"), 4000);
          continue;
        }
        const relative = relativePathIn(root, rawPath);
        // 工作区内用相对路径，和输入框引用完全一致；区外保留绝对路径
        const displayPath = relative ?? rawPath.replace(/\\/g, "/");
        const key = `drop:${displayPath.toLowerCase()}`;
        mention.addReference({
          key,
          category: "file",
          name: file.name || displayPath.split("/").pop() || displayPath,
          detail: displayPath,
          promptText: `@${displayPath}`,
        });
        added += 1;
      }

      if (added > 0) {
        requestAnimationFrame(() => textareaRef.current?.focus());
      }
    },
    [currentProject?.cwd, mention.addReference, t],
  );

  /** 输入快捷键帮助：完整说明放在弹层里，避免窄窗口下占位文本被截断 */
  const [helpOpen, setHelpOpen] = useState(false);
  const shortcutRows: Array<[string, string]> = [
    ["Enter", t("chat.composer.shortcut.send")],
    ["Shift + Enter", t("chat.composer.shortcut.newline")],
    ["Ctrl + V", t("chat.composer.shortcut.pasteImage")],
    ["@", t("chat.composer.shortcut.reference")],
    [t("chat.composer.shortcut.dragFile"), t("chat.composer.shortcut.addFileReference")],
    ["↑ / ↓", t("chat.composer.shortcut.history")],
    ["Esc / Ctrl + .", t("chat.composer.shortcut.stopWhenEmpty")],
    ["Ctrl + Enter", t("chat.composer.shortcut.allowPermission")],
    ["Ctrl + Backspace", t("chat.composer.shortcut.denyPermission")],
    ["Ctrl + K", t("chat.composer.shortcut.commandPalette")],
  ];

  /** 占位提示用独立的一行文本渲染：textarea 原生 placeholder 会自动折行。
   *  快捷键与触发字符的用法收在右下角的键盘说明里，输入框只留最短的动词。 */
  const placeholder = isGroupChat
    ? t("groups.composer.placeholder")
    : t("chat.composer.placeholder");

  /** 群聊：从正文里的 @成员 解析本轮全部 @ 目标（按顺序）；没有 @ 走自动路由 */
  const groupTargets = isGroupChat && currentGroup
    ? resolveGroupMentions(input, currentGroup.members, DEFAULT_ASSISTANT.name)
    : undefined;

  const handleSend = useComposerSubmit({
    input,
    images: pendingImages,
    references: mention.references,
    clearReferences: mention.clearReferences,
    restoreReferences: mention.restoreReferences,
    clearImages,
    restoreImages,
    setInput,
    pushHistory: history.push,
    sendMessage,
    groupTargets,
  });

  /*
   * 输入草稿的关窗保护：任意会话的正文、待发送图片与引用都算未保存内容。
   * 其它会话的草稿虽然当前看不见，关窗后同样会丢失，不能只检查当前会话。
   * 侧栏切页不会卸载会话页，因此不拦截站内导航。
   */
  const hasAnyDraft = useChatStore((s) =>
    Object.values(s.draftsBySession).some((value) => value.trim().length > 0),
  );
  const hasAnyAttachments = useComposerDraftsStore(
    (s) =>
      Object.keys(s.imagesByKey).length > 0 ||
      Object.keys(s.referencesByKey).length > 0,
  );
  useUnsavedGuard({
    id: "chat-composer",
    label: t("chat.composer.unsavedDraftLabel"),
    dirty: hasAnyDraft || hasAnyAttachments,
    blocksNavigation: false,
  });

  const refocusComposer = useCallback(() => {
    requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea || textarea.offsetParent === null) return;
      textarea.focus({ preventScroll: true });
    });
  }, []);

  /**
   * 统一的发送入口：图片仍在异步处理时拦截发送（否则消息会不带图发出去），
   * 发送后把焦点交还输入框——鼠标点发送后按钮会变为禁用，焦点不能丢到 body。
   */
  const submit = useCallback(() => {
    if (imagesBusy) {
      toast.info(t("chat.composer.images.processingWait"), 3000);
      return;
    }
    handleSend();
    refocusComposer();
  }, [imagesBusy, handleSend, refocusComposer, t]);

  /** 有内容可发时才把发送按钮点亮成主按钮，空输入保持安静的中性外观 */
  const canSubmit =
    !imagesBusy &&
    (input.trim().length > 0 ||
      mention.references.length > 0 ||
      pendingImages.length > 0);

  const contextGauge = (
    <ContextGauge
      usage={usage}
      agentId={effectiveAgentId}
      model={currentSession?.model ?? null}
    />
  );

  return (
    <main className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      {/* 主体纸面：顶栏 / 消息区 / 输入区同属一张纸，浮在画布底色之上 */}
      <div
        className={
          embedded
            ? "relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden"
            : "ui-page relative z-10 flex flex-1 flex-col overflow-hidden rounded-xl"
        }
      >
        {/* 顶栏：会话标题（群聊为群名与成员）+ 绑定的工作目录 */}
        <PageHeader
          title={
            isGroupChat && currentGroup
              ? currentGroup.name
              : (currentSession?.title ?? t("chat.session.defaultTitle"))
          }
          titleClassName={isGroupChat ? "ui-type-display" : undefined}
          hue="blue"
          icon={
            isGroupChat ? (
              <Users className="h-4 w-4" />
            ) : (
              <MessageSquare className="h-4 w-4" />
            )
          }
          badge={
            isGroupChat && currentGroup ? (
              <span className="ui-type-sub shrink-0 text-text-muted">
                {t("groups.header.memberCount", {
                  count: currentGroup.members.length + 1,
                })}
              </span>
            ) : undefined
          }
          subtitle={currentProject?.cwd}
          actions={
            <>
              {isGroupChat && currentGroup && (
                <GroupHeaderActions group={currentGroup} />
              )}
              {/* 面板打开时由面板自身的关闭按钮收起，这里只保留「重新打开」入口 */}
              {!showWorkspace && (
                <IconButton
                  icon={<PanelRightOpen className="h-4 w-4" />}
                  label={t("chat.composer.showWorkspaceFiles")}
                  size="icon"
                  onClick={() => setShowWorkspace(true)}
                />
              )}
            </>
          }
        />

        {/* 消息区由 assistant-ui 运行时渲染，视觉仍由 Nova token 控制 */}
        <div className="ui-chat-scroll-area relative z-10 flex min-h-0 flex-1 overflow-hidden">
          <div className="relative min-h-0 min-w-0 flex-1">
            <AssistantMessageList
              isGroupChat={isGroupChat}
              onSuggestion={(text) => {
                // 示例只填入输入框，发不发送由用户决定
                setInput(text);
                requestAnimationFrame(() => textareaRef.current?.focus());
              }}
            />
          </div>
          {/*
            问题导航浮在消息区最右侧，不占布局宽度：
            否则消息区与下方输入框的左右边界会对不齐。
          */}
          <QuestionNav />
          <ChatScrollOverlay sessionId={currentSessionId} />
        </div>

        {/* 输入区：一张书写纸 —— 正文在上，操作栏在下 */}
        <div className="ui-chat-gutter relative z-10 border-t border-border/60 bg-transparent py-3">
          <div className="mx-auto w-full max-w-[var(--c-layout-content)]">
            <div
              className="ui-composer relative rounded-input px-4 pb-2.5 pt-3"
              onDragEnter={(e) => {
                if (!isFileDrag(e)) return;
                e.preventDefault();
                dragDepth.current += 1;
                setDragActive(true);
              }}
              onDragOver={(e) => {
                // 只接管文件拖拽，文本拖拽保持浏览器默认行为
                if (isFileDrag(e)) e.preventDefault();
              }}
              onDragLeave={(e) => {
                if (!isFileDrag(e)) return;
                dragDepth.current = Math.max(0, dragDepth.current - 1);
                if (dragDepth.current === 0) setDragActive(false);
              }}
              onDragEnd={resetDrag}
              onDrop={(e) => {
                resetDrag();
                const files = Array.from(e.dataTransfer.files);
                if (files.length === 0) return;
                e.preventDefault();
                // 图片走附件流（缩放 + base64），其余文件作为路径引用
                const images = files.filter((file) =>
                  file.type.startsWith("image/"),
                );
                const others = files.filter(
                  (file) => !file.type.startsWith("image/"),
                );
                if (images.length > 0) void addImageFiles(images);
                if (others.length > 0) handleDroppedFiles(others);
              }}
            >
              {dragActive && (
                <div className="ui-composer-drop pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-input">
                  <span className="rounded-full bg-surface px-2.5 py-1 ui-type-sub text-accent shadow-[var(--c-shadow-sm)]">
                    {t("chat.composer.dropHint")}
                  </span>
                </div>
              )}
              {/* 工具授权：显示在输入框上方，不阻塞输入与其它操作 */}
              <PermissionPromptBanner />
              {/* 暂存区：本轮运行中继续发送的消息按序排在这里，结束后自动接力 */}
              <Collapsible open={queued.length > 0}>
                <div className="mb-2 overflow-hidden rounded-md border border-border/70 bg-surface-2/70">
                  <div className="flex items-center gap-2 border-b border-border/60 px-2.5 py-1.5">
                    <ListOrdered className="h-3.5 w-3.5 shrink-0 text-text-muted" />
                    <span className="shrink-0 ui-type-sub font-medium text-text-secondary">
                      {t("chat.composer.queue.title")}
                    </span>
                    <span className="shrink-0 ui-type-sub tabular-nums text-text-muted">
                      {queued.length}
                    </span>
                    <span className="flex min-w-0 items-center gap-1.5 ui-type-sub text-text-muted">
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          isBusy ? "ui-breathe bg-accent" : "bg-text-muted"
                        }`}
                      />
                      <span className="truncate">
                        {isStopping
                          ? t("chat.composer.queue.stopping")
                          : isStreaming
                            ? t("chat.composer.queue.autoSendAfterTurn")
                            : t("chat.composer.queue.paused")}
                      </span>
                    </span>
                    {!isBusy && (
                      <TextButton
                        tone="accent"
                        onClick={() => resumeQueue()}
                        title={t("chat.composer.queue.sendNextTitle")}
                        className="ml-auto shrink-0 font-medium"
                      >
                        {t("chat.composer.queue.resume")}
                      </TextButton>
                    )}
                  </div>
                  <ul className="max-h-28 overflow-y-auto px-1.5 py-1">
                    {queued.map((item, index) => {
                      const label =
                        item.display ||
                        item.references
                          ?.map((reference) => reference.name)
                          .join(t("chat.common.listSeparator")) ||
                        t("chat.common.imagePlaceholder");
                      return (
                        <li
                          key={item.id}
                          className="group flex items-start gap-2 rounded-sm px-1.5 py-1 transition-colors hover:bg-surface-hover/50"
                        >
                          <span className="mt-0.5 w-5 shrink-0 text-right ui-type-sub tabular-nums text-text-muted/80">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <span
                            title={label}
                            className="line-clamp-2 min-w-0 flex-1 whitespace-pre-wrap ui-type-note text-text-secondary"
                          >
                            {label}
                          </span>
                          <IconAction
                            icon={<X className="h-3 w-3" />}
                            label={t("chat.composer.queue.remove")}
                            size="xs"
                            onClick={() => removeQueuedMessage(item.id)}
                            className="mt-0.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                          />
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </Collapsible>

              {mention.references.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1.5 px-1">
                  {mention.references.map((reference) => (
                    <span
                      key={reference.key}
                      title={reference.detail || reference.name}
                      className="flex max-w-64 items-center gap-1.5 rounded-md border border-border/60 bg-surface-hover/40 px-2 py-1 ui-type-sub text-text-secondary"
                    >
                      <ReferenceIcon reference={reference} />
                      <span className="truncate">{reference.name}</span>
                      <IconAction
                        icon={<X className="h-3 w-3" />}
                        label={t("chat.composer.removeReferenceAria", {
                          name: reference.name,
                        })}
                        size="xs"
                        onClick={() => mention.removeReference(reference.key)}
                      />
                    </span>
                  ))}
                </div>
              )}

              {/* 待发送图片：缩略图 + 单张移除；正文仍独占整行 */}
              {pendingImages.length > 0 && (
                <div className="mb-2 flex flex-wrap items-start gap-2 px-1">
                  {pendingImages.map((image) => (
                    <div
                      key={image.id}
                      className="group relative overflow-hidden rounded-md border border-border/60"
                    >
                      <img
                        src={`data:${image.mediaType};base64,${image.data}`}
                        alt={t("chat.composer.pendingImageAlt")}
                        className="h-16 w-16 object-cover"
                      />
                      <IconAction
                        icon={<X className="h-3 w-3" />}
                        label={t("chat.composer.removeImage")}
                        size="xs"
                        tone="plain"
                        tooltip={false}
                        title={t("chat.composer.removeImage")}
                        onClick={() => removeImage(image.id)}
                        className="absolute right-0.5 top-0.5 bg-scrim text-on-scrim opacity-0 transition-opacity hover:bg-scrim/80 group-hover:opacity-100 focus-visible:opacity-100"
                      />
                    </div>
                  ))}
                  {imagesBusy && (
                    <span className="self-center ui-type-sub text-text-muted">
                      {t("chat.composer.images.processing")}
                    </span>
                  )}
                </div>
              )}

              {/* 正文：独占整行（@ 提及弹层由 Radix Popover 锚定在此容器上） */}
              <PopoverPrimitive.Root
                open={mention.active}
                onOpenChange={(next) => {
                  if (!next) mention.closeMention();
                }}
              >
              <PopoverPrimitive.Anchor asChild>
              <div className="relative">
                <TextArea
                  variant="bare"
                  ref={textareaRef}
                  aria-label={t("chat.composer.inputAria")}
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={mention.active}
                  aria-controls={mention.active ? "nova-mention-popup" : undefined}
                  // 启动时把焦点留在输入框：否则 Chromium 的初始焦点会落到
                  // DOM 里第一个可聚焦元素（侧栏「新建会话」按钮）上。
                  // autoFocus 只在挂载时生效，不会在后续渲染里抢焦点。
                  autoFocus
                  value={input}
                  onChange={(e) => {
                    history.handleManualEdit();
                    mention.handleChange(e);
                  }}
                  onPaste={handlePaste}
                  onContextMenu={(event) => {
                    const textarea = event.currentTarget;
                    const hasSelection =
                      textarea.value
                        .slice(textarea.selectionStart, textarea.selectionEnd)
                        .trim().length > 0;
                    openComposerMenuAt({ hasSelection }, event);
                  }}
                  onKeyDown={(e) => {
                    // 中文输入法选词时的回车 / 方向键不能当发送、翻历史或
                    // 弹窗确认：否则会把还没上屏的拼音当成完整消息发出去。
                    // 必须放在最前面，早于选择弹窗的按键处理。
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    /*
                     * 停止本轮：输入框为空时 Esc 或 Ctrl/Cmd+.。
                     * 有附件 / 引用 / 历史浏览 / 选择弹窗时先交给它们各自的语义。
                     */
                    if (
                      !mention.active &&
                      isStreaming &&
                      !isStopping &&
                      (e.key === "Escape" ||
                        (e.key === "." && (e.ctrlKey || e.metaKey))) &&
                      input.length === 0 &&
                      pendingImages.length === 0 &&
                      mention.references.length === 0
                    ) {
                      e.preventDefault();
                      void abort()
                        .catch((err) => {
                          toast.error(toMessage(err), 5000);
                        })
                        .finally(refocusComposer);
                      return;
                    }
                    if (mention.handleKeyDown(e)) return;
                    // ↑ / ↓ 翻找历史发送正文（Esc 退出浏览并还原草稿）。
                    // 弹窗开着时方向键属于弹窗（哪怕列表为空），不接管
                    if (mention.active) return;
                    if (history.handleKeyDown(e)) return;
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.ctrlKey &&
                      !e.metaKey &&
                      !e.altKey
                    ) {
                      e.preventDefault();
                      submit();
                    }
                  }}
                  placeholder=""
                  rows={1}
                  className="ui-composer-input max-h-48 min-h-[40px] resize-none px-1 py-1.5 ui-type-item placeholder-text-muted"
                />
                {input.length === 0 && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 top-0 select-none truncate px-1 py-1.5 ui-type-item text-text-muted"
                  >
                    {placeholder}
                  </span>
                )}
              </div>
              </PopoverPrimitive.Anchor>
              <PopoverPrimitive.Portal>
                <PopoverPrimitive.Content
                  side="top"
                  align="start"
                  sideOffset={8}
                  collisionPadding={8}
                  onOpenAutoFocus={(event) => event.preventDefault()}
                  // 输入组合框的焦点始终留在 textarea：工具栏按钮插入 @ / # 后
                  // 会把焦点交还输入框，不能把这次 focus 当成「离开浮层」而关闭弹层
                  onFocusOutside={(event) => event.preventDefault()}
                  onPointerDownOutside={(event) => {
                    const target = event.target;
                    // 输入框本体与 @/# 触发按钮不算「浮层外部」：
                    // 点它们时不应该把刚打开 / 正在使用的提及弹层关掉
                    if (
                      (target instanceof Node &&
                        textareaRef.current?.contains(target)) ||
                      (target instanceof Element &&
                        target.closest("[data-mention-trigger]"))
                    ) {
                      event.preventDefault();
                    }
                  }}
                  role="presentation"
                  className="ui-dropdown z-[50] outline-none"
                >
                  {mention.active ? (
                    <MentionPopup
                      kind={mention.kind}
                      entries={mention.entries}
                      hoverIdx={mention.hoverIdx}
                      loading={mention.loading}
                      emptyHint={mention.emptyHint}
                      headerLabel={mention.headerLabel}
                      canBack={mention.canBack}
                      onBack={mention.goBack}
                      onHover={mention.setHoverIdx}
                      onSelect={mention.selectEntry}
                      itemRefs={mention.itemRefs}
                    />
                  ) : null}
                </PopoverPrimitive.Content>
              </PopoverPrimitive.Portal>
              </PopoverPrimitive.Root>

              {/* 操作栏：左边是上下文，右边是仪表与发送。
                  分隔线用淡一档的描边，与正文留出呼吸感；窄窗口下左侧
                  选择器在自己的区域内换行，右侧「上下文 + 发送」始终
                  保持在一行内，不会被压住。 */}
              <div className="mt-1 flex items-center justify-between gap-3 border-t border-border/50 px-0.5 pt-2.5">
                {/* 团队群聊：不绑定工作区、固定最高权限、模型跟随 Claude 默认，
                    输入框下方不显示上下文选择器，只在左下角保留表情入口；
                    仪表与发送按钮统一靠右 */}
                {isGroupChat && (
                  <PopoverPrimitive.Root
                    open={emojiOpen}
                    onOpenChange={(next) => {
                      if (next) mention.closeMention();
                      setEmojiOpen(next);
                    }}
                  >
                  <div
                    className="relative flex min-w-0 items-center gap-0.5"
                  >
                    <PopoverPrimitive.Trigger asChild>
                    <IconAction
                      icon={<Smile className="h-4 w-4" />}
                      label={t("chat.emoji.button")}
                      tooltip={false}
                      title={t("chat.emoji.button")}
                      onPointerEnter={warmEmojiAssets}
                      onFocus={warmEmojiAssets}
                      className={
                        emojiOpen ? "bg-surface-hover text-accent" : undefined
                      }
                    />
                    </PopoverPrimitive.Trigger>
                    <IconAction
                      icon={<AtSign className="h-4 w-4" />}
                      label={t("chat.mention.button")}
                      data-mention-trigger=""
                      onClick={() => insertTrigger("@")}
                      className={
                        mention.active && mention.trigger === "@"
                          ? "bg-surface-hover text-accent"
                          : undefined
                      }
                    />
                    <IconAction
                      icon={<Hash className="h-4 w-4" />}
                      label={t("chat.mention.referenceButton")}
                      data-mention-trigger=""
                      onClick={() => insertTrigger("#")}
                      className={
                        mention.active && mention.trigger === "#"
                          ? "bg-surface-hover text-accent"
                          : undefined
                      }
                    />
                    <PopoverPrimitive.Portal>
                      <PopoverPrimitive.Content
                        side="top"
                        align="start"
                        sideOffset={8}
                        collisionPadding={8}
                        aria-label={t("chat.emoji.title")}
                        className="ui-dropdown z-[60] outline-none"
                      >
                        <EmojiPicker onPick={insertEmoji} />
                      </PopoverPrimitive.Content>
                    </PopoverPrimitive.Portal>
                  </div>
                  </PopoverPrimitive.Root>
                )}
                {!isGroupChat && (
                <div className="flex min-w-0 flex-wrap items-center gap-x-0.5 gap-y-1">
                  {/* 工作目录：可选。绑定后 Agent 在该工作区目录运行 */}
                  <ProjectSelector />
                  {/* 普通会话固定由默认回答者处理；多员工协作在「数字团队」里使用 */}
                  {/* 权限模式：按任务切换，下一轮运行生效 */}
                  <PermissionSelector />
                  {/* 模型：按任务切换，只作用于本会话，不写回 settings.json */}
                  <ModelSelector />
                  {/* 图片输入走粘贴 / 拖入，工具栏不再放选择器 */}
                  {/* 有多个可用 Agent 时才需要选择；否则自动使用唯一的那个 */}
                  {hasAgentChoice && (
                    <AgentSelector
                      agents={agents}
                      agentId={effectiveAgentId}
                      locked={agentLocked}
                      onSelect={selectAgent}
                    />
                  )}
                  <PopoverPrimitive.Root open={helpOpen} onOpenChange={setHelpOpen}>
                    {/* 帮助面板从按钮上方展开，打开时收起提示，避免两者重叠 */}
                    <Tooltip content={t("chat.composer.shortcutsTitle")} disabled={helpOpen}>
                      <PopoverPrimitive.Trigger asChild>
                        <IconAction
                          icon={<Keyboard className="h-3.5 w-3.5" />}
                          label={t("chat.composer.shortcutsTitle")}
                          tooltip={false}
                          className={
                            helpOpen ? "bg-surface-hover text-text" : undefined
                          }
                        />
                      </PopoverPrimitive.Trigger>
                    </Tooltip>
                    <PopoverPrimitive.Portal>
                      <PopoverPrimitive.Content
                        side="top"
                        align="start"
                        sideOffset={8}
                        collisionPadding={8}
                        className="ui-dropdown ui-glass-strong ui-ring z-[60] w-72 rounded-xl p-3 shadow-[var(--c-shadow)] outline-none"
                      >
                        <p className="mb-2 ui-type-sub font-medium text-text-secondary">
                          {t("chat.composer.shortcutsHeading")}
                        </p>
                        <dl className="space-y-1.5">
                          {shortcutRows.map(([key, label]) => (
                            <div
                              key={key}
                              className="flex items-center justify-between gap-3 ui-type-note"
                            >
                              <dt className="text-text-muted">{label}</dt>
                              <dd className="shrink-0 rounded-sm border border-border bg-surface-2 px-1.5 py-0.5 ui-type-code-sm text-text-secondary">
                                {key}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </PopoverPrimitive.Content>
                    </PopoverPrimitive.Portal>
                  </PopoverPrimitive.Root>
                </div>
                )}

                <div className="ml-auto flex shrink-0 items-center gap-3">
                  {contextGauge}
                  <Button
                    size="sm"
                    variant={canSubmit ? "primary" : "ghost"}
                    onClick={submit}
                    disabled={!canSubmit}
                    icon={<Send className="h-3.5 w-3.5" />}
                    title={
                      imagesBusy
                        ? t("chat.composer.send.imagesProcessing")
                        : isStopping
                          ? t("chat.composer.send.stopping")
                          : isStreaming
                            ? t("chat.composer.send.queueHint")
                            : t("chat.composer.send.send")
                    }
                    aria-label={
                      isBusy
                        ? t("chat.composer.send.queueAria")
                        : t("chat.composer.send.sendAria")
                    }
                  >
                    {isBusy
                      ? t("chat.composer.send.queue")
                      : t("chat.composer.send.send")}
                  </Button>
                  {(isStreaming || isStopping) && (
                    <Button
                      size="sm"
                      variant="dangerSoft"
                      onClick={() => {
                        void abort()
                          .catch((err) => {
                            toast.error(toMessage(err), 5000);
                          })
                          .finally(refocusComposer);
                      }}
                      disabled={isStopping}
                      icon={<Square className="h-3.5 w-3.5" />}
                      title={
                        isStopping
                          ? t("chat.composer.stop.waitingPrevious")
                          : t("chat.composer.stop.title")
                      }
                      aria-label={t("chat.composer.stop.aria")}
                    >
                      {isStopping
                        ? t("chat.composer.stop.stopping")
                        : t("chat.composer.stop.stop")}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/*
        输入框右键菜单：横排工具条形态，替代系统原生纵向菜单。
        复制 / 剪切仅在有选区时出现；分隔线把编辑动作与全选分开。
      */}
      {composerMenu && (
        <MenuPanel
          x={composerMenu.x}
          y={composerMenu.y}
          horizontal
          onClose={closeComposerMenu}
        >
          {composerMenu.value.hasSelection && (
            <>
              <MenuToolbarItem
                icon={Copy}
                label={t("shell.main.contextMenu.copy")}
                onClick={() => runComposerEdit("copy")}
              />
              <MenuToolbarItem
                icon={Scissors}
                label={t("shell.main.contextMenu.cut")}
                onClick={() => runComposerEdit("cut")}
              />
            </>
          )}
          <MenuToolbarItem
            icon={ClipboardPaste}
            label={t("shell.main.contextMenu.paste")}
            onClick={() => runComposerEdit("paste")}
          />
          <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-border" />
          <MenuToolbarItem
            icon={TextSelect}
            label={t("shell.main.contextMenu.selectAll")}
            onClick={() => runComposerEdit("selectAll")}
          />
        </MenuPanel>
      )}
    </main>
  );
}
