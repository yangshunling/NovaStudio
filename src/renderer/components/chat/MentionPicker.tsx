/**
 * 输入框快捷选择 —— `@` 引用内容 / 调用数字员工
 *
 *   普通会话：`@` 引用内容（文件 / 会话 / 工具 / 技能 / 提示词 / 知识库，
 *      分类 → 条目两层）；`#` 按普通文本处理。
 *   团队群聊：`@` 列出本群已启用成员与通用助手，选中后把 `@姓名` 写进
 *      正文，直接指派本轮回答者；`#` 引用内容。
 *
 * 交互：
 *   1. 行首 / 空格 / 非单词字符后输入触发字符 → 弹出对应列表
 *   2. 群聊 `@`：只列本群成员与通用助手，支持按姓名 / 职位过滤
 *   3. 引用内容：先选分类，再选条目；文件类型保留目录下钻
 *   4. ↑↓ 导航，Enter 确认；Backspace 在空查询时返回上一级
 *   5. Tab 强制选择、Esc / 外部点击关闭
 *
 * 内容的选择结果：
 *   - 文件 / 会话 / 工具 / 技能 / 知识库 → 作为引用标签挂在输入框上方，发送时转成提示词
 *   - 提示词 → 正文直接插入输入框，由用户确认后发送
 *   - 群成员 → `@姓名` 留在正文里，发送时解析成本轮指派目标
 *
 * 文件列表通过 IPC 从主进程读取（带缓存）；工具 / 技能 / 知识库复用
 * assets store 的扫描结果；提示词每次进入分类时重新读取，
 * 保证刚改过就能看到。
 */

import { useState, useEffect, useRef, useMemo, useCallback, } from "react";
import { cn } from "../../lib/cn";
import { FLOATING_ITEM_CLASS, FLOATING_PANEL_CLASS } from "../ui/floatingStyles";
import type { LucideIcon } from "lucide-react";
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  FileText,
  Library,
  MessagesSquare,
  MessageSquareText,
  Sparkles,
  Users,
  Wrench,
} from "lucide-react";
import {
  useKnowledgeBasesStore,
  useMcpServersStore,
  useSkillsStore,
} from "../../stores/assets";
import { useChatStore } from "../../stores/chat";
import { useGroupsStore } from "../../stores/groups";
import { useComposerDraftsStore } from "../../stores/composerDrafts";
import { GROUP_ASSISTANT, groupAssistantName } from "../../lib/default-assistant";
import { ipc } from "../../lib/ipc";
import { toMessage } from "../../lib/utils";
import { toast } from "../../stores/toast";
import type { FileEntry, PromptItem, Session } from "@shared/types";
import type { TranslationKey } from "@shared/i18n";
import { EmployeeAvatar } from "../employees/EmployeeAvatar";
import claudeAvatarUrl from "../../assets/claude.png";
import { FileTypeIcon } from "../ui/FileTypeIcon";
import { FolderTypeIcon } from "../ui/FolderTypeIcon";
import { Spinner } from "../ui/Spinner";
import { RolePill } from "../ui/RolePill";
import { useT } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
import { translate, type Locale } from "@shared/i18n";
import { IconAction } from "../ui/IconAction";
import { SelectorMenuHeader } from "../ui/SelectorMenu";

// ============================================================================
// 类型与常量
// ============================================================================

type MentionCategory =
  | "file"
  | "session"
  | "groupMember"
  | "tool"
  | "skill"
  | "prompt"
  | "knowledge";

/**
 * 发送时会转成提示词的引用（提示词正文直接插入，不走标签）。
 *
 * 群成员不在其中：`@成员` 留在正文里，发送时解析成本轮指派目标。
 */
export interface MentionReference {
  key: string;
  category: "file" | "session" | "tool" | "skill" | "knowledge";
  name: string;
  detail: string;
  promptText: string;
  /** 文件引用：目录在标签上显示文件夹图标 */
  isDirectory?: boolean;
}

/** 空引用列表的稳定引用，避免 selector 每次返回新数组 */
const EMPTY_REFERENCES: MentionReference[] = [];

/** 弹窗里的一行：类型行或具体条目 */
interface MentionEntry {
  key: string;
  category: MentionCategory;
  name: string;
  /** 副标题：文件路径 / 资产描述 / 提示词摘要 */
  detail: string;
  /** 文件：是否目录 */
  isDirectory?: boolean;
  /** 文件：相对工作区根的路径 */
  relativePath?: string;
  /** 提示词：正文，选中后直接插入输入框 */
  content?: string;
  /** 非提示词条目：发送时追加到 prompt 的文本 */
  promptText?: string;
  /** 会话：要引用其完整过程的会话 id */
  sessionId?: string;
  /** 群成员：员工 id；null 表示通用助手默认项 */
  employeeId?: string | null;
  /** 群成员：头像 data URL，列表里优先展示头像 */
  avatar?: string | null;
  /**
   * 文件分类顶部的动作行（不是可引用条目）。
   * 选中后打开原生文件选择框，把工作区外的文件加成绝对路径引用。
   */
  action?: "pick-external-files";
}

const CATEGORY_META: Record<
  MentionCategory,
  {
    icon: LucideIcon;
    labelKey: TranslationKey;
    descriptionKey: TranslationKey;
  }
