/**
 * Git 命令执行的公共底层
 *
 * 所有命令都通过 execFile 以参数数组执行，不经过 shell，避免路径 / 分支名
 * 被解释成命令；统一处理 Windows 隐藏窗口、输出缓冲上限、环境变量与
 * 工作区相对路径计算，供 status.ts / detail.ts 共用。
 */

import { execFile } from "node:child_process";
import { realpath } from "node:fs/promises";
import { relative } from "node:path";

/** 普通 Git 命令默认超时 */
export const GIT_DEFAULT_TIMEOUT_MS = 20_000;
/** 推送 / 拉取 / 获取要等网络，超时放宽 */
export const GIT_REMOTE_TIMEOUT_MS = 120_000;
/** 大仓库 status / diff / show 输出可能很大 */
export const GIT_MAX_BUFFER = 64 * 1024 * 1024;

export interface GitRunOptions {
  timeoutMs?: number;
  maxBuffer?: number;
  extraEnv?: NodeJS.ProcessEnv;
}

export interface GitRunResult {
  ok: boolean;
  code: number;
  stdout: string;
  stderr: string;
  message: string;
}

export function runGit(
  cwd: string,
  args: string[],
  options: GitRunOptions = {},
): Promise<GitRunResult> {
  const {
    timeoutMs = GIT_DEFAULT_TIMEOUT_MS,
    maxBuffer = GIT_MAX_BUFFER,
    extraEnv,
  } = options;
  return new Promise((resolveRun) => {
    execFile(
      "git",
      ["-C", cwd, ...args],
      {
        encoding: "utf8",
        windowsHide: true,
        timeout: timeoutMs,
        maxBuffer,
        /*
         * 所有用户提供的路径一律按字面量解释，禁止 git 把 `:(top)xxx`、
         * 通配符等当作 pathspec 魔法（否则可能突破工作区目录边界）。
         */
        env: {
          ...process.env,
          GIT_LITERAL_PATHSPECS: "1",
          ...extraEnv,
        },
      },
      (error, stdout, stderr) => {
        const code =
          error && typeof (error as NodeJS.ErrnoException).code === "number"
            ? Number((error as NodeJS.ErrnoException).code)
            : error
              ? 1
              : 0;
        resolveRun({
          ok: !error,
          code,
          stdout: String(stdout ?? ""),
          stderr: String(stderr ?? ""),
          message: error instanceof Error ? error.message : "",
        });
      },
    );
  });
}

export interface WorkspaceRoot {
  /** 解析真实路径后的仓库根目录 */
  realRoot: string;
  /** 工作区相对仓库根目录的 POSIX 前缀；工作区就是仓库根时为空字符串 */
  prefix: string;
}

/**
 * 把 git 返回的仓库根目录与 cwd 统一成真实路径后计算工作区前缀。
 *
 * Windows 下 cwd 可能是 8.3 短路径（如 YANGSL~1），而 git 返回的是长路径；
 * 直接用 relative 会把同一目录算成越界。两边都 realpath 后再比较。
 * 工作区不在仓库内时返回 null。
 */
export async function resolveWorkspaceRoot(
  cwd: string,
  repoRoot: string,
): Promise<WorkspaceRoot | null> {
  let realRoot = repoRoot;
  let realCwd = cwd;
  try {
    [realRoot, realCwd] = await Promise.all([
      realpath(repoRoot),
      realpath(cwd),
    ]);
  } catch {
    // 路径不可解析时保留原值，后续校验仍会拦住真正的越界
  }

  const prefix = relative(realRoot, realCwd)
    .replace(/\\/g, "/")
    .replace(/\/+$/, "");
  if (prefix === ".." || prefix.startsWith("../")) return null;
  return { realRoot, prefix };
}

/** 把仓库根目录下的路径转换为相对工作区的路径；不在工作区内时返回 null */
export function relativeToWorkspace(
  repoPath: string,
  prefix: string,
): string | null {
  const normalizedPrefix = prefix.replace(/\/+$/, "");
  if (!normalizedPrefix) return repoPath;
  if (repoPath === normalizedPrefix) return null;
  if (!repoPath.startsWith(`${normalizedPrefix}/`)) return null;
  return repoPath.slice(normalizedPrefix.length + 1);
}
