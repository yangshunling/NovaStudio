/**
 * 文件系统小工具
 */

import {
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "fs";
import { chmod, mkdir, open, rename, rm, stat, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { dirname, join } from "path";
import { normalizeNewlines } from "../../shared/text";
import { errorMessage } from "../../shared/error";

/** cp 过滤：不复制 VCS 元数据与系统垃圾文件 */
export function copyFilter(source: string): boolean {
  const name = source.split(/[\\/]/).pop() ?? source;
  return name !== ".git" && name !== ".DS_Store";
}

/**
 * 启动时清理上一次进程遗留的临时目录。
 *
 * 只按前缀匹配，避免动到其它应用的临时文件；被占用的目录留给下次启动。
 */
export function purgeStaleTempDirs(prefix: string): void {
  let entries: string[];
  try {
    entries = readdirSync(tmpdir());
  } catch {
    return;
  }
  for (const name of entries) {
    if (!name.startsWith(prefix)) continue;
    try {
      rmSync(join(tmpdir(), name), { recursive: true, force: true });
    } catch {
      // 文件仍被占用：保留，下次启动再清
    }
  }
}

interface TextFileSnapshot {
  /** 文本内容（行尾统一为 \n）；二进制文件为空串 */
  content: string;
  size: number;
  updatedAt: number;
  /** 文件超过读取上限，content 只是前 limit 字节 */
  truncated: boolean;
  /** 前 8KB 出现 NUL，视为二进制 */
  binary: boolean;
}

let tempCounter = 0;

/** 同目录临时文件：唯一后缀避免并发写互相覆盖 */
function tempPath(path: string): string {
  tempCounter += 1;
  return `${path}.nova-tmp-${process.pid}-${tempCounter}`;
}

/** 原子写文本文件：临时文件 + rename，进程崩溃不会留下半截内容 */
export function writeFileAtomicSync(path: string, content: string): void {
  const temp = tempPath(path);
  try {
    writeFileSync(temp, content, "utf8");
    renameSync(temp, path);
  } catch (err) {
    try {
      rmSync(temp, { force: true });
    } catch {
      // 清理临时文件失败不掩盖原始错误
    }
    throw err;
  }
}

/** 原子写文本文件的异步版本 */
export async function writeFileAtomic(
  path: string,
  content: string,
): Promise<void> {
  await writeFileAtomicBytes(path, Buffer.from(content, "utf8"));
}

/**
 * 原子写 JSON 文件：父目录自动创建，统一两空格缩进与末尾换行。
 * 主进程写配置 / 运行时元信息都走这里，避免各处手拼 JSON.stringify。
 */
export function writeJsonFileAtomicSync(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileAtomicSync(path, jsonText(value));
}

/** 非原子写 JSON：仅用于运行时派生文件（可随时重建，不需要防半截写入） */
export async function writeJsonFile(
  path: string,
  value: unknown,
): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, jsonText(value), "utf8");
}

/** 统一的 JSON 文本形态：两空格缩进 + 末尾换行 */
function jsonText(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** 原子写字节：需要保留原文件编码（如 UTF-16）时使用 */
export async function writeFileAtomicBytes(
  path: string,
  data: Uint8Array,
): Promise<void> {
  const temp = tempPath(path);
  try {
    await writeFile(temp, data);
    // 保留原文件权限：编辑工作区里的脚本时不能丢掉可执行位。
    // Windows 下 chmod 基本无副作用，失败不影响保存。
    const existing = await stat(path).catch(() => null);
    if (existing) await chmod(temp, existing.mode).catch(() => {});
    await rename(temp, path);
  } catch (err) {
    await rm(temp, { force: true }).catch(() => {});
    throw err;
  }
}

/** 写入文本文件；超过 maxBytes 时直接拒绝，错误文案由调用方决定 */
export async function writeTextFileLimited(
  path: string,
  content: string,
  maxBytes: number,
  tooLargeMessage: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (Buffer.byteLength(content, "utf8") > maxBytes) {
    return { ok: false, error: tooLargeMessage };
  }
  try {
    await writeFileAtomic(path, content);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/**
 * 读取文本文件，最多读 limit 字节。
 *
 * - 只读前 limit 字节，避免大文件把主进程内存拖垮；
 * - 行尾统一为 \n：`<textarea>` 会把 CRLF 归一化成 LF，不统一的话
 *   编辑器会把「改回原样」误判成仍有改动；
 * - 简单二进制探测：前 8KB 出现 NUL 即视为不可编辑。
 */
export async function readTextFileLimited(
  path: string,
  limit: number,
): Promise<TextFileSnapshot | null> {
  let info;
  try {
    info = await stat(path);
  } catch {
    return null;
  }
  if (!info.isFile()) return null;

  try {
    const length = Math.min(info.size, limit);
    const handle = await open(path, "r");
    try {
      /*
       * read 允许只返回部分字节（网络盘、文件被截短、并发写入等）。
       * 必须循环读到 EOF，否则 buffer 尾部会保留 0 填充：小文件会被
       * 误判成二进制，大文件正文末尾会混入 NUL。
       */
      const buffer = Buffer.alloc(length);
      let offset = 0;
      while (offset < length) {
        const { bytesRead } = await handle.read(
          buffer,
          offset,
          length - offset,
          offset,
        );
        if (bytesRead === 0) break;
        offset += bytesRead;
      }
      const data = buffer.subarray(0, offset);
      const binary = data.subarray(0, 8192).includes(0);
      return {
        content: binary ? "" : normalizeNewlines(data.toString("utf8")),
        size: info.size,
        updatedAt: info.mtimeMs,
        truncated: info.size > limit,
        binary,
      };
    } finally {
      await handle.close();
    }
  } catch {
    return null;
  }
}
