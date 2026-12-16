/**
 * Git 集成 — 主进程与渲染层共用的数据模型
 *
 * 与 `project:gitStatus`（文件树用的轻量状态）不同，这里是工作区 Git 面板
 * 需要的完整信息：暂存 / 未暂存 / 未跟踪、ahead/behind、分支、diff、提交。
 */

import type { GitStatusKind } from "./types";
import { translate, type Locale, type TranslationKey } from "./i18n/index.ts";

export interface GitFileStatus {
  /** 相对工作区根目录的 POSIX 路径 */
  relativePath: string;
  /** 重命名 / 复制前的路径；仅当 Git 在索引里识别出 R / C 时存在 */
  originalPath?: string;
  /** 暂存区状态；null 表示没有暂存变更 */
  indexStatus: GitStatusKind | null;
  /** 工作区状态；null 表示没有未暂存变更 */
  worktreeStatus: GitStatusKind | null;
  /** 未跟踪文件 */
  untracked: boolean;
  /** 冲突文件 */
  conflicted: boolean;
}

/** 进行中的多步 Git 操作 */
type GitOperationKind =
  | "merge"
  | "rebase"
  | "cherry-pick"
  | "revert"
  | "bisect";

export interface GitInProgress {
  kind: GitOperationKind;
  /** 展示用中文名，如「正在变基」 */
  label: string;
  /** 进度，如 rebase 的 2/5 */
  step?: string;
  /** 是否支持 continue（bisect 不支持） */
  canContinue: boolean;
  /** 是否支持 abort / reset */
  canAbort: boolean;
}

const GIT_OPERATION_LABEL_KEYS: Record<GitOperationKind, TranslationKey> = {
  merge: "workspaces.git.operation.merge",
  rebase: "workspaces.git.operation.rebase",
  "cherry-pick": "workspaces.git.operation.cherryPick",
  revert: "workspaces.git.operation.revert",
  bisect: "workspaces.git.operation.bisect",
};

/** 进行中的操作展示名；默认 zh-CN 以保持既有调用方与测试兼容 */
export function gitOperationLabel(
  kind: GitOperationKind,
  locale: Locale = "zh-CN",
): string {
  return translate(locale, GIT_OPERATION_LABEL_KEYS[kind]);
}

export const GIT_OPERATION_LABELS: Record<GitOperationKind, string> = {
  merge: gitOperationLabel("merge"),
  rebase: gitOperationLabel("rebase"),
  "cherry-pick": gitOperationLabel("cherry-pick"),
  revert: gitOperationLabel("revert"),
  bisect: gitOperationLabel("bisect"),
};

export interface GitStatusDetail {
  available: boolean;
  /** 仓库根目录；工作区可能是仓库的一个子目录 */
  repoRoot: string | null;
  branch: string | null;
  detached: boolean;
  /** 相对 upstream 的领先 / 落后提交数 */
  ahead: number;
  behind: number;
  /** 是否已有提交（空仓库时为 false） */
  hasHead: boolean;
  /** 当前是否处于 merge / rebase / cherry-pick 等多步操作中 */
  inProgress: GitInProgress | null;
  files: GitFileStatus[];
  /** 不可用时的原因（未安装 git / 不是仓库） */
  error?: string;
  /** 不可用原因的结构化代码，避免按本地化错误文案做字符串匹配 */
  errorCode?: "git-not-installed" | "not-repo" | "workspace-outside";
}

export interface GitBranchInfo {
  name: string;
  current: boolean;
  upstream: string | null;
}

export interface GitCommitSummary {
  hash: string;
  shortHash: string;
  subject: string;
  author: string;
  /** Unix 毫秒时间戳 */
  date: number;
  /** 提交上的引用，如 HEAD -> main、origin/main */
  refs: string[];
}

/** 提交中涉及的文件；用于在最近提交列表里展开查看文件清单 */
export interface GitCommitFile {
  /** 相对工作区根目录的 POSIX 路径 */
  path: string;
  /** 重命名 / 复制前的路径；仅 R / C 时存在 */
  oldPath?: string;
  status: GitStatusKind;
}

export interface GitDiffResult {
  ok: boolean;
  diff: string;
  binary: boolean;
  /** diff 过大被截断 */
  truncated: boolean;
  error?: string;
}

export interface GitOperationResult {
  ok: boolean;
  error?: string;
  /** 命令 stdout / stderr，便于在提交失败时展示原始信息 */
  output?: string;
}

/** 自动生成提交信息的结果 */
export interface GitCommitMessageResult {
  ok: boolean;
  /** 生成成功的提交信息（已清理代码块标记 / 引号） */
  message?: string;
  error?: string;
}

/** 染色状态 → 单字母标记，与文件树 / Git 面板共用 */
export const GIT_STATUS_LABELS: Record<GitStatusKind, string> = {
  untracked: "U",
  added: "A",
  modified: "M",
  deleted: "D",
  renamed: "R",
  copied: "C",
  conflicted: "!",
  changed: "T",
};

const GIT_STATUS_TEXT_KEYS: Record<GitStatusKind, TranslationKey> = {
  untracked: "workspaces.git.status.untracked",
  added: "workspaces.git.status.added",
  modified: "workspaces.git.status.modified",
  deleted: "workspaces.git.status.deleted",
  renamed: "workspaces.git.status.renamed",
  copied: "workspaces.git.status.copied",
  conflicted: "workspaces.git.status.conflicted",
  changed: "workspaces.git.status.changed",
};

/** 状态 → 本地化名称；默认 zh-CN 以保持既有调用方与测试兼容 */
export function gitStatusText(
  status: GitStatusKind,
  locale: Locale = "zh-CN",
): string {
  return translate(locale, GIT_STATUS_TEXT_KEYS[status]);
}

/** 状态 → 中文名（兼容旧调用方；新代码请用 gitStatusText） */
export const GIT_STATUS_TEXT: Record<GitStatusKind, string> = {
  untracked: gitStatusText("untracked"),
  added: gitStatusText("added"),
  modified: gitStatusText("modified"),
  deleted: gitStatusText("deleted"),
  renamed: gitStatusText("renamed"),
  copied: gitStatusText("copied"),
  conflicted: gitStatusText("conflicted"),
  changed: gitStatusText("changed"),
};
