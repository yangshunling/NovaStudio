import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveGroupMentions } from "../src/renderer/lib/group-mention.ts";
import { splitGroupMentions } from "../src/renderer/lib/remark-group-mention.ts";

const members = [
  { id: "e-pm", name: "产品经理", enabled: true },
  { id: "e-fe", name: "前端工程师", enabled: true },
  { id: "e-qa", name: "测试工程师", enabled: true },
  { id: "e-off", name: "停用成员", enabled: false },
];

test("@ 多个成员按出现顺序解析并去重", () => {
  assert.deepEqual(
    resolveGroupMentions("@前端工程师 写页面 @产品经理 评审", members, "通用助手"),
    ["e-fe", "e-pm"],
  );
  assert.deepEqual(
    resolveGroupMentions("@产品经理 先看 @前端工程师 再做 @产品经理 复核", members, "通用助手"),
    ["e-pm", "e-fe"],
  );
  assert.deepEqual(
    resolveGroupMentions("@通用助手 汇总 @测试工程师 回归", members, "通用助手"),
    [null, "e-qa"],
  );
});

test("忽略停用成员、非成员与邮箱里的 @", () => {
  assert.equal(resolveGroupMentions("没有指派", members, "通用助手"), undefined);
  assert.deepEqual(
    resolveGroupMentions("@停用成员 @路人 麻烦看下", members, "通用助手"),
    undefined,
  );
  assert.deepEqual(
    resolveGroupMentions("发到 a@b.com 后 @测试工程师 回归", members, "通用助手"),
    ["e-qa"],
  );
});

test("正文中间紧跟在英文 / 序号后的 @ 也能命中，真正邮箱仍忽略", () => {
  assert.deepEqual(
    resolveGroupMentions("帮我看看这个bug@前端工程师 一下", members, "通用助手"),
    ["e-fe"],
  );
  assert.deepEqual(
    resolveGroupMentions("1.@产品经理 先出方案", members, "通用助手"),
    ["e-pm"],
  );
  assert.deepEqual(
    resolveGroupMentions("请 ＠测试工程师 回归", members, "通用助手"),
    ["e-qa"],
  );
  // 行内代码 / 代码块里的 @ 不算用户指派（与助手侧解析口径一致）
  assert.equal(
    resolveGroupMentions("请解释 `@产品经理` 这个写法", members, "通用助手"),
    undefined,
  );
  assert.equal(
    resolveGroupMentions("```\n@前端工程师\n```", members, "通用助手"),
    undefined,
  );
  assert.equal(
    resolveGroupMentions("联系人 a@Claude.com", members, ["Claude", "通用助手"]),
    undefined,
  );
});

test("协调者支持显示名与岗位名多个别名", () => {
  assert.deepEqual(
    resolveGroupMentions("@Claude 汇总 @测试工程师 回归", members, [
      "Claude",
      "通用助手",
    ]),
    [null, "e-qa"],
  );
  assert.deepEqual(
    resolveGroupMentions("@通用助手 汇总", members, ["Claude", "通用助手"]),
    [null],
  );
  assert.deepEqual(
    resolveGroupMentions("@Claude 汇总", members, ["Claude", "通用助手"]),
    [null],
  );
});

test("纯文本提及分段：只标记已知成员，长名优先，忽略邮箱里的 @", () => {
  const names = ["通用助手", "产品经理", "前端工程师", "产品"];
  assert.deepEqual(
    splitGroupMentions("请 @前端工程师 看下 a@b.com，再 @产品经理 评审", names),
    [
      { type: "text", value: "请 " },
      { type: "mention", value: "@前端工程师" },
      { type: "text", value: " 看下 a@b.com，再 " },
      { type: "mention", value: "@产品经理" },
      { type: "text", value: " 评审" },
    ],
  );
  assert.deepEqual(splitGroupMentions("@路人 你好", names), [
    { type: "text", value: "@路人 你好" },
  ]);
  assert.deepEqual(splitGroupMentions("@产品 补充", names), [
    { type: "mention", value: "@产品" },
    { type: "text", value: " 补充" },
  ]);
});

test("纯文本提及高亮：正文中间紧跟在英文后的 @ 也高亮", () => {
  const names = ["小美", "产品经理", "Claude"];
  assert.deepEqual(
    splitGroupMentions("这个bug@小美 看一下", names),
    [
      { type: "text", value: "这个bug" },
      { type: "mention", value: "@小美" },
      { type: "text", value: " 看一下" },
    ],
  );
  assert.deepEqual(
    splitGroupMentions("联系人 a@Claude.com", names),
    [{ type: "text", value: "联系人 a@Claude.com" }],
  );
});

test("成员名互为前缀时优先匹配更长的姓名", () => {
  const overlap = [
    { id: "e-a", name: "产品", enabled: true },
    { id: "e-b", name: "产品经理", enabled: true },
  ];
  assert.deepEqual(
    resolveGroupMentions("@产品经理 请出需求 @产品 补充说明", overlap, "通用助手"),
    ["e-b", "e-a"],
  );
});
