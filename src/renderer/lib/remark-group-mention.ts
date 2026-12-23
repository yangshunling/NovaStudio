/**
 * remark 插件：高亮群聊正文里的 @成员 提及
 *
 * - 只处理 text 节点：代码块 / 行内代码天然跳过；
 * - 只匹配已知成员全名（按姓名长度降序，避免短名误命中）；
 * - 生成的节点通过 `data.hName` / `data.hProperties` 变成
 *   `<span class="nova-md-mention">@姓名</span>`，样式与分派卡片保持一致。
 *
 * 分段规则同时供纯文本消息（用户消息气泡）复用，保证两处高亮口径一致。
 */

import type { Plugin } from "unified";
import { isEmailAt } from "../../shared/mention-text.ts";

interface MdNode {
  type: string;
  value?: string;
  children?: MdNode[];
  data?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface MentionSegment {
  type: "text" | "mention";
  value: string;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildMentionPattern(names: readonly string[]): RegExp | null {
  const sorted = [...new Set(names.map((name) => name.trim()).filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  if (sorted.length === 0) return null;
  return new RegExp(
    `[@＠](?:${sorted.map(escapeRegExp).join("|")})`,
    "g",
  );
}

/**
 * 把纯文本按「@已知成员」切成文本 / 提及片段。
 * 没有命中时返回单一文本片段，调用方可据此决定是否走普通渲染。
 */
export function splitGroupMentions(
  text: string,
  names: readonly string[],
): MentionSegment[] {
  if (!text) return [];
  const pattern = buildMentionPattern(names);
  if (!pattern) return [{ type: "text", value: text }];

  const segments: MentionSegment[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    // 邮箱地址里的 @ 不高亮，按普通文本处理
    if (isEmailAt(text, match.index)) continue;
    if (match.index > cursor) {
      segments.push({ type: "text", value: text.slice(cursor, match.index) });
    }
    segments.push({ type: "mention", value: match[0] });
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) {
    segments.push({ type: "text", value: text.slice(cursor) });
  }
  return segments;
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
  if (!buildMentionPattern(names)) {
    return () => () => {};
  }

  function transform(node: MdNode): void {
    const children = node.children;
    if (!children) return;
    for (let i = 0; i < children.length; i += 1) {
      const child = children[i];
      if (child.type !== "text" || typeof child.value !== "string") {
        transform(child);
        continue;
      }
      const segments = splitGroupMentions(child.value, names);
      if (!segments.some((segment) => segment.type === "mention")) continue;
      const replacement: MdNode[] = segments.map((segment) =>
        segment.type === "mention"
          ? mentionNode(segment.value)
          : { type: "text", value: segment.value },
      );
      children.splice(i, 1, ...replacement);
      i += replacement.length - 1;
    }
  }

  return () => (tree) => {
    transform(tree as unknown as MdNode);
  };
}
