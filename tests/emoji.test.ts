import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  EMOJI_CATEGORIES,
  EMOJI_ENTRIES,
} from "../src/renderer/lib/emoji-catalog.ts";
import {
  emojiKey,
  emojisInCategory,
  findEmoji,
  searchEmoji,
  splitEmoji,
} from "../src/renderer/lib/emoji.ts";

test("表情归一化：去掉 FE0F 后 ❤️ 与 ❤ 命中同一目录条目", () => {
  assert.equal(emojiKey("❤️"), "2764");
  assert.equal(emojiKey("❤"), "2764");
  assert.equal(findEmoji("❤️")?.file, "red-heart.svg");
  assert.equal(findEmoji("❤")?.file, "red-heart.svg");
});

test("肤色修饰变体回退到基础表情", () => {
  const entry = findEmoji("👍🏽");
  assert.equal(entry?.char, "👍");
  assert.equal(entry?.file, "thumbs-up-default.svg");
});

test("ZWJ 组合表情整体匹配，不会被拆开", () => {
  const entry = findEmoji("❤️‍🔥");
  assert.equal(entry?.file, "heart-on-fire.svg");
  const segments = splitEmoji("燃❤️‍🔥");
  assert.deepEqual(
    segments.map((segment) => segment.type),
    ["text", "emoji"],
  );
  const emojiSegment = segments[1];
  assert.equal(emojiSegment.type, "emoji");
  if (emojiSegment.type === "emoji") {
    assert.equal(emojiSegment.entry.file, "heart-on-fire.svg");
  }
});

test("正文切分：目录内表情转图标，目录外表情保持原字符", () => {
  const segments = splitEmoji("收到😀，稳了😂🎉！");
  assert.deepEqual(
    segments.map((segment) =>
      segment.type === "emoji" ? segment.entry.char : segment.text,
    ),
    ["收到", "😀", "，稳了", "😂", "🎉", "！"],
  );

  // 🫠 不在默认子集里：不能丢字符，原样留在文本片段中
  const unknown = splitEmoji("a🫠b");
  assert.equal(unknown.length, 1);
  assert.equal(unknown[0].type, "text");
  assert.equal(unknown[0].text, "a🫠b");
});

test("关键词检索：支持中文 / 英文，多词需要全部命中", () => {
  const smile = searchEmoji("笑");
  assert.ok(smile.some((entry) => entry.char === "😂"));
  const thumbs = searchEmoji("thumbs up");
  assert.ok(thumbs.some((entry) => entry.char === "👍"));
  assert.equal(searchEmoji("   ").length, 0);
  assert.equal(searchEmoji("zzzz-no-such-emoji").length, 0);
});

test("目录完整性：每个条目都有对应的本地 SVG 文件", () => {
  const dir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../src/renderer/assets/emoji",
  );
  const keys = new Set<string>();
  const categoryIds = new Set(EMOJI_CATEGORIES.map((category) => category.id));
  for (const entry of EMOJI_ENTRIES) {
    assert.ok(!keys.has(entry.key), `duplicate emoji key ${entry.key}`);
    keys.add(entry.key);
    assert.ok(categoryIds.has(entry.category), `unknown category ${entry.category}`);
    assert.ok(
      fs.existsSync(path.join(dir, entry.file)),
      `missing emoji asset ${entry.file}`,
    );
  }
  for (const category of EMOJI_CATEGORIES) {
    assert.ok(emojisInCategory(category.id).length > 0, `${category.id} is empty`);
    assert.ok(findEmoji(category.icon), `category icon not in catalog: ${category.icon}`);
  }
  assert.ok(EMOJI_ENTRIES.length >= 200, "catalog looks unexpectedly small");
});
