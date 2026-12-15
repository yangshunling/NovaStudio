/**
 * 递归目录遍历
 *
 * 技能 / 知识库的扫描都需要「限深度、限数量、跳过噪音目录、可选跟随
 * 符号链接」这一套相同的骨架。这里只负责遍历与边界保护，收集什么、
 * 如何统计由调用方在 visit 里决定。
 *
 * 两种上限分别对应现有语义：
 * - maxFiles：真正访问到的文件数（知识库统计、技能文件统计）；
 * - maxEntries：访问到的条目总数（含目录，技能文件树列表）。
 *
 * 达到任一上限后整次遍历停止，不会继续扫描剩余分支。
 */

import { readdir, stat } from "fs/promises";
import { join } from "path";

export interface WalkEntry {
  name: string;
  fullPath: string;
  /** 相对 root 的路径，统一使用 `/` */
  relativePath: string;
  isDirectory: boolean;
  isSymbolicLink: boolean;
  /** 相对 root 的层级：root 的直接子项为 0 */
  depth: number;
}

export interface WalkOptions {
  /** 最大层级；root 直接子项为 0。默认 12 */
  maxDepth?: number;
  /** 最多访问多少个文件 */
  maxFiles?: number;
  /** 最多访问多少个条目（含目录） */
  maxEntries?: number;
  /** 是否跟随符号链接 / junction；目录链接只按深度上限防环 */
  followSymlinks?: boolean;
  /** 返回 false 时跳过该项；目录被跳过时不会递归 */
  filter?: (name: string) => boolean;
}

export async function walkDirectory(
  root: string,
  options: WalkOptions,
  visit: (entry: WalkEntry) => void | Promise<void>,
): Promise<void> {
  const maxDepth = options.maxDepth ?? 12;
  const maxFiles = options.maxFiles ?? Infinity;
  const maxEntries = options.maxEntries ?? Infinity;
  const followSymlinks = options.followSymlinks ?? false;

  let files = 0;
  let entries = 0;

  const walk = async (
    dir: string,
    prefix: string,
    depth: number,
  ): Promise<void> => {
    if (depth > maxDepth) return;

    let children;
    try {
      children = await readdir(dir, { withFileTypes: true });
    } catch {
      // 目录被删除 / 无权限：跳过这一层
      return;
    }

    for (const child of children) {
      if (files >= maxFiles || entries >= maxEntries) return;
      if (options.filter && !options.filter(child.name)) continue;

      const fullPath = join(dir, child.name);
      // 相对路径按树内位置拼接：符号链接指向 root 之外时也不会跳出树
      const relativePath = prefix ? `${prefix}/${child.name}` : child.name;
      const isSymbolicLink = child.isSymbolicLink();
      let isDirectory = child.isDirectory();

      if (isSymbolicLink) {
        if (!followSymlinks) continue;
        try {
          isDirectory = (await stat(fullPath)).isDirectory();
        } catch {
          continue;
        }
      } else if (!isDirectory && !child.isFile()) {
        // 管道 / 设备文件等：不进入文件列表
        continue;
      }

      entries += 1;
      if (!isDirectory) files += 1;

      await visit({
        name: child.name,
        fullPath,
        relativePath,
        isDirectory,
        isSymbolicLink,
        depth,
      });

      if (isDirectory) await walk(fullPath, relativePath, depth + 1);
    }
  };

  await walk(root, "", 0);
}
