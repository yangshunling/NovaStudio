/**
 * 表情匹配与检索（纯逻辑，不依赖 DOM / Vite 资源）
 *
 * 消息正文里保存的仍是标准 Unicode 表情字符：模型输出、用户手打、
 * 选择器插入都走同一套文本，渲染时再按目录替换为 Fluent 图标。
 * 目录之外的 emoji 保持字符原样，由系统字体兜底。
 */

import {
  EMOJI_ENTRIES,
  type EmojiCategoryId,
  type EmojiEntry,
} from "./emoji-catalog.ts";

export type { EmojiCategoryId, EmojiEntry } from "./emoji-catalog.ts";

const EMOJI_BY_KEY = new Map<string, EmojiEntry>();
for (const entry of EMOJI_ENTRIES) {
  // 目录内已去重；这里仍保留先到先得，避免将来手改数据时被覆盖
  if (!EMOJI_BY_KEY.has(entry.key)) EMOJI_BY_KEY.set(entry.key, entry);
}

const SKIN_TONE_RE = /^1f3f[b-f]$/;

/**
 * 把一段 Unicode 字符转成目录键：小写十六进制码点以 `-` 连接，去掉 FE0F
 * 变体选择符（`❤️` 与 `❤` 归一为同一个键）。
 */
export function emojiKey(sequence: string): string {
  return Array.from(sequence)
    .map((char) => char.codePointAt(0)?.toString(16) ?? "")
    .filter((code) => code && code !== "fe0f")
    .join("-");
}

function stripSkinTones(key: string): string {
  return key
    .split("-")
    .filter((code) => !SKIN_TONE_RE.test(code))
    .join("-");
}

/**
 * 按 Unicode 字符查目录条目。
 * 带肤色修饰的表情（如 👍🏽）退回基础表情（👍），群聊里不至于因为肤色变体
 * 就退回系统字体、和周围图标风格割裂。
 */
export function findEmoji(sequence: string): EmojiEntry | undefined {
  const key = emojiKey(sequence);
  const direct = EMOJI_BY_KEY.get(key);
  if (direct) return direct;
  const stripped = stripSkinTones(key);
  if (stripped !== key) return EMOJI_BY_KEY.get(stripped);
  return undefined;
}

export type EmojiSegment =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "emoji"; readonly text: string; readonly entry: EmojiEntry };

let segmenter: Intl.Segmenter | null = null;

/** 按字素簇切分文本，保证 ZWJ 组合表情（如 ❤️‍🔥）不会被拆成几段 */
function graphemes(text: string): string[] {
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    segmenter ??= new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return Array.from(segmenter.segment(text), (part) => part.segment);
  }
  return Array.from(text);
}

/**
 * 把正文切成「普通文本 / 可替换为图标的目录表情」片段。
 * 不在目录里的 emoji 归入相邻文本片段，保持原字符渲染。
 */
export function splitEmoji(text: string): EmojiSegment[] {
  if (!text) return [];
  const segments: EmojiSegment[] = [];
  let buffer = "";

  const flush = () => {
    if (!buffer) return;
    segments.push({ type: "text", text: buffer });
    buffer = "";
  };

  for (const grapheme of graphemes(text)) {
    const code = grapheme.codePointAt(0) ?? 0;
    /*
     * 先按码点区间快速排除普通文字（中文 / 假名 / 西文），避免长正文逐字查表：
     * 目录里的单个表情都落在符号区（0x2000-0x2BFF）或表情区（0x1F000-0x1FAFF），
     * 多码点组合（ZWJ / 变体选择符 / keycap）看长度。
     */
    const candidate =
      grapheme.length > 1 ||
      (code >= 0x2000 && code <= 0x2bff) ||
      (code >= 0x1f000 && code <= 0x1faff) ||
      (code >= 0xfe00 && code <= 0xfe0f);
    const entry = candidate ? findEmoji(grapheme) : undefined;
    if (entry) {
      flush();
      segments.push({ type: "emoji", text: grapheme, entry });
    } else {
      buffer += grapheme;
    }
  }
  flush();
  return segments;
}

/** 按分类取表情（保持目录里的排列顺序） */
export function emojisInCategory(category: EmojiCategoryId): EmojiEntry[] {
  return EMOJI_ENTRIES.filter((entry) => entry.category === category);
}

/**
 * 按关键词搜索表情：空格分词，所有词都命中才算匹配。
 * 检索词已包含中文名、CLDR 同义词与英文名 / 关键词。
 */
export function searchEmoji(query: string): EmojiEntry[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  return EMOJI_ENTRIES.filter((entry) => {
    const haystack = `${entry.search} ${entry.name.toLowerCase()} ${entry.char}`;
    return tokens.every((token) => haystack.includes(token));
  });
}
