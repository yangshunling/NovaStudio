/**
 * 工作区 Git 集成
 *
 * 这里提供 Git 面板需要的完整能力 —— 暂存 / 未暂存 / 未跟踪、分支、diff、
 * 提交历史与提交操作；status.ts（文件树标记）复用这里的扫描结果与缓存。
 *
 * 所有命令都通过 execFile 以参数数组执行，不经过 shell，避免路径 / 分支名
 * 被解释成命令；文件路径统一相对工作区解析并做越界校验。
 */

import { access, readFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import type { GitStatusKind } from "../../shared/types";
import { clamp } from "../../shared/math";
import {
  gitOperationLabel,
  type GitBranchInfo,
  type GitCommitFile,
  type GitCommitSummary,
  type GitDiffResult,
  type GitFileStatus,
  type GitInProgress,
  type GitOperationResult,
  type GitStatusDetail,
} from "../../shared/git";
import { isInside } from "../utils/paths";
import { errorMessage } from "../../shared/error";
import { getMainLocale, t } from "../i18n";
import {
  GIT_DEFAULT_TIMEOUT_MS,
  GIT_REMOTE_TIMEOUT_MS,
  relativeToWorkspace,
  resolveWorkspaceRoot,
  runGit,
} from "./exec";

const GIT_TIMEOUT_MS = GIT_DEFAULT_TIMEOUT_MS;
/** diff 超过这个长度就截断，避免渲染进程被超大 diff 卡死 */
const MAX_DIFF_CHARS = 400_000;

function emptyStatus(error: string, errorCode?: GitStatusDetail["errorCode"]): GitStatusDetail {
  return {
    available: false,
    repoRoot: null,
    branch: null,
    detached: false,
    ahead: 0,
    behind: 0,
    hasHead: false,
    inProgress: null,
    files: [],
    error,
    errorCode,
  };
}

/** 进行中的操作需要额外记录「实际要执行的子命令」（am / rebase 共用 rebase-apply） */
interface DetectedOperation extends GitInProgress {
  command: string;
}

function toInProgress(operation: DetectedOperation): GitInProgress {
  const { kind, label, step, canContinue, canAbort } = operation;
  return { kind, label, step, canContinue, canAbort };
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

async function readCounter(target: string): Promise<number | null> {
  try {
    const value = Number((await readFile(target, "utf8")).trim());
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function formatStep(current: number | null, total: number | null): string | undefined {
  return current !== null && total !== null ? `${current}/${total}` : undefined;
}

/**
 * 检测 merge / rebase / cherry-pick / revert / bisect 的进行中状态。
 *
 * 标记文件位于 `git rev-parse --git-dir` 指向的目录：
 * - rebase 优先于 cherry-pick：rebase 每个提交都会写 CHERRY_PICK_HEAD
 * - rebase-apply 同时服务 `git am`，用 applying 文件区分
 */
async function detectOperation(
  cwd: string,
  gitDirOption?: string,
): Promise<DetectedOperation | null> {
  let gitDir = gitDirOption;
  if (!gitDir) {
    const result = await runGit(cwd, ["rev-parse", "--git-dir"]);
    if (!result.ok) return null;

    const raw = result.stdout.trim();
    if (!raw) return null;
    gitDir = isAbsolute(raw) ? raw : resolve(cwd, raw);
  }
  if (!gitDir) return null;

  const rebaseMerge = join(gitDir, "rebase-merge");
  if (await pathExists(rebaseMerge)) {
    const [current, total] = await Promise.all([
      readCounter(join(rebaseMerge, "msgnum")),
      readCounter(join(rebaseMerge, "end")),
    ]);
    return {
      kind: "rebase",
      label: gitOperationLabel("rebase", getMainLocale()),
      step: formatStep(current, total),
      canContinue: true,
      canAbort: true,
      command: "rebase",
    };
  }

  const rebaseApply = join(gitDir, "rebase-apply");
  if (await pathExists(rebaseApply)) {
    const applying = await pathExists(join(rebaseApply, "applying"));
    const [current, total] = await Promise.all([
      readCounter(join(rebaseApply, "next")),
      readCounter(join(rebaseApply, "last")),
    ]);
    return {
      kind: "rebase",
      label: applying
        ? t("workspaces.git.operation.applying")
        : gitOperationLabel("rebase", getMainLocale()),
      step: formatStep(current, total),
      canContinue: true,
      canAbort: true,
      command: applying ? "am" : "rebase",
    };
  }

  if (await pathExists(join(gitDir, "CHERRY_PICK_HEAD"))) {
    return {
      kind: "cherry-pick",
      label: gitOperationLabel("cherry-pick", getMainLocale()),
      canContinue: true,
      canAbort: true,
      command: "cherry-pick",
    };
  }

  if (await pathExists(join(gitDir, "REVERT_HEAD"))) {
    return {
      kind: "revert",
      label: gitOperationLabel("revert", getMainLocale()),
      canContinue: true,
      canAbort: true,
      command: "revert",
    };
  }

  if (await pathExists(join(gitDir, "MERGE_HEAD"))) {
    return {
      kind: "merge",
      label: gitOperationLabel("merge", getMainLocale()),
      canContinue: true,
      canAbort: true,
      command: "merge",
    };
  }

  if (await pathExists(join(gitDir, "BISECT_LOG"))) {
    return {
      kind: "bisect",
      label: gitOperationLabel("bisect", getMainLocale()),
      canContinue: false,
      canAbort: true,
      command: "bisect",
    };
  }

  return null;
}

/**
 * Git 工作区状态的短 TTL 缓存 + 并发去重。
 *
 * `readStatusDetail` 每次会执行 rev-parse 与 status 等 git 命令；文件树
 * （`readGitStatus`）与控制台同时刷新、或轮询与手动刷新重叠时很容易
 * 重复扫描同一工作区。写操作通过 `invalidateGitCaches` 立即失效。
 */
const DETAIL_CACHE_TTL_MS = 400;
const detailCache = new Map<
  string,
  { at: number; value: GitStatusDetail }
>();
const detailInflight = new Map<string, Promise<GitStatusDetail>>();
/** 缓存版本：失效时递增，旧读请求返回后不再把过期结果写回缓存 */
let gitCacheEpoch = 0;
const detailCwdVersions = new Map<string, number>();

function cacheVersionOf(cwd: string): string {
  return `${gitCacheEpoch}:${detailCwdVersions.get(cwd) ?? 0}`;
}

export function invalidateGitCaches(cwd?: string): void {
  if (cwd) {
    detailCache.delete(cwd);
    detailInflight.delete(cwd);
    detailCwdVersions.set(cwd, (detailCwdVersions.get(cwd) ?? 0) + 1);
    return;
  }
  detailCache.clear();
  detailInflight.clear();
  gitCacheEpoch += 1;
}

export async function readStatusDetail(cwd: string): Promise<GitStatusDetail> {
  if (!cwd) return emptyStatus(t("workspaces.git.errors.workspaceOutsideRepo"), "workspace-outside");
  const cached = detailCache.get(cwd);
  if (cached && Date.now() - cached.at < DETAIL_CACHE_TTL_MS) {
    return cached.value;
  }
  const pending = detailInflight.get(cwd);
  if (pending) return pending;

  const version = cacheVersionOf(cwd);
  const promise = computeStatusDetail(cwd)
    .then((value) => {
      // 计算期间被写操作失效过：结果可能已过期，只返回不写回缓存
      if (cacheVersionOf(cwd) === version) {
        detailCache.set(cwd, { at: Date.now(), value });
      }
      return value;
    })
    .finally(() => {
      if (detailInflight.get(cwd) === promise) detailInflight.delete(cwd);
    });
  detailInflight.set(cwd, promise);
  return promise;
}

function emptyRevParseStatus(result: { message: string }): GitStatusDetail {
  const notInstalled =
    result.message.includes("ENOENT") || result.message.includes("not found");
  return emptyStatus(
    t(
      notInstalled
        ? "workspaces.git.errors.notInstalled"
        : "workspaces.git.errors.notRepo",
    ),
    notInstalled ? "git-not-installed" : "not-repo",
  );
}

async function computeStatusDetail(cwd: string): Promise<GitStatusDetail> {
  // 一次 rev-parse 同时取仓库根目录与 git-dir，减少一次 git 进程启动
  const root = await runGit(cwd, [
    "rev-parse",
    "--show-toplevel",
    "--git-dir",
  ]);
  if (!root.ok) return emptyRevParseStatus(root);

  const lines = root.stdout
    .split(/\r?\n/)
    .filter((line) => line.length > 0);
  let repoRoot = "";
  let gitDir = "";
  if (lines.length === 2) {
    [repoRoot, gitDir] = lines;
  } else {
    // 仓库路径含换行等极端情况下按行切分会错位：退回独立调用（trim 保留内部换行）
    const [rootOnly, gitDirOnly] = await Promise.all([
      runGit(cwd, ["rev-parse", "--show-toplevel"]),
      runGit(cwd, ["rev-parse", "--git-dir"]),
    ]);
    if (!rootOnly.ok) return emptyRevParseStatus(rootOnly);
    repoRoot = rootOnly.stdout.trim();
    gitDir = gitDirOnly.ok ? gitDirOnly.stdout.trim() : "";
  }

  if (!repoRoot) return emptyStatus(t("workspaces.git.errors.cannotLocateRepo"));

  /*
   * Windows 下 cwd 可能是 8.3 短路径（如 YANGSL~1），而 git 返回的是长路径；
   * 直接用 relative 会把同一目录算成越界。两边都 realpath 后再比较。
   */
  const workspace = await resolveWorkspaceRoot(cwd, repoRoot);
  if (!workspace) {
    return emptyStatus(t("workspaces.git.errors.workspaceOutsideRepo"), "workspace-outside");
  }

  const resolvedGitDir = gitDir
    ? isAbsolute(gitDir)
      ? gitDir
      : resolve(cwd, gitDir)
    : undefined;

  const [status, operation] = await Promise.all([
    runGit(cwd, [
      "status",
      "--porcelain=v1",
      "-z",
      "--branch",
      "--untracked-files=all",
    ]),
    detectOperation(cwd, resolvedGitDir),
  ]);

  if (!status.ok) {
    return emptyStatus(status.stderr.trim() || t("workspaces.git.errors.statusReadFailed"));
  }

  const parsed = parsePorcelain(status.stdout, workspace.prefix);
  // 正常情况下从 `## ...` 分支头即可判断是否有提交；缺少该头时才退回 rev-parse
  const hasHead =
    parsed.hasHead ??
    (await runGit(cwd, ["rev-parse", "--verify", "HEAD"])).ok;
  return {
    available: true,
    repoRoot: workspace.realRoot,
    branch: parsed.branch,
    detached: parsed.detached,
    ahead: parsed.ahead,
    behind: parsed.behind,
    hasHead,
    inProgress: operation ? toInProgress(operation) : null,
    files: parsed.files,
  };
}

interface ParsedStatus {
  branch: string | null;
  detached: boolean;
  ahead: number;
  behind: number;
  /** 由 `## ...` 分支头推断是否已有提交；缺少分支头时为 null */
  hasHead: boolean | null;
  files: GitFileStatus[];
}

function parsePorcelain(raw: string, prefix: string): ParsedStatus {
  const records = raw.split("\0");
  const files: GitFileStatus[] = [];
  let branch: string | null = null;
  let detached = false;
  let ahead = 0;
  let behind = 0;
  let hasHead: boolean | null = null;

  for (let i = 0; i < records.length; i += 1) {
    const record = records[i];
    if (!record) continue;

    if (record.startsWith("## ")) {
      const header = record.slice(3);
      if (header.startsWith("HEAD (no branch)")) {
        hasHead = true;
        detached = true;
        branch = "HEAD";
      } else if (
        header.startsWith("No commits yet on ") ||
        header.startsWith("Initial commit on ")
      ) {
        // 空仓库（尚无任何提交）：porcelain v1 的 --branch 头没有 ahead/behind
        hasHead = false;
        const unbornPrefix = header.startsWith("No commits yet on ")
          ? "No commits yet on "
          : "Initial commit on ";
        branch =
          header.slice(unbornPrefix.length).split("...")[0].trim() || null;
      } else {
        hasHead = true;
        const branchPart = header.split("...")[0].trim();
        branch = branchPart || null;
        const aheadMatch = /ahead (\d+)/.exec(header);
        const behindMatch = /behind (\d+)/.exec(header);
        if (aheadMatch) ahead = Number(aheadMatch[1]);
        if (behindMatch) behind = Number(behindMatch[1]);
      }
      continue;
    }

    if (record.length < 4) continue;

    const indexChar = record[0];
    const worktreeChar = record[1];
    const repoPath = record.slice(3).replace(/\\/g, "/");
    if (!repoPath) continue;

    // 重命名 / 复制记录后面还跟一个原路径：留作丢弃 / 还原时一并处理
    let originalPath: string | undefined;
    if (indexChar === "R" || indexChar === "C") {
      const oldRepoPath = records[i + 1]?.replace(/\\/g, "/");
      i += 1;
      if (oldRepoPath) {
        originalPath = relativeToWorkspace(oldRepoPath, prefix) ?? undefined;
      }
    }

    const relativePath = relativeToWorkspace(repoPath, prefix);
    if (!relativePath) continue;

    if (indexChar === "?" && worktreeChar === "?") {
      files.push({
        relativePath,
        indexStatus: null,
        worktreeStatus: null,
        untracked: true,
        conflicted: false,
      });
      continue;
    }
    if (indexChar === "!" && worktreeChar === "!") continue;

    const conflicted =
      indexChar === "U" ||
      worktreeChar === "U" ||
      (indexChar === "A" && worktreeChar === "A") ||
      (indexChar === "D" && worktreeChar === "D");

    const indexStatus = mapStatusChar(indexChar);
    const worktreeStatus = mapStatusChar(worktreeChar);
    if (!indexStatus && !worktreeStatus && !conflicted) continue;

    files.push({
      relativePath,
      originalPath,
      indexStatus: conflicted ? null : indexStatus,
      worktreeStatus: conflicted ? null : worktreeStatus,
      untracked: false,
      conflicted,
    });
  }

  return { branch, detached, ahead, behind, hasHead, files };
}

function mapStatusChar(char: string): GitStatusKind | null {
  switch (char) {
    case "M":
      return "modified";
    case "A":
      return "added";
    case "D":
      return "deleted";
    case "R":
      return "renamed";
    case "C":
      return "copied";
    case "U":
      return "conflicted";
    case "T":
      return "changed";
    default:
      return null;
  }
}

/** 本地分支列表（当前分支带 current 标记） */
export async function listBranches(cwd: string): Promise<GitBranchInfo[]> {
  const result = await runGit(cwd, [
    "branch",
    "--format=%(refname:short)%09%(HEAD)%09%(upstream:short)",
  ]);
  if (!result.ok) return [];

  return result.stdout
    .split("\n")
    .map((line) => line.trimEnd())
    .filter(Boolean)
    .map((line) => {
      const [name, head, upstream] = line.split("\t");
      return {
        name: name ?? "",
        current: (head ?? "").trim() === "*",
        upstream: (upstream ?? "").trim() || null,
      };
    })
    .filter((branch) => Boolean(branch.name) && !branch.name.startsWith("("));
}

/** 最近提交历史；空仓库返回空数组 */
export async function readLog(
  cwd: string,
  limit = 20,
): Promise<GitCommitSummary[]> {
  const count = clamp(Math.round(limit), 1, 100);
  const result = await runGit(cwd, [
    "log",
    `-n${count}`,
    "--pretty=format:%H%x00%h%x00%an%x00%at%x00%s%x00%D%x1e",
  ]);
  if (!result.ok) return [];

  return result.stdout
    .split("\x1e")
    .map((record) => record.replace(/^\n+/, ""))
    .filter(Boolean)
    .map((record) => {
      const [hash, shortHash, author, at, subject, refs] =
        record.split("\x00");
      const timestamp = Number(at);
      return {
        hash: hash ?? "",
        shortHash: shortHash ?? "",
        author: author ?? "",
        date: Number.isFinite(timestamp) ? timestamp * 1000 : 0,
        subject: subject ?? "",
        refs: (refs ?? "")
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
      };
    })
    .filter((commit) => Boolean(commit.hash));
}

/**
 * 读取单个提交涉及的文件列表。
 *
 * - `--relative`：工作区可能是仓库子目录，路径统一相对工作区
 * - `--first-parent`：合并提交按与第一父提交的差异展示，否则合并提交会列出空清单
 * - `-z`：路径不转义，避免中文 / 空格文件名被加上引号
 */
export async function readCommitFiles(
  cwd: string,
  hash: string,
): Promise<GitCommitFile[]> {
  const target = hash.trim();
  // 只接受提交哈希：既防止非法输入，也避免被当成命令行参数
  if (!/^[0-9a-f]{4,64}$/i.test(target)) return [];

  const result = await runGit(cwd, [
    "show",
    "--no-color",
    "--no-ext-diff",
    "--format=",
    "--name-status",
    "-z",
    "--find-renames",
    "--first-parent",
    "--relative",
    target,
  ]);
  if (!result.ok) return [];

  const records = result.stdout.split("\0");
  const files: GitCommitFile[] = [];
  for (let i = 0; i < records.length; i += 1) {
    const token = records[i];
    if (!token) continue;

    const status = mapStatusChar(token[0]);
    if (!status) continue;

    let path = records[i + 1];
    i += 1;
    if (path === undefined) break;

    // 重命名 / 复制记录带两个路径：旧路径在前，新路径在后
    let oldPath: string | undefined;
    if (status === "renamed" || status === "copied") {
      oldPath = path;
      path = records[i + 1] ?? path;
      i += 1;
    }

    if (path) files.push({ path, oldPath, status });
  }

  return files;
}

/**
 * 读取某个提交内单个文件的 diff（最近提交展开后的文件预览）。
 *
 * 重命名 / 复制会同时带上旧路径：只给新路径时，Git 的 pathspec 可能把
 * 重命名拆成「删除 + 新增」，预览里就看不到相似度与旧文件名。
 */
export async function readCommitFileDiff(
  cwd: string,
  hash: string,
  relativePath: string,
  oldPath?: string,
): Promise<GitDiffResult> {
  const target = hash.trim();
  // 与 readCommitFiles 一致：只接受提交哈希，避免被当成命令行参数
  if (!/^[0-9a-f]{4,64}$/i.test(target)) {
    return {
      ok: false,
      diff: "",
      binary: false,
      truncated: false,
      error: t("workspaces.git.errors.invalidCommitHash"),
    };
  }

  let paths: string[];
  try {
    paths = [validatePath(cwd, relativePath)];
    if (oldPath) {
      const previous = validatePath(cwd, oldPath);
      if (previous !== paths[0]) paths.push(previous);
    }
  } catch (err) {
    return {
      ok: false,
      diff: "",
      binary: false,
      truncated: false,
      error: errorMessage(err),
    };
  }

  const result = await runGit(
    cwd,
    [
      "show",
      "--no-color",
      "--no-ext-diff",
      "--format=",
      "--find-renames",
      "--first-parent",
      "--relative",
      target,
      "--",
      ...paths,
    ],
    { timeoutMs: GIT_TIMEOUT_MS },
  );
  if (!result.ok) {
    return {
      ok: false,
      diff: "",
      binary: false,
      truncated: false,
      error: result.stderr.trim() || t("workspaces.git.errors.commitDiffReadFailed"),
    };
  }

  const diff = result.stdout;
  const binary =
    diff.includes("Binary files") || diff.includes("GIT binary patch");
  const truncated = diff.length > MAX_DIFF_CHARS;

  return {
    ok: true,
    diff: truncated
      ? `${diff.slice(0, MAX_DIFF_CHARS)}\n\n${t("workspaces.git.errors.diffTruncated")}`
      : diff,
    binary,
    truncated,
  };
}

/** 读取单个文件的 diff：staged=true 看暂存区，否则看工作区 */
export async function readDiff(
  cwd: string,
  relativePath: string,
  staged: boolean,
  originalPath?: string,
): Promise<GitDiffResult> {
  let normalizedPath: string;
  let normalizedOriginal: string | null = null;
  try {
    normalizedPath = validatePath(cwd, relativePath);
    // 重命名条目要同时限定旧路径，git 才能识别为 rename 而不是新文件
    normalizedOriginal =
      originalPath && originalPath.trim() && originalPath !== relativePath
        ? validatePath(cwd, originalPath)
        : null;
  } catch (err) {
    return {
      ok: false,
      diff: "",
      binary: false,
      truncated: false,
      error: errorMessage(err),
    };
  }

  const args = ["diff", "--no-color", "--relative"];
  if (staged) args.push("--cached");
  args.push(
    "--",
    ...(normalizedOriginal
      ? [normalizedOriginal, normalizedPath]
      : [normalizedPath]),
  );

  const result = await runGit(cwd, args);
  if (!result.ok) {
    return {
      ok: false,
      diff: "",
      binary: false,
      truncated: false,
      error: result.stderr.trim() || t("workspaces.git.errors.diffReadFailed"),
    };
  }

  const diff = result.stdout;
  const binary =
    diff.includes("Binary files") || diff.includes("GIT binary patch");
  const truncated = diff.length > MAX_DIFF_CHARS;

  return {
    ok: true,
    diff: truncated
      ? `${diff.slice(0, MAX_DIFF_CHARS)}\n\n${t("workspaces.git.errors.diffTruncated")}`
      : diff,
    binary,
    truncated,
  };
}

/**
 * 读取暂存区的完整 diff（限定在工作区范围内）。
 *
 * 供「自动生成提交信息」使用：不针对单个文件，也不在这里截断，
 * 由调用方按 prompt 预算决定保留多少内容。
 */
export async function readStagedDiff(cwd: string): Promise<GitDiffResult> {
  const result = await runGit(cwd, [
    "diff",
    "--cached",
    "--no-color",
    "--no-ext-diff",
    "--relative",
    "--",
    ".",
  ]);
  if (!result.ok) {
    return {
      ok: false,
      diff: "",
      binary: false,
      truncated: false,
      error: result.stderr.trim() || t("workspaces.git.errors.stagedDiffReadFailed"),
    };
  }

  const diff = result.stdout;
  return {
    ok: true,
    diff,
    binary: diff.includes("Binary files") || diff.includes("GIT binary patch"),
    truncated: false,
  };
}

/**
 * 放弃文件修改（不可恢复）。
 *
 * 按当前 Git 状态自动分流：
 * - 未跟踪 → `git clean -f`（删除文件）
 * - 新增 / 复制 → `git rm -f`（移出索引并删除）
 * - 重命名 → 恢复原路径 + 删除新路径
 * - 其它已跟踪文件 → `git restore --source=HEAD --staged --worktree`
 *
 * 调用方必须已经做过用户确认；冲突文件不在这里处理，避免把冲突标记抹掉。
 */
export async function discardPaths(
  cwd: string,
  paths: string[],
): Promise<GitOperationResult> {
  if (paths.length === 0) return { ok: true };

  let requested: string[];
  try {
    requested = [...new Set(paths.map((path) => validatePath(cwd, path)))];
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }

  const status = await readStatusDetail(cwd);
  if (!status.available) {
    return { ok: false, error: status.error ?? t("workspaces.git.errors.statusReadFailed") };
  }
  if (status.inProgress) {
    return {
      ok: false,
      error: t("workspaces.git.errors.discardInProgress"),
    };
  }

  const byPath = new Map(status.files.map((file) => [file.relativePath, file]));
  if (requested.some((path) => !byPath.has(path))) {
    return { ok: false, error: t("workspaces.git.errors.statusChanged") };
  }

  const tracked = new Set<string>();
  const removeAdded = new Set<string>();
  const cleanUntracked = new Set<string>();

  for (const path of requested) {
    const file = byPath.get(path)!;
    if (file.conflicted) {
      return {
        ok: false,
        error: t("workspaces.git.errors.fileConflicted", { path: file.relativePath }),
      };
    }
    if (file.untracked) {
      cleanUntracked.add(file.relativePath);
      continue;
    }
    if (file.indexStatus === "added" || file.indexStatus === "copied") {
      removeAdded.add(file.relativePath);
      continue;
    }
    if (file.indexStatus === "renamed") {
      if (!file.originalPath) {
        return {
          ok: false,
          error: t("workspaces.git.errors.renameOriginalMissing"),
        };
      }
      removeAdded.add(file.relativePath);
      try {
        tracked.add(validatePath(cwd, file.originalPath));
      } catch (err) {
        return { ok: false, error: errorMessage(err) };
      }
      continue;
    }
    tracked.add(file.relativePath);
  }

  const commands: string[][] = [];
  if (tracked.size > 0) {
    commands.push([
      "restore",
      "--source=HEAD",
      "--staged",
      "--worktree",
      "--",
      ...tracked,
    ]);
  }
  if (removeAdded.size > 0) {
    commands.push(["rm", "-f", "--", ...removeAdded]);
  }
  if (cleanUntracked.size > 0) {
    commands.push(["clean", "-f", "--", ...cleanUntracked]);
  }

  const outputs: string[] = [];
  for (const args of commands) {
    // 文件名可能包含 * ? [ ]，丢弃是破坏性操作，必须按字面路径处理
    // （runGit 默认带 GIT_LITERAL_PATHSPECS=1）
    const result = await runGit(cwd, args, { timeoutMs: GIT_TIMEOUT_MS });
    const output = `${result.stdout}${result.stderr}`.trim();
    if (output) outputs.push(output);
    if (!result.ok) {
      return {
        ok: false,
        error:
          result.stderr.trim() || result.stdout.trim() || t("workspaces.git.errors.discardFailed"),
        output: outputs.filter(Boolean).join("\n") || undefined,
      };
    }
  }

  return {
    ok: true,
    output: outputs.filter(Boolean).join("\n") || undefined,
  };
}

/** 暂存文件（含删除 / 重命名） */
export async function stagePaths(
  cwd: string,
  paths: string[],
): Promise<GitOperationResult> {
  return runPathOperation(cwd, paths, (safePaths) => [
    "add",
    "-A",
    "--",
    ...safePaths,
  ]);
}

/** 取消暂存；空仓库没有 HEAD，用 git rm --cached */
export async function unstagePaths(
  cwd: string,
  paths: string[],
  originalPaths: string[] = [],
): Promise<GitOperationResult> {
  /*
   * 已暂存的重命名（R old -> new）在索引里同时涉及新旧两个路径：
   * 只 reset 新路径会残留 `D old` 的暂存删除。把旧路径一并传进来复位。
   */
  const allPaths = [...new Set([...paths, ...originalPaths])];
  const head = await runGit(cwd, ["rev-parse", "--verify", "HEAD"]);
  return runPathOperation(cwd, allPaths, (safePaths) =>
    head.ok
      ? ["reset", "HEAD", "--", ...safePaths]
      : ["rm", "--cached", "-r", "--", ...safePaths],
  );
}

async function runPathOperation(
  cwd: string,
  paths: string[],
  buildArgs: (safePaths: string[]) => string[],
): Promise<GitOperationResult> {
  let safePaths: string[];
  try {
    safePaths = [...new Set(paths.map((path) => validatePath(cwd, path)))];
  } catch (err) {
    return {
      ok: false,
      error: errorMessage(err),
    };
  }
  if (safePaths.length === 0) return { ok: true };

  const result = await runGit(cwd, buildArgs(safePaths));
  return {
    ok: result.ok,
    error: result.ok ? undefined : result.stderr.trim() || t("workspaces.git.errors.operationFailed"),
    output: `${result.stdout}${result.stderr}`.trim() || undefined,
  };
}

/** 提交已暂存内容 */
export async function commitChanges(
  cwd: string,
  message: string,
): Promise<GitOperationResult> {
  const trimmed = message.trim();
  if (!trimmed) return { ok: false, error: t("workspaces.git.errors.commitMessageEmpty") };

  const result = await runGit(cwd, ["commit", "-m", trimmed]);
  if (result.ok) {
    return { ok: true, output: result.stdout.trim() || undefined };
  }
  return {
    ok: false,
    error:
      result.stderr.trim() ||
      result.stdout.trim() ||
      t("workspaces.git.errors.commitFailed"),
    output: `${result.stdout}${result.stderr}`.trim() || undefined,
  };
}

// ============================================================================
// 远端操作
// ============================================================================

/** 当前分支的 upstream（如 origin/main）；没有跟踪分支时返回 null */
async function readUpstream(cwd: string): Promise<string | null> {
  const result = await runGit(cwd, [
    "rev-parse",
    "--abbrev-ref",
    "--symbolic-full-name",
    "@{u}",
  ]);
  if (!result.ok) return null;
  const upstream = result.stdout.trim();
  return upstream && upstream !== "@{u}" ? upstream : null;
}

/** 推送当前分支；首次推送时自动建立 upstream 跟踪（优先 origin） */
export async function pushBranch(
  cwd: string,
  branch: string,
): Promise<GitOperationResult> {
  if (branch === "HEAD") {
    return { ok: false, error: t("workspaces.git.errors.detachedPush") };
  }
  try {
    validateBranch(branch);
  } catch (err) {
    return {
      ok: false,
      error: errorMessage(err),
    };
  }

  if (await readUpstream(cwd)) {
    return runGitOperation(
      cwd,
      ["push"],
      t("workspaces.git.errors.pushFailed"),
      GIT_REMOTE_TIMEOUT_MS,
    );
  }

  const remotes = await runGit(cwd, ["remote"]);
  if (!remotes.ok) {
    return {
      ok: false,
      error: remotes.stderr.trim() || t("workspaces.git.errors.remoteListReadFailed"),
    };
  }
  const names = remotes.stdout
    .split("\n")
    .map((name) => name.trim())
    .filter(Boolean);
  if (names.length === 0) {
    return { ok: false, error: t("workspaces.git.errors.noRemote") };
  }

  const remote = names.includes("origin") ? "origin" : names[0];
  try {
    validateRemote(remote);
  } catch (err) {
    return {
      ok: false,
      error: errorMessage(err),
    };
  }

  return runGitOperation(
    cwd,
    ["push", "-u", remote, branch],
    t("workspaces.git.errors.pushFailed"),
    GIT_REMOTE_TIMEOUT_MS,
  );
}

/** 拉取当前分支：只允许 fast-forward，避免自动产生合并提交 */
export async function pullBranch(cwd: string): Promise<GitOperationResult> {
  if (!(await readUpstream(cwd))) {
    return {
      ok: false,
      error: t("workspaces.git.errors.noUpstream"),
    };
  }
  return runGitOperation(
    cwd,
    ["pull", "--ff-only"],
    t("workspaces.git.errors.pullFailed"),
    GIT_REMOTE_TIMEOUT_MS,
  );
}

/** 继续进行中的 merge / rebase / cherry-pick / revert / am */
export async function continueOperation(
  cwd: string,
): Promise<GitOperationResult> {
  const operation = await detectOperation(cwd);
  if (!operation) {
    return { ok: false, error: t("workspaces.git.errors.noOperationInProgress") };
  }
  if (!operation.canContinue) {
    return {
      ok: false,
      error: t("workspaces.git.errors.bisectNoContinue"),
    };
  }

  return runGitOperation(
    cwd,
    [operation.command, "--continue"],
    t("workspaces.git.errors.continueFailed"),
    GIT_TIMEOUT_MS,
    { GIT_EDITOR: "true", GIT_SEQUENCE_EDITOR: "true" },
  );
}

/** 中止进行中的 merge / rebase / cherry-pick / revert / bisect */
export async function abortOperation(cwd: string): Promise<GitOperationResult> {
  const operation = await detectOperation(cwd);
  if (!operation) {
    return { ok: false, error: t("workspaces.git.errors.noOperationInProgress") };
  }

  return runGitOperation(
    cwd,
    operation.command === "bisect"
      ? ["bisect", "reset"]
      : [operation.command, "--abort"],
    t("workspaces.git.errors.abortFailed"),
  );
}

/** 切换分支 */
export async function checkoutBranch(
  cwd: string,
  branch: string,
): Promise<GitOperationResult> {
  try {
    validateBranch(branch);
  } catch (err) {
    return {
      ok: false,
      error: errorMessage(err),
    };
  }

  const result = await runGit(cwd, ["checkout", branch]);
  return {
    ok: result.ok,
    error: result.ok
      ? undefined
      : result.stderr.trim() || t("workspaces.git.errors.checkoutFailed"),
  };
}

/** 创建并切换到新分支 */
export async function createBranch(
  cwd: string,
  name: string,
): Promise<GitOperationResult> {
  try {
    validateBranch(name);
  } catch (err) {
    return {
      ok: false,
      error: errorMessage(err),
    };
  }

  const result = await runGit(cwd, ["checkout", "-b", name.trim()]);
  return {
    ok: result.ok,
    error: result.ok
      ? undefined
      : result.stderr.trim() || t("workspaces.git.errors.createBranchFailed"),
  };
}

/** 初始化 Git 仓库 */
export async function initRepository(cwd: string): Promise<GitOperationResult> {
  const result = await runGit(cwd, ["init"]);
  return {
    ok: result.ok,
    error: result.ok
      ? undefined
      : result.stderr.trim() || t("workspaces.git.errors.initFailed"),
  };
}

// ============================================================================
// 参数校验
// ============================================================================

/** 文件路径必须相对工作区且不能越界；不要求文件存在（删除的文件也要能操作） */
function validatePath(root: string, relativePath: string): string {
  const normalized = relativePath.replace(/\\/g, "/").trim();
  if (!normalized || normalized.includes("\0")) {
    throw new Error(t("workspaces.git.errors.invalidPath"));
  }
  if (normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized)) {
    throw new Error(t("workspaces.git.errors.pathMustBeRelative"));
  }
  // 拒绝 pathspec 魔法前缀（`:...`）：路径只应指向工作区内具体文件
  if (normalized.startsWith(":")) {
    throw new Error(t("workspaces.git.errors.invalidPath"));
  }

  const target = resolve(root, normalized);
  if (!isInside(resolve(root), target)) {
    throw new Error(t("workspaces.git.errors.pathOutsideWorkspace"));
  }
  return normalized;
}

/** 执行不涉及具体文件的 Git 命令，统一整理成功输出与失败信息 */
async function runGitOperation(
  cwd: string,
  args: string[],
  fallbackError: string,
  timeoutMs = GIT_TIMEOUT_MS,
  extraEnv?: NodeJS.ProcessEnv,
): Promise<GitOperationResult> {
  const result = await runGit(cwd, args, { timeoutMs, extraEnv });
  const output = `${result.stdout}${result.stderr}`.trim();
  if (result.ok) return { ok: true, output: output || undefined };
  return {
    ok: false,
    error: result.stderr.trim() || result.stdout.trim() || fallbackError,
    output: output || undefined,
  };
}

/** 远端名来自 git remote，仍按引用规则再校验一次，避免被当成命令行参数 */
function validateRemote(remote: string): string {
  const name = remote.trim();
  if (
    !name ||
    name.startsWith("-") ||
    name.includes("..") ||
    /[\s~^:?*\[\]\\]/.test(name) ||
    name.includes("\0")
  ) {
    throw new Error(t("workspaces.git.errors.invalidRemote"));
  }
  return name;
}

/** 分支名不做复杂推断，但拦住明显的命令行注入与非法字符 */
function validateBranch(branch: string): string {
  const name = branch.trim();
  if (!name) throw new Error(t("workspaces.git.errors.branchNameEmpty"));
  if (
    name.startsWith("-") ||
    name.endsWith("/") ||
    name.includes("..") ||
    name.includes("//") ||
    name.endsWith(".lock") ||
    /[\s~^:?*\[\]\\]/.test(name) ||
    name.includes("\0")
  ) {
    throw new Error(t("workspaces.git.errors.branchNameInvalid"));
  }
  return name;
}
