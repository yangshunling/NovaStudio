/**
 * @提及相关的文本判断
 *
 * 群聊里 `@成员` 可以出现在正文任意位置，但邮箱地址里的 `@`（如 `a@b.com`）
 * 不能当成提及。这里用「左右是否为邮箱形态」判断，而不是简单禁止 `@` 前出现
 * 英文字母：中文里常见的 `bug@小美`、`1.@小美` 后面并不是域名，仍应命中成员。
 */

/** 全角 / 半角 @ 都属于合法提及前缀 */
export const AT_CHARS = new Set(["@", "＠"]);

const LOCAL_PART_CHAR = /[A-Za-z0-9._%+-]/;
const DOMAIN_CHAR = /[A-Za-z0-9.-]/;
const EMAIL_DOMAIN = /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

/**
 * 判断 index 处的 `@` / `＠` 是否属于邮箱地址。
 *
 * 判定条件：`@` 前紧邻邮箱本地部分字符、`@` 后是可解析的域名（含至少一个点）。
 * `bug@小美`、`1.@小美` 这类 `@` 后不是域名的写法不算邮箱。
 */
export function isEmailAt(text: string, index: number): boolean {
  const at = text[index];
  if (!at || !AT_CHARS.has(at)) return false;

  let start = index;
  while (start > 0 && LOCAL_PART_CHAR.test(text[start - 1])) start -= 1;
  if (start === index) return false;

  let end = index + 1;
  while (end < text.length && DOMAIN_CHAR.test(text[end])) end += 1;
  const domain = text.slice(index + 1, end);
  return EMAIL_DOMAIN.test(domain);
}

/**
 * 把围栏代码块与行内代码替换成等长空格：其中的 `@` 不算提及，
 * 同时保持字符下标不变，便于调用方继续按原位置读取 / 切片。
 */
export function maskCode(text: string): string {
  // 保留换行符与长度，避免跨行代码块把前后两行合并成一行
  const blank = (match: string): string => match.replace(/[^\r\n]/g, " ");
  return (text ?? "")
    .replace(/```[\s\S]*?```/g, blank)
    .replace(/`[^`\n]*`/g, blank);
}
