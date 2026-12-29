/**
 * Claude CLI 版本能力探测
 *
 * 适配层按 claude 2.1.316 的开关集编写，旧版 CLI（如 2.1.234）不认识
 * 新开关：一旦传了未知选项，CLI 在参数解析阶段就报 unknown option 直接退出。
 *
 * 不能用 --help 判断：部分开关是隐藏选项（如 --permission-prompt-tool），
 * 帮助文本里没有但 CLI 照样认。这里用 `claude <开关...> mcp` 的真实调用做
 * 参数解析校验：未知选项在解析阶段即报错退出，已知选项则进入 mcp 子命令
 * 的帮助输出，全程不触达模型、不发 LLM 请求。
 */

import { spawnChild } from "../transport";

const BIN = "claude";
const PROBE_TIMEOUT_MS = 10_000;

const supportsCache = new Map<string, Promise<boolean>>();

/**
 * 当前安装的 CLI 是否接受某个开关（带值形态，如 ["--system-prompt-snapshot", "off"]）。
 * 结果按开关缓存（同一进程内只探测一次），探测失败 / 超时按不支持处理。
 */
export function claudeSupportsOption(option: readonly string[]): Promise<boolean> {
  const key = option.join("\u0000");
  let pending = supportsCache.get(key);
  if (!pending) {
    pending = probeOption(option);
    supportsCache.set(key, pending);
  }
  return pending;
}

function probeOption(option: readonly string[]): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let output = "";
    let settled = false;
    let timer: NodeJS.Timeout | null = null;

    const finish = (supported: boolean) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(supported);
    };

    const transport = spawnChild(
      [BIN, ...option, "mcp"],
      process.cwd(),
      undefined,
      {
        onData: (chunk) => {
          output += chunk;
        },
        onStderr: (chunk) => {
          output += chunk;
        },
        onExit: () => finish(!/unknown option/i.test(output)),
      },
    );
    timer = setTimeout(() => {
      // 超时按不支持处理：少传一个开关只会退化（群聊换人时不刷新系统提示词快照），
      // 传了未知开关则整轮运行直接失败
      transport.kill();
      finish(false);
    }, PROBE_TIMEOUT_MS);
  });
}
