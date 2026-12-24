import assert from "node:assert/strict";
import { test } from "node:test";
import {
  findUnmentionedMemberNames,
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

test("找出只写了姓名、没有 @ 的成员（仅启用成员、忽略代码与自我提及）", () => {
  const names = findUnmentionedMemberNames(
    "下一步建议 @前端工程师 出技术方案，产品经理的文档可以并行补。@后端工程师 稍后。",
    members,
  );
  assert.deepEqual(names, [{ employeeId: "e-pm", name: "产品经理" }]);
  assert.deepEqual(
    findUnmentionedMemberNames("`产品经理` 和\n```\n前端工程师\n```\n都不算", members),
    [],
  );
  assert.deepEqual(
    findUnmentionedMemberNames("产品经理先说明自己的判断", members, {
      excludeEmployeeId: "e-pm",
    }),
    [],
  );
  // 已被显式 @ 的成员不重复返回
  assert.deepEqual(
    findUnmentionedMemberNames("@前端工程师 请开始，稍后 @产品经理 复核", members),
    [],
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
  assert.ok(prompt.includes("可以一次安排多位并行推进"));
  assert.equal(prompt.includes("步数上限"), false);
  assert.equal(prompt.includes("但没有用 @ 分派"), false);

  const withPending = buildCoordinatorReviewPrompt({
    memberName: "产品经理",
    emptyOutput: false,
    hop: 1,
    pendingMembers: ["前端工程师", "测试工程师"],
  });
  assert.ok(withPending.includes("前端工程师、测试工程师"));
  assert.ok(withPending.includes("没有用 @ 分派"));

  const limited = buildCoordinatorReviewPrompt({
    memberName: "产品经理",
    emptyOutput: true,
    hop: MAX_GROUP_DISPATCHES,
    pendingMembers: ["前端工程师"],
  });
  assert.ok(limited.includes("没有产出有效回复"));
  assert.ok(limited.includes("步数上限"));
  // 达到步数上限时不再用未 @ 提醒诱导继续派活
  assert.equal(limited.includes("但没有用 @ 分派"), false);
});
