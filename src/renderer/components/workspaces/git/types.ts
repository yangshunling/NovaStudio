/**
 * Git 面板拆分后的共享类型。
 */

/** 工作区文件：查看暂存区 / 工作区 diff */
export type WorktreeSelection = {
  kind: "worktree";
  relativePath: string;
  staged: boolean;
  untracked: boolean;
  /** 重命名条目的旧路径：查看 staged diff 时需要一并限定 */
  originalPath?: string;
};

/** 提交里的文件：查看该提交对这个文件所做的改动 */
export type CommitFileSelection = {
  kind: "commit";
  hash: string;
  shortHash: string;
  relativePath: string;
  oldPath?: string;
};

export type SelectedFile = WorktreeSelection | CommitFileSelection;

/** 可折叠的区域：四个变更分组 + 最近提交 */
export type GroupKey = "conflict" | "staged" | "unstaged" | "commits";

export interface CommitTextareaHandle {
  getText(): string;
  setText(value: string): void;
  focus(): void;
}
