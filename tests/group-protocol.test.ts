import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_GROUP_TURNS,
  parseDispatchDirectives,
  parseDispatchMentions,
  parseMentionTargets,
} from "../src/shared/group-mentions.ts";
import { buildCoordinatorReviewPrompt } from "../src/main/groups/protocol.ts";

const members = [
  { id: "e-pm", name: "产品经理", role: "产品", description: "负责需求", avatar: null, enabled: true },
  { id: "e-fe", name: "前端工程师", role: "前端", description: "负责页面", avatar: null, enabled: true },
  { id: "e-off", name: "后端工程师", role: "后端", description: "已停用", avatar: null, enabled: false },
];

test("parseMentionTargets：任意位置的 @成员 都解析为提及目标", () => {
  assert.deepEqual(
    parseMentionTargets(
      "@产品经理 图书管理系统需要先明确需求，请先梳理需求并输出需求文档。",
      members,
    ),
    [{ employeeId: "e-pm", name: "产品经理" }],
  );
  // 作为通用提及解析仍然识别正文中间的 @（供高亮 / 展示等非调度场景使用）
  assert.deepEqual(
    parseMentionTargets("我认为应该由 @产品经理 处理，然后 @前端工程师 实现。", members),
    [
      { employeeId: "e-pm", name: "产品经理" },
      { employeeId: "e-fe", name: "前端工程师" },
    ],
  );
});

test("parseMentionTargets：忽略代码、停用成员、邮箱与发言者自己", () => {
  assert.deepEqual(
    parseMentionTargets("示例 `@产品经理` 和\n```\n@前端工程师\n```\n都不算", members),
    [],
  );
  assert.deepEqual(parseMentionTargets("@后端工程师 请处理", members), []);
  assert.deepEqual(parseMentionTargets("发到 a@b.com 后 @前端工程师 看下", members), [
    { employeeId: "e-fe", name: "前端工程师" },
  ]);
  assert.deepEqual(
    parseMentionTargets("@产品经理 我先回应 @前端工程师 补充", members, {
      excludeEmployeeId: "e-pm",
    }),
    [{ employeeId: "e-fe", name: "前端工程师" }],
  );
  assert.deepEqual(
    parseMentionTargets("@Claude 不要分派，@产品经理 请回答", members, {
      excludeEmployeeId: null,
    }),
    [{ employeeId: "e-pm", name: "产品经理" }],
  );
});

test("分派块：只解析回复开头连续的行首 @姓名，正文里的 @ 只是提及", () => {
  const directives = parseDispatchDirectives(
    [
      "@产品经理 请先梳理需求。",
      "@前端工程师 请实现登录页。",
      "说明：参考 @后端工程师 的历史设计，稍后同步 @测试工程师。",
    ].join("\n"),
    [
      ...members,
      { id: "e-qa", name: "测试工程师", role: "测试", description: "", avatar: null, enabled: true },
    ],
  );
  assert.deepEqual(
    directives.map((item) => [item.target.employeeId, item.task]),
    [
      ["e-pm", "请先梳理需求。"],
      ["e-fe", "请实现登录页。"],
    ],
  );
  // 第一行不是分派块：整条回复不产生分派
  assert.deepEqual(
    parseDispatchDirectives("先说明思路。\n@产品经理 请处理。", members),
    [],
  );
  // 分派块中间出现空行即结束，空行后的 @ 不再生效
  assert.deepEqual(
    parseDispatchMentions("@产品经理 请处理。\n\n@前端工程师 请实现。", members),
    [{ employeeId: "e-pm", name: "产品经理" }],
  );
  // 开头空行允许跳过
  assert.deepEqual(
    parseDispatchMentions("\n\n@前端工程师 请实现。", members),
    [{ employeeId: "e-fe", name: "前端工程师" }],
  );
  // 代码块 / 行内代码不能开启分派块，也不能延续分派块
  assert.deepEqual(
    parseDispatchMentions("```\n@产品经理 请处理\n```\n@前端工程师 请实现。", members),
    [],
  );
  assert.deepEqual(
    parseDispatchMentions("@前端工程师 请实现。\n```\n@产品经理 请处理\n```", members),
    [{ employeeId: "e-fe", name: "前端工程师" }],
  );
  assert.deepEqual(parseDispatchMentions("`@产品经理 请处理`", members), []);
});

