/**
 * 版本探测 —— 各 provider 的 detect() 共用
 *
 * 与 transport 的执行器共用同一套「参数数组 + 平台适配」：
 * Windows 上经 cmd.exe 解析 npm 全局安装的 .cmd 入口，其余平台直接 execFile。
 * provider 只传可执行文件名与参数，不拼命令行字符串 —— 避免引号拼接风险。
 *
 * 用异步执行器：detect 在应用启动时批量调用，不能阻塞主进程。
 *
 * 超时与重试：应用启动瞬间可能同时有多个探测（开发期 StrictMode 双挂载、
 * 页面自动检测），再加冷启动本身较慢（Electron 形态的 CLI 尤甚），单次
 * 10 秒超时容易被误判成「未安装」。这里给足单次时限，且超时类瞬时失败
 * 重试一次；「命令不存在」这类快速失败直接判定未安装，不浪费时间。
 */

import type { AgentStatus } from "../../shared/contracts/agent";
import { execCli } from "./transport";

const DETECT_TIMEOUT_MS = 20_000;
const DETECT_RETRY_DELAY_MS = 600;
const MAX_ATTEMPTS = 2;

/** execFile 的超时 kill（killed / SIGTERM / ETIMEDOUT）视为瞬时失败，可重试 */
function isTimeoutFailure(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const info = err as { killed?: boolean; signal?: string; code?: string };
  return (
    info.killed === true ||
    info.signal === "SIGTERM" ||
    info.code === "ETIMEDOUT"
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 执行 `<bin> --version` 并解析版本号；命令失败即视为未安装 */
export async function probeVersion(
  bin: string,
  args: readonly string[] = ["--version"],
): Promise<AgentStatus> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const stdout = await execCli([bin, ...args], DETECT_TIMEOUT_MS);
      return { installed: true, version: parseVersion(stdout) };
    } catch (err) {
      if (attempt < MAX_ATTEMPTS && isTimeoutFailure(err)) {
        await delay(DETECT_RETRY_DELAY_MS);
        continue;
      }
      return { installed: false };
    }
  }
  return { installed: false };
}

/** 从命令输出中提取版本号 */
function parseVersion(output: string): string | undefined {
  const match = output.match(/v?(\d+\.\d+\.\d+(?:[.-][A-Za-z0-9]+)?)/);
  return match?.[1] ?? (output.trim() || undefined);
}
