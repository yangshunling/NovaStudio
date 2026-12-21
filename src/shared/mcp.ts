/**
 * MCP 纯函数工具
 *
 * 这些函数不依赖文件系统，主进程与渲染进程共用同一套解析/格式化规则，
 * 避免「UI 预览」和「运行时注入」对同一份 args/env 得出不同结果。
 */

/**
 * 参数拆分：支持单双引号、引号内空格、反斜杠转义以及 `--flag="a b"` 这类
 * 引号嵌在单词中间的形式；其余按空白切分。
 */
export function splitArgs(raw: string): string[] {
  const result: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;
  let hasToken = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (quote) {
      if (ch === "\\" && i + 1 < raw.length) {
        current += raw[++i];
      } else if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      hasToken = true;
    } else if (/\s/.test(ch)) {
      if (hasToken) {
        result.push(current);
        current = "";
        hasToken = false;
      }
    } else if (ch === "\\" && i + 1 < raw.length) {
      current += raw[++i];
      hasToken = true;
    } else {
      current += ch;
      hasToken = true;
    }
  }
  if (hasToken) result.push(current);
  return result;
}

/** 每行 KEY=VALUE；忽略空行与 # 注释 */
export function parseKeyValueLines(raw: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index <= 0) continue;
    result[trimmed.slice(0, index).trim()] = trimmed.slice(index + 1);
  }
  return result;
}

/** Record → 每行 KEY=VALUE */
export function formatKeyValue(record: Record<string, string>): string {
  return Object.entries(record)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
}
