/**
 * 一次性子进程登记表
 *
 * 提交信息、会话标题、周报生成、安装 / 升级等命令不属于 Agent 会话，
 * 由 provider 在模块内部直接拉起（completeOnce / runCommand），
 * AgentService 的运行表看不见它们。这里统一登记，应用退出时一次性终止，
 * 避免 Electron 退出后这些 CLI / npm 进程继续在后台运行。
 */

import type { Transport } from "./transport";

const tracked = new Set<Transport>();

/** 登记一个一次性子进程；返回注销函数（正常退出 / 收尾时调用） */
export function trackChildProcess(transport: Transport): () => void {
  tracked.add(transport);
  return () => {
    tracked.delete(transport);
  };
}

/** 应用退出时终止所有登记的子进程（kill 在 Windows 上会终止整棵进程树） */
export function shutdownAllChildProcesses(): void {
  const targets = [...tracked];
  tracked.clear();
  for (const transport of targets) {
    try {
      transport.kill();
    } catch {
      // 进程可能已退出
    }
  }
}
