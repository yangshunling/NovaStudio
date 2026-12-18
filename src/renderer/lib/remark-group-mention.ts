/**
 * remark 插件：高亮群聊正文里的 @成员 提及
 *
 * - 只处理 text 节点：代码块 / 行内代码天然跳过；
 * - 只匹配已知成员全名（按姓名长度降序，避免短名误命中）；
 * - 生成的节点通过 `data.hName` / `data.hProperties` 变成
 *   `<span class="nova-md-mention">@姓名</span>`，样式与分派卡片保持一致。
 */

import type { Plugin } from "unified";

interface MdNode {
  type: string;
  value?: string;
  children?: MdNode[];
  data?: Record<string, unknown>;
  [key: string]: unknown;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function mentionNode(value: string): MdNode {
  return {
    type: "text",
    value,
    data: {
      hName: "span",
      hProperties: { className: "nova-md-mention" },
    },
  };
}

export function createRemarkGroupMention(names: readonly string[]): Plugin {
  const sorted = [...new Set(names.map((name) => name.trim()).filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  if (sorted.length === 0) {
    return () => () => {};
  }
  const pattern = new RegExp(
    `(?<![A-Za-z0-9._%+-])[@＠](?:${sorted.map(escapeRegExp).join("|")})`,
    "g",
  );

  function transform(node: MdNode): void {
    const children = node.children;
    if (!children) return;
    for (let i = 0; i < children.length; i += 1) {
      const child = children[i];
      if (child.type !== "text" || typeof child.value !== "string") {
        transform(child);
        continue;
      }
      const text = child.value;
      pattern.lastIndex = 0;
      if (!pattern.test(text)) continue;
      pattern.lastIndex = 0;

      const replacement: MdNode[] = [];
      let cursor = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
        if (match.index > cursor) {
          replacement.push({ type: "text", value: text.slice(cursor, match.index) });
        }
        replacement.push(mentionNode(match[0]));
        cursor = match.index + match[0].length;
      }
      if (cursor < text.length) {
        replacement.push({ type: "text", value: text.slice(cursor) });
      }
      if (replacement.length === 0) continue;
      children.splice(i, 1, ...replacement);
      i += replacement.length - 1;
    }
  }

  return () => (tree) => {
    transform(tree as unknown as MdNode);
  };
}