test("分派块：支持列表 / 强调装饰、全角 @、返工标记与任务抽取", () => {
  const directives = parseDispatchDirectives(
    "- **@前端工程师**：请实现登录页。\n＠产品经理 请补充需求。",
    members,
  );
  assert.deepEqual(
    directives.map((item) => [item.target.employeeId, item.task]),
    [
      ["e-fe", "请实现登录页。"],
      ["e-pm", "请补充需求。"],
    ],
  );
  const rework = parseDispatchDirectives("@前端工程师【返工】请修复样式问题。", members);
  assert.deepEqual(rework, [
    {
      target: { employeeId: "e-fe", name: "前端工程师", rework: true },
      task: "请修复样式问题。",
    },
  ]);
  assert.deepEqual(
    parseDispatchDirectives("@前端工程师 【返工】 请修复。", members)[0]?.target.rework,
    true,
  );
  // 正文里的 @ 即使放在第二行也不再算分派
  assert.deepEqual(
    parseDispatchMentions(
      "@前端工程师 请实现。\n@产品经理 请评审。",
      members,
    ).length,
    2,
  );
  assert.deepEqual(
    parseDispatchMentions("@前端工程师 请实现。\n补充：@产品经理 请评审。", members),
    [{ employeeId: "e-fe", name: "前端工程师" }],
  );
});

test("分派块：姓名后要求分隔符，避免前缀名误命中", () => {
  assert.deepEqual(parseDispatchMentions("@产品经理助理 请处理", members), []);
  assert.deepEqual(parseDispatchMentions("@产品经理：请处理", members)[0]?.employeeId, "e-pm");
  assert.deepEqual(parseDispatchMentions("@产品经理，请处理", members)[0]?.employeeId, "e-pm");
  assert.deepEqual(parseDispatchMentions("@不存在成员 请处理", members), []);
  assert.deepEqual(parseDispatchMentions("@后端工程师 请处理", members), []);
  assert.deepEqual(parseDispatchMentions("`@产品经理 请处理`", members), []);
  // 成员名互为前缀时按最长姓名匹配
  const overlap = [
    { id: "e-a", name: "产品", enabled: true },
    { id: "e-b", name: "产品经理", enabled: true },
  ];
  assert.deepEqual(
    parseDispatchMentions("@产品经理 请出需求\n@产品 补充说明", overlap),
    [
      { employeeId: "e-b", name: "产品经理" },
      { employeeId: "e-a", name: "产品" },
    ],
  );
});

test("分派块：去重、协调者别名与忽略发言者自己", () => {
  assert.deepEqual(
    parseDispatchMentions("@产品经理 先看\n@前端工程师 再做\n@产品经理 复核", members),
    [
      { employeeId: "e-pm", name: "产品经理" },
      { employeeId: "e-fe", name: "前端工程师" },
    ],
  );
  assert.deepEqual(parseDispatchMentions("@Claude 请总结", members), [
    { employeeId: null, name: "Claude" },
  ]);
  assert.deepEqual(
    parseDispatchMentions("@Claude 不要分派\n@产品经理 请回答", members, {
      excludeEmployeeId: null,
    }),
    [{ employeeId: "e-pm", name: "产品经理" }],
  );
  assert.deepEqual(
    parseDispatchMentions("@产品经理 我先回应\n@前端工程师 补充", members, {
      excludeEmployeeId: "e-pm",
    }),
    [{ employeeId: "e-fe", name: "前端工程师" }],
  );
});

test("协作交接提示词：默认总结、行首分派、不重复分派、无 @ 控制标记", () => {
  const prompt = buildCoordinatorReviewPrompt({
    memberName: "产品经理",
    emptyOutput: false,
    turnsUsed: 2,
    maxTurns: MAX_GROUP_TURNS,
    spokenMembers: ["产品经理"],
  });
  assert.equal(prompt.startsWith("【协作交接】"), true);
  assert.equal(prompt.includes("@Claude"), false);
  assert.ok(prompt.includes("产品经理"));
  assert.ok(prompt.includes("默认做法"));
  assert.ok(prompt.includes("回复最开头写分派块"));
  assert.ok(prompt.includes("串行执行"));
  assert.ok(prompt.includes("【返工】"));
  assert.ok(prompt.includes("同一成员最多返工 1 次"));
  assert.ok(prompt.includes("本轮已经发言过的成员：产品经理"));
  assert.equal(prompt.includes("并行推进"), false);
  assert.equal(prompt.includes("没有用 @ 分派"), false);

  const limited = buildCoordinatorReviewPrompt({
    memberName: "产品经理",
    emptyOutput: true,
    turnsUsed: MAX_GROUP_TURNS - 1,
    maxTurns: MAX_GROUP_TURNS,
    canDispatch: false,
    spokenMembers: ["产品经理"],
  });
  assert.ok(limited.includes("没有产出有效内容"));
  assert.ok(limited.includes("没有剩余预算继续分派"));
  assert.ok(limited.includes("不要再写分派块"));
});
