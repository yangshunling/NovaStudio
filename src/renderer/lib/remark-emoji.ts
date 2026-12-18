/**
 * remark 插件：把 Markdown 正文里的表情替换成图片节点
 *
 * - 只处理 text 节点：代码块 / 行内代码本身不是 text 节点，天然跳过
 * - 目录外的 emoji 保持文本不变
 * - 生成的 mdast image 节点由 MarkdownRenderer 的 img 组件渲染，
 *   走 `data.hProperties` 带上 `nova-emoji nova-md-emoji` 类名供样式与快速直出
 */

import type { Plugin } from "unified";
import { splitEmoji } from "./emoji";
import { emojiAssetUrl } from "./emoji-assets";

interface MdNode {
  type: string;
  value?: string;
  children?: MdNode[];
  [key: string]: unknown;
}

function transform(node: MdNode): void {
  const children = node.children;
  if (!children) return;

  for (let i = 0; i < children.length; i += 1) {
    const child = children[i];
    if (child.type === "text" && typeof child.value === "string") {
      const segments = splitEmoji(child.value);
      if (!segments.some((segment) => segment.type === "emoji")) continue;

      const replacement: MdNode[] = [];
      for (const segment of segments) {
        if (segment.type === "text") {
          replacement.push({ type: "text", value: segment.text });
          continue;
        }
        const url = emojiAssetUrl(segment.entry.file);
        if (!url) {
          replacement.push({ type: "text", value: segment.text });
          continue;
        }
        replacement.push({
          type: "image",
          url,
          alt: segment.entry.char,
          title: segment.entry.name,
          data: {
            hProperties: { className: "nova-emoji nova-md-emoji" },
          },
        });
      }
      children.splice(i, 1, ...replacement);
      i += replacement.length - 1;
    } else {
      transform(child);
    }
  }
}

export const remarkEmoji: Plugin = () => (tree) => {
  transform(tree as unknown as MdNode);
};
