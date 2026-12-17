/**
 * Git 工作区状态读取（文件树标记用）
 *
 * porcelain 状态扫描与缓存统一由 detail.ts 负责，这里把详细状态映射成
 * 文件树需要的轻量摘要，避免同一工作区被两套实现各自 spawn git、各自缓存。
 */

import type {
  GitFileStatus,
  GitStatusKind,
  GitStatusSummary,
} from "../../shared/types";
import type { GitFileStatus as GitFileDetail } from "../../shared/git";
import { invalidateGitCaches, readStatusDetail } from "./detail";

const EMPTY_STATUS: GitStatusSummary = {
  available: false,
  branch: null,
  files: [],
};

/**
 * 兼容旧导出：状态缓存已与 detail.ts 合并，统一由 `invalidateGitCaches` 清理。
 */
export function invalidateGitStatusCache(cwd?: string): void {
  invalidateGitCaches(cwd);
}

export async function readGitStatus(cwd: string): Promise<GitStatusSummary> {
  if (!cwd) return EMPTY_STATUS;

  const detail = await readStatusDetail(cwd);
  if (!detail.available) return EMPTY_STATUS;

  const files: GitFileStatus[] = [];
  for (const file of detail.files) {
    files.push({
      relativePath: file.relativePath,
      status: classifyDetailStatus(file),
    });
  }

  return {
    available: true,
    branch: detail.branch,
    files,
  };
}

/**
 * 从详细状态还原文件树标记，优先级与原 porcelain 解析保持一致：
 * 未跟踪 → 冲突 → 删除 → 重命名 → 复制 → 新增 → 修改（M / T）→ 其它变更。
 */
export function classifyDetailStatus(file: GitFileDetail): GitStatusKind {
  if (file.untracked) return "untracked";
  if (file.conflicted) return "conflicted";

  const { indexStatus, worktreeStatus } = file;
  if (indexStatus === "deleted" || worktreeStatus === "deleted") {
    return "deleted";
  }
  if (indexStatus === "renamed") return "renamed";
  if (indexStatus === "copied") return "copied";
  if (indexStatus === "added") return "added";
  if (
    indexStatus === "modified" ||
    worktreeStatus === "modified" ||
    indexStatus === "changed" ||
    worktreeStatus === "changed"
  ) {
    return "modified";
  }

  return "changed";
}
