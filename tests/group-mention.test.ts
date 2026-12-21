import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveGroupMentions } from "../src/renderer/lib/group-mention.ts";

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
