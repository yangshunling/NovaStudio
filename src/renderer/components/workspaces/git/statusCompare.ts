/**
 * Git 状态对象的结构比较。
 *
 * 每次刷新都会从主进程拿到全新对象；大仓库下 files 可能有几千条，
 * 内容没变时如果直接 setState 新引用，会让左侧变更列表、提交历史、
 * diff 区域整体重渲染。这里按字段逐项比较，未变化时调用方保留旧引用。
 */

import type { GitInProgress, GitStatusDetail, GitFileStatus } from "@shared/git";
import type { GitStatusSummary } from "@shared/types";

function sameOperation(
  a: GitInProgress | null,
  b: GitInProgress | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.kind === b.kind &&
    a.label === b.label &&
    a.step === b.step &&
    a.canContinue === b.canContinue &&
    a.canAbort === b.canAbort
  );
}

export function sameFile(a: GitFileStatus, b: GitFileStatus): boolean {
  return (
    a.relativePath === b.relativePath &&
    a.originalPath === b.originalPath &&
    a.indexStatus === b.indexStatus &&
    a.worktreeStatus === b.worktreeStatus &&
    a.untracked === b.untracked &&
    a.conflicted === b.conflicted
  );
}

export function sameGitStatusDetail(
  a: GitStatusDetail | null,
  b: GitStatusDetail | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (
    a.available !== b.available ||
    a.repoRoot !== b.repoRoot ||
    a.branch !== b.branch ||
    a.detached !== b.detached ||
    a.ahead !== b.ahead ||
    a.behind !== b.behind ||
    a.hasHead !== b.hasHead ||
    a.error !== b.error ||
    a.errorCode !== b.errorCode ||
    !sameOperation(a.inProgress, b.inProgress) ||
    a.files.length !== b.files.length
  ) {
    return false;
  }
  for (let i = 0; i < a.files.length; i += 1) {
    if (!sameFile(a.files[i], b.files[i])) return false;
  }
  return true;
}

export function sameGitStatusSummary(
  a: GitStatusSummary | null,
  b: GitStatusSummary | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (
    a.available !== b.available ||
    a.branch !== b.branch ||
    a.files.length !== b.files.length
  ) {
    return false;
  }
  for (let i = 0; i < a.files.length; i += 1) {
    const left = a.files[i];
    const right = b.files[i];
    if (
      left.relativePath !== right.relativePath ||
      left.status !== right.status
    ) {
      return false;
    }
  }
  return true;
}
