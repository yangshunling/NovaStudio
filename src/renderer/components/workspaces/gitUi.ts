/**
 * Git 面板的展示映射：状态字母 / 颜色 / 统计。
 */

import type { GitStatusKind } from "@shared/types";
import type { GitFileStatus, GitStatusDetail } from "@shared/git";
import { GIT_STATUS_LABELS, GIT_STATUS_TEXT } from "@shared/git";
import type { TranslationKey } from "@shared/i18n";

interface GitStatusMeta {
  label: string;
  text: string;
  /** 本地化状态名对应的词典 key */
  textKey: TranslationKey;
  badge: string;
  dot: string;
  /** 只给图标 / 字母用的文字颜色 */
  textClass: string;
}

export const GIT_STATUS_META: Record<GitStatusKind, GitStatusMeta> = {
  untracked: {
    label: GIT_STATUS_LABELS.untracked,
    text: GIT_STATUS_TEXT.untracked,
    textKey: "workspaces.git.status.untracked",
    badge: "bg-git-added/10 text-git-added",
    dot: "bg-git-added",
    textClass: "text-git-added",
  },
  added: {
    label: GIT_STATUS_LABELS.added,
    text: GIT_STATUS_TEXT.added,
    textKey: "workspaces.git.status.added",
    badge: "bg-git-added/10 text-git-added",
    dot: "bg-git-added",
    textClass: "text-git-added",
  },
  modified: {
    label: GIT_STATUS_LABELS.modified,
    text: GIT_STATUS_TEXT.modified,
    textKey: "workspaces.git.status.modified",
    badge: "bg-git-modified/10 text-git-modified",
    dot: "bg-git-modified",
    textClass: "text-git-modified",
  },
  deleted: {
    label: GIT_STATUS_LABELS.deleted,
    text: GIT_STATUS_TEXT.deleted,
    textKey: "workspaces.git.status.deleted",
    badge: "bg-git-deleted/10 text-git-deleted",
    dot: "bg-git-deleted",
    textClass: "text-git-deleted",
  },
  renamed: {
    label: GIT_STATUS_LABELS.renamed,
    text: GIT_STATUS_TEXT.renamed,
    textKey: "workspaces.git.status.renamed",
    badge: "bg-git-renamed/10 text-git-renamed",
    dot: "bg-git-renamed",
    textClass: "text-git-renamed",
  },
  copied: {
    label: GIT_STATUS_LABELS.copied,
    text: GIT_STATUS_TEXT.copied,
    textKey: "workspaces.git.status.copied",
    badge: "bg-git-copied/10 text-git-copied",
    dot: "bg-git-copied",
    textClass: "text-git-copied",
  },
  conflicted: {
    label: GIT_STATUS_LABELS.conflicted,
    text: GIT_STATUS_TEXT.conflicted,
    textKey: "workspaces.git.status.conflicted",
    badge: "bg-git-conflicted/10 text-git-conflicted",
    dot: "bg-git-conflicted",
    textClass: "text-git-conflicted",
  },
  changed: {
    label: GIT_STATUS_LABELS.changed,
    text: GIT_STATUS_TEXT.changed,
    textKey: "workspaces.git.status.changed",
    badge: "bg-surface-hover text-text-muted",
    dot: "bg-text-muted",
    textClass: "text-text-muted",
  },
};

/** 文件在列表里展示的单个状态：优先工作区状态 */
export function displayStatus(file: GitFileStatus): GitStatusKind {
  if (file.conflicted) return "conflicted";
  if (file.untracked) return "untracked";
  return file.worktreeStatus ?? file.indexStatus ?? "changed";
}

/** 已暂存文件（index 有状态） */
export function stagedFiles(status: GitStatusDetail | null): GitFileStatus[] {
  if (!status?.available) return [];
  return status.files.filter(
    (file) => !file.conflicted && file.indexStatus !== null,
  );
}

/** 未暂存文件（worktree 有状态，且不是未跟踪） */
export function unstagedFiles(
  status: GitStatusDetail | null,
): GitFileStatus[] {
  if (!status?.available) return [];
  return status.files.filter(
    (file) =>
      !file.conflicted && !file.untracked && file.worktreeStatus !== null,
  );
}

/** 未跟踪文件 */
export function untrackedFiles(
  status: GitStatusDetail | null,
): GitFileStatus[] {
  if (!status?.available) return [];
  return status.files.filter((file) => file.untracked);
}

/** 冲突文件 */
export function conflictedFiles(
  status: GitStatusDetail | null,
): GitFileStatus[] {
  if (!status?.available) return [];
  return status.files.filter((file) => file.conflicted);
}

/** Git 变更的独立文件数（同一文件既有暂存又有未暂存时只算一次） */
export function changeCount(status: GitStatusDetail | null): number {
  return status?.available ? status.files.length : 0;
}
