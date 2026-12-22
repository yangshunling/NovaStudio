import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_GROUP_DISPATCHES,
  buildCoordinatorReviewPrompt,
  parseMentionTargets,
} from "../src/main/groups/protocol.ts";

const members = [
  { id: "e-pm", name: "产品经理", role: "产品", description: "负责需求", avatar: null, enabled: true },
  { id: "e-fe", name: "前端工程师", role: "前端", description: "负责页面", avatar: null, enabled: true },
  { id: "e-off", name: "后端工程师", role: "后端", description: "已停用", avatar: null, enabled: false },
];

test("任意位置的 @成员 都解析为接话目标", () => {
  assert.deepEqual(
    parseMentionTargets(
      "@产品经理 图书管理系统需要先明确需求，请先梳理需求并输出需求文档。",
      members,
    ),
    [{ employeeId: "e-pm", name: "产品经理" }],
  );
  // 正文中间 / 行尾的 @ 同样生效（例如成员之间互相接话）
  assert.deepEqual(
    parseMentionTargets("我认为应该由 @产品经理 处理，然后 @前端工程师 实现。", members),
    [
      { employeeId: "e-pm", name: "产品经理" },
      { employeeId: "e-fe", name: "前端工程师" },
    ],
  );
  assert.deepEqual(
    parseMentionTargets("谢谢，请 @产品经理 回应", members),
    [{ employeeId: "e-pm", name: "产品经理" }],
  );
});

test("允许名字后紧接中文或冒号，并忽略 markdown 强调前缀与全角 @", () => {
  assert.equal(
    parseMentionTargets("**@前端工程师**：请实现登录页", members)[0]?.employeeId,
    "e-fe",
  );
  assert.equal(
    parseMentionTargets("  @前端工程师请开始实现登录页", members)[0]?.employeeId,
    "e-fe",
  );
  assert.equal(
    parseMentionTargets("＠产品经理 请先出需求", members)[0]?.employeeId,
    "e-pm",
  );
});

test("正文中间紧跟在英文 / 序号后的 @ 也能命中，邮箱地址里的 @ 仍忽略", () => {
  assert.equal(
    parseMentionTargets("这个bug@前端工程师 看一下", members)[0]?.employeeId,
    "e-fe",
  );
  assert.equal(
    parseMentionTargets("1.@产品经理 先出方案", members)[0]?.employeeId,
    "e-pm",
  );
  assert.deepEqual(
    parseMentionTargets("联系人 a@Claude.com 请忽略", members),
    [],
  );
});

test("忽略代码块 / 行内代码、非成员、停用成员与邮箱里的 @", () => {
  assert.deepEqual(
    parseMentionTargets("示例 `@产品经理` 和\n```\n@前端工程师\n```\n都不算", members),
    [],
  );
  assert.deepEqual(parseMentionTargets("@不存在的成员 请处理", members), []);
  assert.deepEqual(parseMentionTargets("@后端工程师 请处理", members), []);
  assert.deepEqual(parseMentionTargets("发到 a@b.com 后 @前端工程师 看下", members), [
    { employeeId: "e-fe", name: "前端工程师" },
  ]);
  assert.deepEqual(parseMentionTargets("", members), []);
});

test("单条消息内去重并按出现顺序排列，成员名互为前缀时按最长姓名匹配", () => {
  const overlap = [
    { id: "e-a", name: "产品", role: "", description: "", avatar: null, enabled: true },
    { id: "e-b", name: "产品经理", role: "", description: "", avatar: null, enabled: true },
  ];
  assert.deepEqual(parseMentionTargets("@产品经理 请出需求，@产品经理 再看", overlap), [
    { employeeId: "e-b", name: "产品经理" },
  ]);
  assert.deepEqual(parseMentionTargets("@产品经理 出需求 @产品 补充", overlap), [
    { employeeId: "e-b", name: "产品经理" },
    { employeeId: "e-a", name: "产品" },
  ]);
});

test("协调者名称解析为通用助手，并忽略发言者 @ 自己", () => {
  assert.deepEqual(parseMentionTargets("@Claude 请总结 @前端工程师 补充", members), [
    { employeeId: null, name: "Claude" },
    { employeeId: "e-fe", name: "前端工程师" },
  ]);
  assert.deepEqual(parseMentionTargets("@通用助手 请接手", members), [
    { employeeId: null, name: "通用助手" },
  ]);
  // 成员 @ 自己不算目标
  assert.deepEqual(
    parseMentionTargets("@产品经理 我先回应 @前端工程师 补充", members, {
      excludeEmployeeId: "e-pm",
    }),
    [{ employeeId: "e-fe", name: "前端工程师" }],
  );
  // 协调者发言时忽略 @Claude 自己
  assert.deepEqual(
    parseMentionTargets("@Claude 不要分派，@产品经理 请回答", members, {
      excludeEmployeeId: null,
    }),
    [{ employeeId: "e-pm", name: "产品经理" }],
  );
});

test("协作交接提示词包含成员名、下一步规则与步数上限提醒", () => {
  const prompt = buildCoordinatorReviewPrompt({
    memberName: "产品经理",
    emptyOutput: false,
    hop: 1,
  });
  assert.ok(prompt.includes("@Claude"));
  assert.ok(prompt.includes("产品经理"));
  assert.ok(prompt.includes("@"));
  assert.ok(prompt.includes("不要出现 @ 符号"));
  assert.equal(prompt.includes("步数上限"), false);

  const limited = buildCoordinatorReviewPrompt({
    memberName: "产品经理",
    emptyOutput: true,
    hop: MAX_GROUP_DISPATCHES,
  });
  assert.ok(limited.includes("没有产出有效回复"));
  assert.ok(limited.includes("步数上限"));
});