> = {
  file: {
    icon: FileText,
    labelKey: "chat.mention.category.file.label",
    descriptionKey: "chat.mention.category.file.description",
  },
  session: {
    icon: MessagesSquare,
    labelKey: "chat.mention.category.session.label",
    descriptionKey: "chat.mention.category.session.description",
  },
  groupMember: {
    icon: Users,
    labelKey: "groups.mention.member.label",
    descriptionKey: "groups.mention.member.description",
  },
  tool: {
    icon: Wrench,
    labelKey: "chat.mention.category.tool.label",
    descriptionKey: "chat.mention.category.tool.description",
  },
  skill: {
    icon: Sparkles,
    labelKey: "chat.mention.category.skill.label",
    descriptionKey: "chat.mention.category.skill.description",
  },
  prompt: {
    icon: MessageSquareText,
    labelKey: "chat.mention.category.prompt.label",
    descriptionKey: "chat.mention.category.prompt.description",
  },
  knowledge: {
    icon: Library,
    labelKey: "chat.mention.category.knowledge.label",
    descriptionKey: "chat.mention.category.knowledge.description",
  },
};

/** 引用类型的类型顺序；群成员由群聊 `@` 独立弹窗展示，不进入引用列表 */
const CONTENT_CATEGORIES: readonly MentionCategory[] = [
  "file",
  "session",
  "tool",
  "skill",
  "prompt",
  "knowledge",
];

function isContentCategory(value: string): value is MentionCategory {
  return CONTENT_CATEGORIES.some((key) => key === value);
}

/** 提示词正文压成单行摘要，避免长文把列表行撑开 */
function snippet(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, 80);
}

/** 会话副标题：消息数 + 最近更新时间 */
function sessionDetail(session: Session, locale: Locale): string {
  const date = new Date(session.updatedAt);
  const pad = (value: number) => String(value).padStart(2, "0");
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const dateText = translate(locale, "chat.mention.session.dateTime", {
    month: date.getMonth() + 1,
    day: date.getDate(),
    time,
  });
  return translate(locale, "chat.mention.session.detail", {
    count: session.messageCount ?? 0,
    time: dateText,
  });
}

// ============================================================================
// Trigger 解析
// ============================================================================

type MentionTrigger = "@" | "#";

/** 触发后的语义：群聊 `@` 调用成员，其余都是引用内容 */
type MentionKind = "member" | "content";

interface TriggerMatch {
  /** 触发字符：普通会话 `@` 引用内容；群聊 `@` 调用成员、`#` 引用内容 */
  trigger: MentionTrigger;
  /** 触发语义：调用成员 / 引用内容 */
  kind: MentionKind;
  /** 触发字符之后的查询串 */
  query: string;
  /** 触发字符所在下标 */
  start: number;
}

/**
 * 从光标前的文本里找最近的触发字符（`@` / `＠` / `#`）。
 *
 * 普通会话里触发字符前不能是单词字符（`a@b.com`、`C#` 不触发）；
 * 群聊成员提及允许紧跟英文 / 数字（例如 `bug@小美`、`1.@小美`），
 * 只要 `@` 后是成员名就能打开候选。`#` 仍按单词边界判断，避免 `C#` 误触发。
 * 普通会话里 `@` 引用内容、`#` 不触发；团队群聊里 `@` 调用成员、`#` 引用内容。
 */
