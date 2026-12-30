/**
 * node-pty 安全加载
 *
 * 原生模块携带平台二进制，静态 import 失败会让主进程在启动阶段直接崩溃；
 * 改为动态 import + try/catch 捕获，加载失败只在真正打开终端时报错给用户，
 * 不影响应用启动与其他功能。
 */

import type * as pty from "node-pty";
import { errorMessage } from "../shared/error";

type NodePtyModule = typeof pty;

let mod: NodePtyModule | null = null;
let loadError: unknown = null;

try {
  const imported = (await import("node-pty")) as unknown as {
    default?: NodePtyModule;
  } & NodePtyModule;
  const candidate = imported.default ?? imported;
  if (!candidate || typeof candidate.spawn !== "function") {
    throw new Error("node-pty 模块导出无效");
  }
  mod = candidate;
} catch (err) {
  loadError = err;
}

export function loadNodePty(): NodePtyModule {
  if (!mod) {
    throw new Error(`加载 node-pty 失败：${errorMessage(loadError)}`);
  }
  return mod;
}
