/**
 * 表情图标与表情文本
 *
 * 对话正文里的 Unicode 表情在渲染时替换成 Fluent Emoji Color 图标；
 * 消息存储、复制、编辑仍然是标准 Unicode 字符，模型输出与用户手打都能生效。
 */

import { Fragment, memo } from "react";
import { splitEmoji, type EmojiEntry } from "../../lib/emoji";
import { emojiAssetUrl } from "../../lib/emoji-assets";

export function EmojiIcon({
  entry,
  className = "",
}: {
  entry: EmojiEntry;
  className?: string;
}) {
  const url = emojiAssetUrl(entry.file);
  if (!url) return <>{entry.char}</>;
  return (
    <img
      src={url}
      alt={entry.char}
      title={entry.name}
      draggable={false}
      className={`nova-emoji ${className}`.trim()}
    />
  );
}

/** 把纯文本中的目录表情渲染为图标，其余文本原样输出 */
export const EmojiText = memo(function EmojiText({ text }: { text: string }) {
  const segments = splitEmoji(text);
  if (segments.length === 0) return null;
  return (
    <>
      {segments.map((segment, index) =>
        segment.type === "emoji" ? (
          <EmojiIcon key={index} entry={segment.entry} />
        ) : (
          <Fragment key={index}>{segment.text}</Fragment>
        ),
      )}
    </>
  );
});