function findTrigger(before: string, groupMode: boolean): TriggerMatch | null {
  const match = before.match(/([@＠#])([^\s@＠#]*)$/);
  if (!match) return null;
  const rawTrigger = match[1];
  const trigger: MentionTrigger = rawTrigger === "#" ? "#" : "@";
  const query = match[2];
  const start = before.length - query.length - 1;
  const beforeChar = start > 0 ? before[start - 1] : "";
  if (
    beforeChar &&
    /[A-Za-z0-9._%+\-]/.test(beforeChar) &&
    !(groupMode && trigger === "@")
  ) {
    return null;
  }
  let kind: MentionKind | null = null;
  if (groupMode) {
    kind = trigger === "@" ? "member" : "content";
  } else if (trigger === "@") {
    kind = "content";
  }
  if (!kind) return null;
  return {
    trigger,
    kind,
    query,
    start,
  };
}

// ============================================================================
// Hook
// ============================================================================

interface UseMentionOpts {
  /** 草稿归属（会话 id / 新会话桶）；切换时清空引用 */
  draftKey: string;
  /** 绑定的工作区 id；空字符串表示未绑定，文件分类不可用 */
  projectId: string;
  input: string;
  setInput: (v: string) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement>;
}

export function useMention({
  draftKey,
  projectId,
  input,
  setInput,
  textareaRef,
}: UseMentionOpts) {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionTrigger, setMentionTrigger] = useState<MentionTrigger>("@");
  const [mentionStart, setMentionStart] = useState(-1);
  const [fileItems, setFileItems] = useState<FileEntry[]>([]);
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [promptItems, setPromptItems] = useState<PromptItem[]>([]);
  const [promptLoading, setPromptLoading] = useState(false);
  // 引用标签按草稿（会话）存放在 composerDrafts store：切走再回来不丢
  const references = useComposerDraftsStore(
    (s) => s.draftsByKey[draftKey]?.references ?? EMPTY_REFERENCES,
  );
  const setReferences = useCallback(
    (
      updater:
        | MentionReference[]
        | ((previous: MentionReference[]) => MentionReference[]),
    ) => {
      useComposerDraftsStore.getState().setReferences(draftKey, updater);
    },
    [draftKey],
  );
  const [hoverIdx, setHoverIdx] = useState(0);

  /**
   * 最近一次成功加载的文件目录。键为 `projectId\0subPath`：项目切换后
   * 旧键自然失效，也只在请求成功后才写入（失败后重进目录可重试）。
   */
  const loadedKeyRef = useRef<string | null>(null);
  const cacheRef = useRef<Record<string, FileEntry[]>>({});
  const pendingCursorRef = useRef<number | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const promptRequestRef = useRef(0);
  /** 异步引用返回时确认草稿仍属于同一个会话，避免切走后把引用加到新会话 */
  const draftKeyRef = useRef(draftKey);
  draftKeyRef.current = draftKey;

  // 资产 store：启动时已预热，进入分类时按需补一次加载
  const mcpServers = useMcpServersStore((s) => s.items);
  const mcpLoading = useMcpServersStore((s) => s.loading);
  const loadMcp = useMcpServersStore((s) => s.load);
  const skills = useSkillsStore((s) => s.items);
  const skillsLoading = useSkillsStore((s) => s.loading);
  const loadSkills = useSkillsStore((s) => s.load);
  const knowledgeBases = useKnowledgeBasesStore((s) => s.items);
  const knowledgeLoading = useKnowledgeBasesStore((s) => s.loading);
  const loadKnowledge = useKnowledgeBasesStore((s) => s.load);
  // 会话引用：列表启动时已加载，直接复用，不再额外走 IPC
  const sessions = useChatStore((s) => s.sessions);
  const currentSessionId = useChatStore((s) => s.currentSessionId);
  const currentSession = useChatStore(
    (s) => s.sessions.find((item) => item.id === s.currentSessionId) ?? null,
  );
  const currentGroup = useGroupsStore(
    (s) => s.groups.find((item) => item.id === currentSession?.groupId) ?? null,
  );
  const agents = useChatStore((s) => s.agents);
  /** 协调者展示名随团队绑定的 Agent 执行器走（Claude 沿用 Claude） */
  const coordinatorName = currentGroup
    ? groupAssistantName(currentGroup.agentId, agents)
    : GROUP_ASSISTANT.name;
  /** 群聊会话：`@` 列出本群成员，在正文里插入 @成员 做本轮直接指派 */
  const groupMode = currentSession?.source === "group" && Boolean(currentGroup);
  /** 群聊里 `@` 才调用成员；普通会话的 `@` 与群聊的 `#` 都走引用内容 */
  const isMemberTrigger = groupMode && mentionTrigger === "@";

  const active = mentionQuery !== null;

  // ---- 解析 query：`@file/src/` / `#file/src/` → 分类 file、子目录 src；成员触发只做过滤 ----
  const parsed = useMemo(() => {
    if (mentionQuery === null) {
      return {
        category: null as MentionCategory | null,
        filter: "",
        subPath: "",
      };
    }
    if (groupMode && mentionTrigger === "@") {
      return { category: null as MentionCategory | null, filter: mentionQuery, subPath: "" };
    }
    const slash = mentionQuery.indexOf("/");
    if (slash < 0) {
      return { category: null as MentionCategory | null, filter: mentionQuery, subPath: "" };
    }
    const key = mentionQuery.slice(0, slash);
    if (!isContentCategory(key)) {
      // 不认识的分类前缀仍按类型层过滤，避免输入被吞
      return { category: null as MentionCategory | null, filter: mentionQuery, subPath: "" };
    }
    const rest = mentionQuery.slice(slash + 1);
    if (key === "file") {
      const lastSlash = rest.lastIndexOf("/");
      return {
        category: key,
        subPath: lastSlash >= 0 ? rest.slice(0, lastSlash) : "",
        filter: lastSlash >= 0 ? rest.slice(lastSlash + 1) : rest,
      };
    }
    return { category: key, filter: rest, subPath: "" };
  }, [mentionQuery, mentionTrigger, groupMode]);

  // ---- 文件：子目录变化时从主进程加载（带缓存）----
  useEffect(() => {
    if (parsed.category !== "file" || !projectId) {
      setFileItems([]);
      loadedKeyRef.current = null;
      return;
    }
    const subPath = parsed.subPath;
    const cacheKey = `${projectId}\u0000${subPath}`;
    if (cacheKey === loadedKeyRef.current) return;

    const cached = cacheRef.current[cacheKey];
    if (cached) {
      loadedKeyRef.current = cacheKey;
      setFileItems(cached);
      setFileLoading(false);
      setFileError(null);
      return;
    }

    let cancelled = false;
    /*
     * 进入新目录：立刻清空上一个目录的条目并显示加载态，
     * 否则请求返回前旧目录条目仍可点击，容易引用错路径。
     */
    setFileItems([]);
    setFileError(null);
    setFileLoading(true);
    ipc
      .listFiles(projectId, subPath || undefined)
      .then((entries) => {
        if (cancelled) return;
        setFileError(null);
        cacheRef.current[cacheKey] = entries;
        // 只在成功后才记为已加载：失败时保持旧值，再次进入该目录会重试
        loadedKeyRef.current = cacheKey;
        setFileItems(entries);
        setFileLoading(false);
      })
      .catch((error) => {
        if (cancelled) return;
        setFileItems([]);
        setFileError(toMessage(error));
        setFileLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [parsed.category, parsed.subPath, projectId]);

  // ---- 工具 / 技能 / 知识库：进入分类时确保已加载 ----
  useEffect(() => {
    if (!active) return;
    if (parsed.category === "tool") void loadMcp();
    else if (parsed.category === "skill") void loadSkills();
    else if (parsed.category === "knowledge") void loadKnowledge();
  }, [active, parsed.category, loadMcp, loadSkills, loadKnowledge]);

  // ---- 提示词：每次进入分类都重新读取，保证内容是最新的 ----
  useEffect(() => {
    if (!active || parsed.category !== "prompt") return;
    const requestId = ++promptRequestRef.current;
    setPromptLoading(true);
    ipc
      .listPrompts()
      .then((list) => {
        if (requestId !== promptRequestRef.current) return;
        setPromptItems(list);
      })
      .catch(() => {
        if (requestId !== promptRequestRef.current) return;
        setPromptItems([]);
      })
      .finally(() => {
        if (requestId === promptRequestRef.current) setPromptLoading(false);
      });
    return () => {
      // 关闭弹窗 / 切换分类后，旧请求的结果不再落盘
      promptRequestRef.current++;
    };
  }, [active, parsed.category]);

  // ---- 切换项目时清空缓存与弹窗状态：旧路径在新工作区里不存在 ----
  useEffect(() => {
    cacheRef.current = {};
    loadedKeyRef.current = null;
    setMentionQuery(null);
    setMentionStart(-1);
    setFileItems([]);
  }, [projectId]);

  /*
   * 引用标签按草稿保留；只有「同一草稿的工作区真的变了」才清空，
   * 避免会话本身绑定了不同工作区时，一切换会话就把该会话的引用也清掉。
   */
  const projectByDraftRef = useRef<Record<string, string>>({});
  const draftProjectRef = useRef({ draftKey, projectId });
  useEffect(() => {
    const previous = draftProjectRef.current;
    draftProjectRef.current = { draftKey, projectId };
    if (previous.draftKey === draftKey) {
      if (previous.projectId !== projectId) {
        projectByDraftRef.current[draftKey] = projectId;
        setReferences([]);
      }
      return;
    }
    const recorded = projectByDraftRef.current[draftKey];
    if (recorded !== undefined && recorded !== projectId) {
      setReferences([]);
    }
    projectByDraftRef.current[draftKey] = projectId;
  }, [draftKey, projectId, setReferences]);

  // ---- 切换会话时收起弹窗与缓存（引用本身随草稿保留） ----
  useEffect(() => {
    setMentionQuery(null);
    setMentionStart(-1);
    setFileItems([]);
    loadedKeyRef.current = null;
    setHoverIdx(0);
  }, [draftKey]);

  // ---- 组装当前层的候选行 ----
  const entries = useMemo<MentionEntry[]>(() => {
    const keyword = parsed.filter.trim().toLowerCase();
    const hit = (...texts: (string | undefined)[]) =>
      !keyword || texts.some((text) => (text ?? "").toLowerCase().includes(keyword));

    /*
     * 群聊 `@`：只列本群已启用成员与通用助手（默认项排在末尾），
     * 选中后插入正文 `@姓名`，与本轮指派直接对应。
     */
    if (!parsed.category) {
      if (isMemberTrigger) {
        if (!currentGroup) return [];
        const members: MentionEntry[] = currentGroup.members
          .filter((member) => member.enabled)
          .filter((member) => hit(member.name, member.role))
          .map((member) => ({
            key: `member:${member.id}`,
            category: "groupMember",
            name: member.name,
            detail: member.role || t("chat.employee.fallbackRole"),
            employeeId: member.id,
            avatar: member.avatar,
          }));
        if (
          hit(
            coordinatorName,
            GROUP_ASSISTANT.role,
            t("chat.mention.defaultAliasAssistant"),
            t("chat.mention.defaultAliasDefault"),
            "default",
          )
        ) {
          members.push({
            key: "member:default",
            category: "groupMember",
            name: coordinatorName,
            detail: GROUP_ASSISTANT.role,
            employeeId: null,
          });
        }
        return members;
      }

      // 类型层（根）：引用类型列表（文件 / 会话 / 工具 / 技能 / 提示词 / 知识库）
      return CONTENT_CATEGORIES.filter((key) => {
        if (!keyword) return true;
        const meta = CATEGORY_META[key];
        return (
          key.includes(keyword) ||
          t(meta.labelKey).includes(keyword) ||
          t(meta.descriptionKey).toLowerCase().includes(keyword)
        );
      }).map((key) => ({
        key: `category:${key}`,
        category: key,
        name: t(CATEGORY_META[key].labelKey),
        detail: t(CATEGORY_META[key].descriptionKey),
      }));
    }

    let list: MentionEntry[];
    switch (parsed.category) {
      case "file":
        list = fileItems.map((item) => ({
          key: `file:${item.relativePath}`,
          category: "file",
          name: item.name,
          detail: item.isDirectory ? item.relativePath : "",
          isDirectory: item.isDirectory,
          relativePath: item.relativePath,
          promptText: `@${item.relativePath}`,
        }));
        /*
         * 工作区外文件只在文件分类根层提供入口，并放在最上方：
         * 进入子目录后仍然专注于当前工作区，避免「下钻」和「跳到本机其它位置」
         * 两种导航混在一起。
         */
        if (!parsed.subPath) {
          list.unshift({
            key: "action:pick-external-files",
            category: "file",
            name: t("chat.mention.action.pickExternalFiles"),
            detail: t("chat.mention.action.pickExternalFilesDetail"),
            action: "pick-external-files",
          });
        }
        break;
      case "session":
        list = sessions
          .filter((session) => session.id !== currentSessionId)
          .filter((session) => session.source !== "group")
          .slice()
          .sort((a, b) => b.updatedAt - a.updatedAt)
          .map((session) => ({
            key: `session:${session.id}`,
            category: "session",
            name: session.title || t("chat.mention.untitledSession"),
            detail: sessionDetail(session, locale),
            sessionId: session.id,
          }));
        break;
      case "tool":
        list = mcpServers.map((server) => ({
          key: `tool:${server.id}`,
          category: "tool",
          name: server.name || server.slug,
          detail:
            server.description ||
            server.url ||
            server.command ||
            t("chat.mention.mcpFallbackDetail"),
          promptText: t("chat.mention.prompt.useMcp", {
            name: server.name || server.slug,
          }),
        }));
        break;
      case "skill":
        list = skills
          .filter((skill) => skill.valid)
          .map((skill) => ({
            key: `skill:${skill.id}`,
            category: "skill",
            name: skill.name,
            detail: skill.description || skill.path,
            promptText: t("chat.mention.prompt.useSkill", { name: skill.name }),
          }));
        break;
      case "prompt":
        list = promptItems.map((item) => ({
          key: `prompt:${item.id}`,
          category: "prompt",
          name: item.title,
          detail: snippet(item.content),
          content: item.content,
        }));
        break;
      case "knowledge":
        list = knowledgeBases.map((asset) => ({
          key: `knowledge:${asset.id}`,
          category: "knowledge",
          name: asset.name,
          detail:
            asset.description ||
            t("chat.mention.knowledgeDetail", {
              count: asset.documentCount,
              path: asset.path,
            }),
          promptText: t("chat.mention.prompt.useKnowledge", {
            name: asset.name,
            path: asset.path,
          }),
        }));
        break;
      default:
        list = [];
    }

    if (!keyword) return list;
    return list.filter(
      (entry) =>
        entry.name.toLowerCase().includes(keyword) ||
        entry.detail.toLowerCase().includes(keyword) ||
        (entry.content?.toLowerCase().includes(keyword) ?? false),
    );
  }, [
    parsed,
    isMemberTrigger,
    currentGroup,
    coordinatorName,
    fileItems,
    sessions,
    currentSessionId,
    mcpServers,
    skills,
    promptItems,
    knowledgeBases,
    t,
    locale,
  ]);

  const loading =
    parsed.category === "file"
      ? fileLoading
      : parsed.category === "prompt"
        ? promptLoading
        : parsed.category === "tool"
          ? mcpLoading
          : parsed.category === "skill"
            ? skillsLoading
            : parsed.category === "knowledge"
              ? knowledgeLoading
              : false;

  const emptyHint = useMemo(() => {
    if (!parsed.category) {
      if (isMemberTrigger) {
        return parsed.filter
          ? t("chat.mention.empty.employeeFiltered")
          : t("groups.mention.empty");
      }
      return t("chat.mention.empty.categoryFiltered");
    }
    if (parsed.filter) {
      return t("chat.mention.empty.categoryItemFiltered", {
        label: t(CATEGORY_META[parsed.category].labelKey),
      });
    }
    switch (parsed.category) {
      case "file":
        if (fileError) {
          return t("chat.mention.empty.fileLoadFailed", { error: fileError });
        }
        return projectId
          ? t("chat.mention.empty.noFiles")
          : t("chat.mention.empty.bindWorkspace");
      case "session":
        return t("chat.mention.empty.noSessions");
      case "tool":
        return t("chat.mention.empty.noMcp");
      case "skill":
        return t("chat.mention.empty.noSkills");
      case "prompt":
        return t("chat.mention.empty.noPrompts");
      case "knowledge":
        return t("chat.mention.empty.noKnowledge");
      default:
        return t("groups.mention.empty");
    }
  }, [isMemberTrigger, parsed, projectId, fileError, t]);

  const headerLabel = parsed.category
    ? [t(CATEGORY_META[parsed.category].labelKey), parsed.subPath]
        .filter(Boolean)
        .join(" / ")
    : isMemberTrigger
      ? t("groups.mention.header")
      : t("chat.mention.header.chooseCategory");

  // ---- items 变化时重置 hover ----
  useEffect(() => {
    /*
     * 动作行（引用外部文件）只是入口，不是可引用条目。
     * 默认高亮跳过它：`@` → 文件 → Enter 选中第一条真实文件，
     * 不会误开系统文件框；需要时 ↑ 仍可移回动作行。
     */
    const firstSelectable = entries.findIndex((entry) => !entry.action);
    setHoverIdx(firstSelectable >= 0 ? firstSelectable : 0);
  }, [entries]);

  // ---- hover 项滚入视口 ----
  useEffect(() => {
    if (active) {
      itemRefs.current[hoverIdx]?.scrollIntoView({ block: "nearest" });
    }
  }, [hoverIdx, active]);

  // ---- 编程式修改 input 后恢复光标 ----
  useEffect(() => {
    if (pendingCursorRef.current !== null) {
      const ta = textareaRef.current;
      if (ta) {
        ta.selectionStart = pendingCursorRef.current;
        ta.selectionEnd = pendingCursorRef.current;
        ta.focus();
      }
      pendingCursorRef.current = null;
    }
  });

  const closeMention = useCallback(() => {
    setMentionQuery(null);
    setMentionStart(-1);
  }, []);

  /** 用 replacement 替换当前触发串（`@query` / 群聊 `#query`）；eatSpace 会顺带吞掉一个连续空格 */
  const replaceMention = useCallback(
    (replacement: string, eatSpace = false) => {
      const ta = textareaRef.current;
      const cursor = ta?.selectionStart ?? input.length;
      // mentionStart 无效时绝不能走 slice(0, -1)，那会误删正文最后一个字符
      if (mentionStart < 0 || cursor < mentionStart) {
        closeMention();
        return;
      }
      const before = input.slice(0, mentionStart);
      let after = input.slice(cursor);
      if (eatSpace && after.startsWith(" ")) after = after.slice(1);
      setInput(before + replacement + after);
      pendingCursorRef.current = before.length + replacement.length;
    },
    [input, mentionStart, setInput, textareaRef, closeMention],
  );

  /**
   * 把弹窗里的查询写回正文。
   * 触发字符要保留，否则下一次 change 就解析不回分类了。
   */
  const writeQuery = useCallback(
    (query: string) => {
      replaceMention(`${mentionTrigger}${query}`);
      setMentionQuery(query);
    },
    [replaceMention, mentionTrigger],
  );

  /** 返回上一级：子目录 → 父目录 → 类型层 */
  const goBack = useCallback(() => {
    if (!parsed.category) return;
    let query = "";
    if (parsed.category === "file" && parsed.subPath) {
      const parent = parsed.subPath.split("/").slice(0, -1).join("/");
      query = `file/${parent ? `${parent}/` : ""}`;
    }
    writeQuery(query);
  }, [parsed.category, parsed.subPath, writeQuery]);

  /**
   * 引用工作区外的文件。
   *
   * 路径来自主进程的原生选择框，不经过工作区校验；引用标签保留绝对路径，
   * Agent 读取时由工具授权流程询问。多选时逐条追加，重复路径忽略。
   */
  const pickExternalFiles = useCallback(async () => {
    const draftAtPick = draftKeyRef.current;
    let picked: string[] | null;
    try {
      picked = await ipc.pickFiles();
    } catch (error) {
      if (draftKeyRef.current !== draftAtPick) return;
      toast.error(toMessage(error), 5000);
      return;
    }
    if (!picked || picked.length === 0) return;
    // 原生选择框打开期间用户可能已切换会话：结果不能再写进新会话草稿
    if (draftKeyRef.current !== draftAtPick) return;

    const references: MentionReference[] = picked.map((rawPath) => {
      const normalized = rawPath.replace(/\\/g, "/");
      return {
        key: `external:${normalized.toLowerCase()}`,
        category: "file",
        name: normalized.split("/").pop() || normalized,
        detail: normalized,
        promptText: `@${normalized}`,
      };
    });

    // 与普通文件引用一致：清掉输入框里的 `@查询`，用标签承载引用
    replaceMention("", true);
    setReferences((current) => {
      const existing = new Set(current.map((item) => item.key));
      return [...current, ...references.filter((item) => !existing.has(item.key))];
    });
    closeMention();
  }, [replaceMention, closeMention, setReferences]);

  // ---- 选择一行 ----
  const selectEntry = useCallback(
    (entry: MentionEntry) => {
      if (entry.category === "groupMember") {
        // 群聊：把 @姓名 写进正文，发送时据此直接指派给该成员
        replaceMention(`@${entry.name} `);
        closeMention();
        return;
      }

      // 文件分类根层的动作行：打开原生文件选择框
      if (entry.action === "pick-external-files") {
        void pickExternalFiles();
        return;
      }

      // 类型层：把 `/查` 换成 `/file/` 这类分类前缀，继续在弹窗里选条目
      if (!parsed.category) {
        writeQuery(`${entry.category}/`);
        return;
      }

      // 文件目录：继续下钻
      if (entry.category === "file" && entry.isDirectory) {
        writeQuery(`file/${entry.relativePath}/`);
        return;
      }

      // 提示词：正文直接进输入框，用户可以继续修改
      if (entry.category === "prompt") {
        replaceMention(entry.content ?? "");
        closeMention();
        return;
      }

      /*
       * 会话：引用原始 JSONL 文件路径，由 Agent 自己读取。
       * 不把会话内容转成文本塞进用户消息 —— 那样会一次性占满上下文。
       */
      if (entry.category === "session") {
        const sessionId = entry.sessionId;
        if (!sessionId) return;
        const draftAtSelect = draftKeyRef.current;
        replaceMention("", true);
        closeMention();
        void (async () => {
          try {
            const path = await ipc.getSessionFilePath(sessionId);
            if (draftKeyRef.current !== draftAtSelect) return;
            if (!path) {
              toast.error(
                t("chat.mention.error.sessionFileNotFound"),
                5000,
              );
              return;
            }
            const normalized = path.replace(/\\/g, "/");
            const reference: MentionReference = {
              key: `session:${sessionId}`,
              category: "session",
              name: entry.name,
              detail: normalized,
              promptText: t("chat.mention.prompt.useSession", {
                path: normalized,
              }),
            };
            setReferences((current) =>
              current.some((item) => item.key === reference.key)
                ? current
                : [...current, reference],
            );
          } catch (error) {
            if (draftKeyRef.current !== draftAtSelect) return;
            toast.error(toMessage(error), 5000);
          }
        })();
        return;
      }

      // 其余类型：清掉查询，用标签承载引用
      replaceMention("", true);
      const reference: MentionReference = {
        key: entry.key,
        category: entry.category,
        name: entry.name,
        // 文件在列表里不显示路径（避免每行两段文字），标签上仍用它做 tooltip
        detail: entry.relativePath ?? entry.detail,
        promptText: entry.promptText ?? entry.name,
      };
      setReferences((current) =>
        current.some((item) => item.key === reference.key)
          ? current
          : [...current, reference],
      );
      closeMention();
    },
    [
      parsed.category,
      replaceMention,
      writeQuery,
      closeMention,
      pickExternalFiles,
      setReferences,
      t,
    ],
  );

  // ---- textarea onChange：检测引用 / 成员触发 ----
  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      const value = e.target.value;
      const cursor = e.target.selectionStart ?? value.length;
      setInput(value);

      const found = findTrigger(value.slice(0, cursor), groupMode);
      if (!found) {
        closeMention();
        return;
      }

      /*
       * 引用查询里带 `/` 时只认已知分类前缀（`@file/src`），
       * 其余情况按普通正文处理，避免把用户随手写的路径吞进弹窗。
       */
      if (found.kind === "content" && found.query) {
        const slash = found.query.indexOf("/");
        if (slash >= 0 && !isContentCategory(found.query.slice(0, slash))) {
          closeMention();
          return;
        }
      }

      /*
       * 每次重新打开弹窗都丢掉文件缓存：Agent / 外部编辑可能刚改过目录，
       * 沿用的旧列表会让用户以为文件不存在。
       */
      if (!active) {
        cacheRef.current = {};
        loadedKeyRef.current = null;
      }

      setMentionTrigger(found.trigger);
      setMentionStart(found.start);
      setMentionQuery(found.query);
    },
    [setInput, closeMention, active, groupMode],
  );

  // ---- textarea onKeyDown：导航 / 选择 / 返回 / 关闭 ----
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent): boolean => {
      // 输入法组合期间的 Enter / 方向键属于候选词选择，不能被弹窗消费
      if (e.nativeEvent.isComposing || e.keyCode === 229) return false;
      if (!active) return false;

      // 查询为空时退格返回上一级（子目录 → 父目录 → 类型层）
      if (e.key === "Backspace" && parsed.category && !parsed.filter) {
        e.preventDefault();
        goBack();
        return true;
      }
      if (e.key === "ArrowDown") {
        if (entries.length === 0) return false;
        e.preventDefault();
        setHoverIdx((i) => Math.min(i + 1, entries.length - 1));
        return true;
      }
      if (e.key === "ArrowUp") {
        if (entries.length === 0) return false;
        e.preventDefault();
        setHoverIdx((i) => Math.max(i - 1, 0));
        return true;
      }
      if (e.key === "Enter") {
        const entry = entries[hoverIdx];
        if (entry) {
          e.preventDefault();
          selectEntry(entry);
          return true;
        }
        closeMention();
        return false;
      }
      if (e.key === "Tab") {
        e.preventDefault();
        const entry = entries[hoverIdx];
        if (entry) selectEntry(entry);
        return true;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        closeMention();
        return true;
      }
      return false;
    },
    [active, parsed.category, parsed.filter, entries, hoverIdx, selectEntry, goBack, closeMention],
  );

  /** 外部入口（文件拖放）：按引用标签追加，重复 key 忽略 */
  const addReference = useCallback(
    (reference: MentionReference) => {
      setReferences((current) =>
        current.some((item) => item.key === reference.key)
          ? current
          : [...current, reference],
      );
    },
    [setReferences],
  );

  const removeReference = useCallback(
    (key: string) => {
      setReferences((current) => current.filter((item) => item.key !== key));
    },
    [setReferences],
  );

  const clearReferences = useCallback(() => {
    setReferences([]);
  }, [setReferences]);

  /**
   * 还原引用快照。
   *
   * 发送前置失败（会话创建失败、Agent 未安装）时消息并没有真正发出，
   * 已清空的引用标签必须还回去，否则用户要重新挑一遍文件 / 技能 / 知识库。
   */
  const restoreReferences = useCallback(
    (snapshot: MentionReference[]) => {
      setReferences(snapshot);
    },
    [setReferences],
  );

  return {
    active,
    /** 当前打开的触发字符：普通会话 `@` 引用；群聊 `@` 成员 / `#` 引用 */
    trigger: mentionTrigger,
    /** 弹窗层级：类型层 / 条目层（成员列表与引用类型同处根层） */
    kind: parsed.category ? ("entries" as const) : ("category" as const),
    entries,
    hoverIdx,
    loading,
    emptyHint,
    headerLabel,
    canBack: parsed.category !== null,
    goBack,
    itemRefs,
    references,
    addReference,
    handleChange,
    handleKeyDown,
    closeMention,
    setHoverIdx,
    selectEntry,
    removeReference,
    clearReferences,
    restoreReferences,
  };
}

// ============================================================================
// Popup
// ============================================================================

/** 条目图标：文件按扩展名，其余按引用类型 */
function EntryIcon({ entry }: { entry: MentionEntry }) {
  if (entry.category === "groupMember") {
    // 协调者（通用助手）：Claude 执行器用 Claude 头像（与消息区左侧一致），
    // 其它执行器用通用图标
    if (!entry.employeeId) {
      if (entry.name === GROUP_ASSISTANT.name) {
        return (
          <img
            src={claudeAvatarUrl}
            alt={entry.name}
            width={16}
            height={16}
            draggable={false}
            className="h-4 w-4 shrink-0 rounded-lg object-cover"
          />
        );
      }
      return <Bot className="h-4 w-4 shrink-0 text-text-muted" />;
    }
    return (
      <EmployeeAvatar
        employee={{ name: entry.name, avatar: entry.avatar ?? null }}
        size={16}
      />
    );
  }
  if (entry.action === "pick-external-files") {
    return <FilePlus2 className="h-4 w-4 shrink-0 text-text-muted" />;
  }
  if (entry.category === "file") {
    return entry.isDirectory ? (
      <FolderTypeIcon />
    ) : (
      <FileTypeIcon name={entry.name} />
    );
  }
  const Icon = CATEGORY_META[entry.category].icon;
  return <Icon className="h-4 w-4 shrink-0 text-text-muted" />;
}

export function MentionPopup({
  kind,
  entries,
  hoverIdx,
  loading,
  emptyHint,
  headerLabel,
  canBack,
  onBack,
  onHover,
  onSelect,
  itemRefs,
}: {
  /** category = 类型层（行可进入下一级）；entries = 条目层 */
  kind: "category" | "entries";
  entries: MentionEntry[];
  hoverIdx: number;
  loading: boolean;
  emptyHint: string;
  headerLabel: string;
  canBack: boolean;
  onBack: () => void;
  onHover: (idx: number) => void;
  onSelect: (entry: MentionEntry) => void;
  itemRefs: React.MutableRefObject<(HTMLButtonElement | null)[]>;
}) {
  const t = useT();
  const isCategoryLevel = kind === "category";

  return (
    <div
      id="nova-mention-popup"
      role="listbox"
      aria-label={
        isCategoryLevel
          ? t("chat.mention.header.chooseCategory")
          : t("chat.mention.header.chooseEntry")
      }
      className={cn(
        FLOATING_PANEL_CLASS,
        "max-h-72 w-dropdown max-w-[calc(100vw-2rem)] overflow-y-auto p-1.5",
      )}
    >
      {/* 标题栏：类型层显示说明，条目层显示返回 + 分类路径 */}
      <SelectorMenuHeader
        leading={
          canBack ? (
            <IconAction
              icon={<ChevronLeft className="h-3.5 w-3.5" />}
              label={t("chat.mention.backTitle")}
              size="xs"
              onClick={onBack}
            />
          ) : undefined
        }
        title={headerLabel}
        hint={t("chat.selector.navHint")}
      />

      {loading && entries.length === 0 ? (
        <div className="flex items-center gap-2 px-2.5 py-2 ui-type-note text-text-muted">
          <Spinner className="h-3.5 w-3.5" />
          {t("chat.mention.loading")}
        </div>
      ) : entries.length === 0 ? (
        <div className="px-2.5 py-2 ui-type-note text-text-muted">{emptyHint}</div>
      ) : (
        entries.map((entry, i) => (
          <button
            key={entry.key}
            ref={(el) => {
              itemRefs.current[i] = el;
            }}
            type="button"
            role="option"
            aria-selected={i === hoverIdx}
            onMouseEnter={() => onHover(i)}
            onClick={() => onSelect(entry)}
            title={entry.detail ? `${entry.name} · ${entry.detail}` : entry.name}
            className={cn(
              FLOATING_ITEM_CLASS,
              i === hoverIdx ? "bg-surface-hover" : "",
            )}
          >
            <EntryIcon entry={entry} />
            <span className="flex min-w-0 flex-1 items-baseline gap-2">
              <span
                className={`ui-type-body text-text ${
                  /*
                   * 动作行的文案是核心提示，必须完整显示：
                   * 不参与 55% 宽度限制，也不加省略号截断。
                   */
                  entry.action
                    ? "shrink-0 whitespace-nowrap"
                    : entry.detail
                      ? "max-w-[55%] shrink-0 truncate"
                      : "min-w-0 flex-1 truncate"
                }`}
              >
                {entry.name}
              </span>
              {entry.detail &&
                (entry.category === "groupMember" && entry.employeeId ? (
                  <RolePill
                    role={entry.detail}
                    className="min-w-0 shrink"
                  />
                ) : (
                  <span className="min-w-0 flex-1 truncate ui-type-sub text-text-muted">
                    {entry.detail}
                  </span>
                ))}
            </span>
            {((isCategoryLevel &&
              !entry.action &&
              entry.category !== "groupMember") ||
              entry.isDirectory) && (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-text-muted" />
            )}
          </button>
        ))
      )}
    </div>
  );
}
