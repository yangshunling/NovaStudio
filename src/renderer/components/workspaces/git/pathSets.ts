/**
 * Git 面板里勾选集合与路径展示的小工具。
 */

/**
 * 勾选集合的不可变增删。
 *
 * 勾选只表示「选中」，不立即执行 Git 操作；集合内容没变化时返回原引用，
 * 避免状态刷新时触发多余渲染。
 */
export function togglePath(set: Set<string>, path: string): Set<string> {
  const next = new Set(set);
  if (next.has(path)) next.delete(path);
  else next.add(path);
  return next;
}

/** 分组全选：已全选则清空，否则补齐（保留其它分组的勾选） */
export function togglePaths(set: Set<string>, paths: string[]): Set<string> {
  const allPicked = paths.length > 0 && paths.every((path) => set.has(path));
  const next = new Set(set);
  for (const path of paths) {
    if (allPicked) next.delete(path);
    else next.add(path);
  }
  return next;
}

export function dropPaths(set: Set<string>, paths: string[]): Set<string> {
  const next = new Set(set);
  for (const path of paths) next.delete(path);
  return next;
}

/** 操作完成后清掉已经不存在的文件勾选 */
export function intersectPaths(
  set: Set<string>,
  present: Set<string>,
): Set<string> {
  let changed = false;
  const next = new Set<string>();
  for (const path of set) {
    if (present.has(path)) next.add(path);
    else changed = true;
  }
  return changed ? next : set;
}

/** 冲突组没有勾选语义；复用同一个空集合，避免每次渲染新建 */
export const NO_PICKS: ReadonlySet<string> = new Set<string>();

export function parentPath(relativePath: string): string {
  const index = relativePath.lastIndexOf("/");
  return index >= 0 ? relativePath.slice(0, index) : "";
}
