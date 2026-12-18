/**
 * Fluent Emoji Color 图标地址表
 *
 * Vite 按 `assets/emoji/*.svg` 生成带 hash 的产物地址（小文件内联为 data URL）。
 * 这里负责「文件名 → 地址」的查表，以及表情图标的空闲预热；
 * 匹配与检索逻辑在 emoji.ts（便于单测）。
 */

import { EMOJI_ENTRIES } from "./emoji-catalog.ts";

const EMOJI_ASSET_URLS = import.meta.glob<string>("../assets/emoji/*.svg", {
  eager: true,
  query: "?url",
  import: "default",
});

/** 取 assets/emoji/ 下的 SVG 地址；目录里没有该文件时返回 undefined */
export function emojiAssetUrl(file: string): string | undefined {
  return EMOJI_ASSET_URLS[`../assets/emoji/${file}`];
}

function scheduleIdle(task: () => void): void {
  if (
    typeof window !== "undefined" &&
    typeof window.requestIdleCallback === "function"
  ) {
    window.requestIdleCallback(task, { timeout: 250 });
  } else {
    window.setTimeout(task, 16);
  }
}

/** 创建离屏图片并主动解码，让浏览器把图标放进已解码缓存 */
function decodeImage(url: string): Promise<void> {
  return new Promise((resolve) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      image
        .decode()
        .catch(() => {
          // 解码失败交给真正渲染时的 onerror 兜底
        })
        .finally(() => resolve());
    };
    image.onerror = () => resolve();
    image.src = url;
  });
}

let warmStarted = false;

/** 每批预热的图片数：控制并发解码，避免空闲预热本身造成卡顿 */
const WARM_BATCH_SIZE = 12;

/**
 * 空闲预热表情图标。
 *
 * 面板首次打开时一次性渲染当前分类的几十个 SVG，若等到点击时再请求 / 解码，
 * 会逐张出现、肉眼可见地「陆续加载」。这里在进入群聊后的空闲时间按目录顺序
 * （第一个分类在最前）分批加载并 decode，用户点开表情面板时图标已在缓存里。
 * 幂等：重复调用直接忽略。
 */
export function warmEmojiAssets(): void {
  if (warmStarted || typeof document === "undefined") return;
  warmStarted = true;

  const urls: string[] = [];
  for (const entry of EMOJI_ENTRIES) {
    const url = emojiAssetUrl(entry.file);
    if (url) urls.push(url);
  }
  if (urls.length === 0) return;

  let index = 0;
  const loadBatch = () => {
    const batch = urls.slice(index, index + WARM_BATCH_SIZE);
    index += batch.length;
    if (batch.length === 0) return;
    void Promise.all(batch.map(decodeImage)).then(() => {
      if (index < urls.length) scheduleIdle(loadBatch);
    });
  };
  loadBatch();
}
