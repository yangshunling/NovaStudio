/**
 * Git 工作区状态读取
 *
 * 使用 porcelain v1 + -z，避免文件名中的空格、引号和换行破坏解析。
 * --relative 让返回路径直接相对于当前项目目录，而不是 Git 仓库根目录。
 */

import { execFile } from "node:child_process";
import { realpath } from "node:fs/promises";
import { relative } from "node:path";
import { promisify } from "node:util";
import type {
  GitFileStatus,
  GitStatusKind,
  GitStatusSummary,
} from "../../shared/types";

const execFileAsync = promisify(execFile);

const EMPTY_STATUS: GitStatusSummary = {
  available: false,
  branch: null,
  files: [],
};

/**
 * 文件树 Git 状态的短 TTL 缓存 + 并发去重。
 *
 * 会话右侧文件树与工作区控制台可能在同一时刻为同一项目各自刷新；每次
 * 刷新都要 spawn `git rev-parse` / `git status --untracked-files=all`。
 * 保留 500ms 的短缓存并复用进行中的 Promise，避免重复扫描；写操作后由
 * IPC 层显式失效。
 */
const STATUS_CACHE_TTL_MS = 400;
const statusCache = new Map<
  string,
  { at: number; value: GitStatusSummary }
>();
const statusInflight = new Map<string, Promise<GitStatusSummary>>();

export function invalidateGitStatusCache(cwd?: string): void {
  if (cwd) {
    statusCache.delete(cwd);
    return;
  }
  statusCache.clear();
}

export async function readGitStatus(cwd: string): Promise<GitStatusSummary> {
  if (!cwd) return EMPTY_STATUS;

  const cached = statusCache.get(cwd);
  if (cached && Date.now() - cached.at < STATUS_CACHE_TTL_MS) {
    return cached.value;
  }
  const pending = statusInflight.get(cwd);
  if (pending) return pending;

  const promise = computeGitStatus(cwd)
    .then((value) => {
      statusCache.set(cwd, { at: Date.now(), value });
      return value;
    })
    .finally(() => {
      statusInflight.delete(cwd);
    });
  statusInflight.set(cwd, promise);
  return promise;
}

async function computeGitStatus(cwd: string): Promise<GitStatusSummary> {
  try {
    const { stdout: rootOutput } = await runGit(cwd, [
      "rev-parse",
      "--show-toplevel",
    ]);
    const repoRoot = String(rootOutput).trim();
    if (!repoRoot) return EMPTY_STATUS;

    // Windows 8.3 短路径与 git 返回的长路径需要先统一，再算相对前缀
    let realRoot = repoRoot;
    let realCwd = cwd;
    try {
      [realRoot, realCwd] = await Promise.all([
        realpath(repoRoot),
        realpath(cwd),
      ]);
    } catch {
      // 无法解析时保留原值
    }

    const projectPrefix = relative(realRoot, realCwd).replace(/\\/g, "/");
    if (projectPrefix === ".." || projectPrefix.startsWith("../")) {
      return EMPTY_STATUS;
    }

    const { stdout: statusOutput } = await runGit(cwd, [
      "status",
      "--porcelain=v1",
      "-z",
      "--branch",
      "--untracked-files=all",
    ]);
    return parseGitStatus(String(statusOutput), projectPrefix);
  } catch {
    return EMPTY_STATUS;
  }
}

function runGit(cwd: string, args: string[]) {
  return execFileAsync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    windowsHide: true,
    timeout: 5000,
    maxBuffer: 16 * 1024 * 1024,
  });
}

function parseGitStatus(
  raw: string,
  projectPrefix = "",
): GitStatusSummary {
  const records = raw.split("\0");
  const files: GitFileStatus[] = [];
  let branch: string | null = null;

  for (let i = 0; i < records.length; i += 1) {
    const record = records[i];
    if (!record) continue;

    if (record.startsWith("## ")) {
      const header = record.slice(3);
      if (header.startsWith("HEAD (no branch)")) {
        branch = "HEAD";
      } else {
        branch = header
          .split("...")[0]
          .replace(/^No commits yet on /, "")
          .trim() || null;
      }
      continue;
    }

    if (record.length < 4) continue;

    const indexStatus = record[0];
    const worktreeStatus = record[1];
    const repoPath = record.slice(3).replace(/\\/g, "/").replace(/^\.\//, "");
    if (!repoPath) continue;

    // porcelain -z 的重命名 / 复制记录后面还会跟一个原路径，跳过它。
    if (indexStatus === "R" || indexStatus === "C") i += 1;

    const relativePath = relativeToProject(repoPath, projectPrefix);
    if (!relativePath) continue;

    files.push({
      relativePath,
      status: classifyStatus(indexStatus, worktreeStatus),
    });
  }

  return {
    available: true,
    branch,
    files,
  };
}

function relativeToProject(repoPath: string, projectPrefix: string): string | null {
  const prefix = projectPrefix.replace(/\/+$/, "");
  if (!prefix) return repoPath;
  if (repoPath === prefix) return null;
  if (!repoPath.startsWith(`${prefix}/`)) return null;
  return repoPath.slice(prefix.length + 1);
}

function classifyStatus(indexStatus: string, worktreeStatus: string): GitStatusKind {
  if (indexStatus === "?" && worktreeStatus === "?") return "untracked";

  if (
    indexStatus === "U" ||
    worktreeStatus === "U" ||
    (indexStatus === "A" && worktreeStatus === "A") ||
    (indexStatus === "D" && worktreeStatus === "D")
  ) {
    return "conflicted";
  }

  if (indexStatus === "D" || worktreeStatus === "D") return "deleted";
  if (indexStatus === "R") return "renamed";
  if (indexStatus === "C") return "copied";
  if (indexStatus === "A") return "added";
  if (
    indexStatus === "M" ||
    worktreeStatus === "M" ||
    indexStatus === "T" ||
    worktreeStatus === "T"
  ) {
    return "modified";
  }

  return "changed";
}
