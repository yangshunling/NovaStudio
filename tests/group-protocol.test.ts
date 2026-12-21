import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_GROUP_DISPATCHES,
  buildCoordinatorReviewPrompt,
  parseCoordinatorDispatch,
} from "../src/main/groups/protocol.ts";

const members = [
  { id: "e-pm", name: "产品经理", role: "产品", description: "负责需求", avatar: null, enabled: true },
  { id: "e-fe", name: "前端工程师", role: "前端", description: "负责页面", avatar: null, enabled: true },
  { id: "e-off", name: "后端工程师", role: "后端", description: "已停用", avatar: null, enabled: false },
];

test("协调者回复首行以 @成员姓名 开头时解析出分派目标", () => {
  const dispatch = parseCoordinatorDispatch(
    "@产品经理 图书管理系统需要先明确需求，请先梳理需求并输出需求文档。",
    members,
  );
  assert.deepEqual(dispatch, { employeeId: "e-pm", name: "产品经理" });
});

test("允许名字后紧接中文或冒号，并忽略 markdown 强调前缀", () => {
  assert.equal(
    parseCoordinatorDispatch("**@前端工程师**：请实现登录页", members)?.employeeId,
    "e-fe",
  );
  assert.equal(
    parseCoordinatorDispatch("  @前端工程师请开始实现登录页", members)?.employeeId,
    "e-fe",
  );
  assert.equal(
    parseCoordinatorDispatch("＠产品经理 请先出需求", members)?.employeeId,
    "e-pm",
  );
  // 多行回复只看首行
  const multi = parseCoordinatorDispatch(
    "@产品经理 请先出需求\n其次再由前端实现。",
    members,
  );
  assert.equal(multi?.employeeId, "e-pm");
});

test("正文中间出现 @、非成员、停用成员都不算分派", () => {
  assert.equal(
    parseCoordinatorDispatch("我认为应该 @产品经理 处理", members),
    null,
  );
  assert.equal(parseCoordinatorDispatch("@不存在的成员 请处理", members), null);
  assert.equal(parseCoordinatorDispatch("@后端工程师 请处理", members), null);
  assert.equal(parseCoordinatorDispatch("", members), null);
});

test("成员名互为前缀时按最长姓名匹配", () => {
  const overlap = [
    { id: "e-a", name: "产品", role: "", description: "", avatar: null, enabled: true },
    { id: "e-b", name: "产品经理", role: "", description: "", avatar: null, enabled: true },
  ];
  assert.equal(
    parseCoordinatorDispatch("@产品经理 请出需求", overlap)?.employeeId,
    "e-b",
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

test("交接提示词在有多位待安排成员时列出姓名并提示尚未安排", () => {
  const prompt = buildCoordinatorReviewPrompt({
    memberName: "产品经理",
    emptyOutput: false,
    hop: 1,
    pendingMembers: ["前端工程师", "测试工程师"],
  });
  assert.ok(prompt.includes("尚未安排"));
  assert.ok(prompt.includes("前端工程师"));
  assert.ok(prompt.includes("测试工程师"));

  const none = buildCoordinatorReviewPrompt({
    memberName: "产品经理",
    emptyOutput: false,
    hop: 1,
    pendingMembers: [],
  });
  assert.equal(none.includes("尚未安排"), false);
});
