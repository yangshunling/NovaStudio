/**
 * 文件树展开状态（按工作区 + 入口来源）
 *
 * 展开状态原本只存在组件 state 里，渲染进程一旦重载（开发模式的 Vite
 * 热更新 / Fast Refresh、切换视图导致的重新挂载）就会全部折叠。
 * 这里用 localStorage 记住每个工作区展开过的目录：
 *   - 页面重载 / 应用重启：恢复上次的目录现场；
 *   - 会话页右侧面板与工作区页文件树各自使用独立的来源 key，
 *     避免两棵树互相覆盖对方的展开状态。
 *
 * 只存相对路径；恢复时读取失败的目录会从集合里移除，不留「展开但空白」的行。
 */

import { parseJsonSafe } from "@shared/json";

export type TreeExpansionSource = "workspace-panel" | "files-tab";

const KEY_PREFIX = "nova:tree-expanded:";

function storageKey(projectId: string, source: TreeExpansionSource): string {
  return `${KEY_PREFIX}${source}:${projectId}`;
}

export function readExpandedPaths(
  projectId: string,
  source: TreeExpansionSource = "workspace-panel",
): Set<string> {
  if (!projectId) return new Set();
  try {
    const raw = localStorage.getItem(storageKey(projectId, source));
    if (!raw) return new Set();
    const parsed = parseJsonSafe<unknown>(raw, null);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === "string"));
  } catch {
    return new Set();
  }
}

export function writeExpandedPaths(
  projectId: string,
  paths: Set<string>,
  source: TreeExpansionSource = "workspace-panel",
): void {
  if (!projectId) return;
  try {
    localStorage.setItem(
      storageKey(projectId, source),
      JSON.stringify([...paths]),
    );
  } catch {
    // 存储不可用（隐私模式 / 配额）：只影响重载后的恢复，不影响当前交互
  }
}
