/**
 * dsh 会话日志定位与清理
 *
 * 目录规则与 @deepseek-ai/dsh-session-persistence-jsonl 的 format.ts 对齐：
 *   <DSH_HOME>/sessions/<projectKey(cwd)>/<encodeSegment(sessionId)>/session.v<N>.jsonl[.zstd]
 * 当前代是 v4 + 多帧 zstd 压缩；后续格式代按 N 的数字最大选择。
 */

import { existsSync } from "fs";
import { readdir, rm } from "fs/promises";
import { dirname, join } from "path";
import { dshSessionsRoot } from "./config";

/**
 * 单段路径编码（与 dsh 的 encodeSegment 相同）：
 * [A-Za-z0-9._-] 原样保留，其余（含 ~——它本身是转义前缀）转成 ~XXXX。
 * 会话 id 会直接拼进路径，必须挡住分隔符与 ..。
 */
export function encodeSegment(raw: string): string {
  if (raw.length === 0) return ""; // dsh 对空串抛错；这里返回空串，调用方用 exists 兜底
  if (raw === ".") return "~002E";
  if (raw === "..") return "~002E~002E";
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    const ch = String.fromCharCode(code);
    if (ch !== "~" && /^[A-Za-z0-9._-]$/.test(ch)) {
      out += ch;
    } else {
      out += "~" + code.toString(16).toUpperCase().padStart(4, "0");
    }
  }
  return out;
}

/**
 * 项目目录名（与 dsh 的 projectKey 相同）：
 * 分隔符（/ \ :）连续折叠成 -，其余不安全字符同样 ~XXXX，首部 - 去掉，
 * 外包 --...-- 并限制长度。
 */
export function projectKey(cwd: string): string {
  let readable = "";
  let separatorRun = false;
  for (let i = 0; i < cwd.length; i++) {
    const code = cwd.charCodeAt(i);
    const ch = String.fromCharCode(code);
    if (ch === "/" || ch === "\\" || ch === ":") {
      if (!separatorRun) readable += "-";
      separatorRun = true;
    } else if (ch !== "~" && /^[A-Za-z0-9._-]$/.test(ch)) {
      readable += ch;
      separatorRun = false;
    } else {
      readable += "~" + code.toString(16).toUpperCase().padStart(4, "0");
      separatorRun = false;
    }
  }
  const slug = readable.replace(/^-+/, "") || "root";
  return `--${slug.slice(0, 251)}--`;
}

const ARTIFACT_PATTERN = /^session(?:\.v(\d+))?\.jsonl(?:\.zstd)?$/;

/** 在会话目录内选出数字最大的当前代日志文件 */
async function pickSessionFile(dir: string): Promise<string | null> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return null;
  }
  let best: { version: number; name: string } | null = null;
  for (const name of names) {
    const match = ARTIFACT_PATTERN.exec(name);
    if (!match) continue;
    const version = match[1] ? Number(match[1]) : 0;
    if (!best || version > best.version) best = { version, name };
  }
  return best ? join(dir, best.name) : null;
}

/** 会话目录：$DSH_HOME/sessions/<projectKey>/<encodeSegment(id)>（未校验存在性） */
export function sessionDirPath(cwd: string, sessionId: string): string {
  return join(dshSessionsRoot(), projectKey(cwd), encodeSegment(sessionId));
}

/**
 * 定位某会话的日志文件；找不到返回 null。
 * 会话树固定在 $DSH_HOME/sessions 下，与会话记录里的 configDir 无关。
 */
export async function locateSessionFile(
  cwd: string,
  sessionId: string,
): Promise<string | null> {
  if (!cwd || !sessionId) return null;
  const encoded = encodeSegment(sessionId);
  const fastDir = sessionDirPath(cwd, sessionId);
  if (existsSync(fastDir)) {
    const found = await pickSessionFile(fastDir);
    if (found) return found;
  }
  // 兜底：cwd 字符串的大小写 / 末尾分隔符差异会让 projectKey 对不上，
  // 按会话 id 逐个项目目录探测（会话目录名是注入编码，不会误命中）
  let projects: string[];
  try {
    projects = await readdir(dshSessionsRoot());
  } catch {
    return null;
  }
  for (const project of projects) {
    const dir = join(dshSessionsRoot(), project, encoded);
    if (dir === fastDir || !existsSync(dir)) continue;
    const found = await pickSessionFile(dir);
    if (found) return found;
  }
  return null;
}

/** 删除某会话自己的日志目录（只删定位到的那一个会话目录，绝不碰项目目录） */
export async function deleteSessionDir(
  cwd: string,
  sessionId: string,
): Promise<void> {
  const file = await locateSessionFile(cwd, sessionId);
  if (!file) return;
  await rm(dirname(file), { recursive: true, force: true }).catch(() => {});
}
