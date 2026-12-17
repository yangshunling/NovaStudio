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

import { KEY_PREFIX_TREE_EXPANSION, readSet, writeSet } from "../storage";

export type TreeExpansionSource = "workspace-panel" | "files-tab";

function storageKey(projectId: string, source: TreeExpansionSource): string {
  return `${KEY_PREFIX_TREE_EXPANSION}${source}:${projectId}`;
}

export function readExpandedPaths(
  projectId: string,
  source: TreeExpansionSource = "workspace-panel",
): Set<string> {
  if (!projectId) return new Set();
  return readSet<string>(storageKey(projectId, source));
}

export function writeExpandedPaths(
  projectId: string,
  paths: Set<string>,
  source: TreeExpansionSource = "workspace-panel",
): void {
  if (!projectId) return;
  writeSet<string>(storageKey(projectId, source), paths);
}
