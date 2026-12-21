import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildMemoryArchivePrompt,
  MEMORY_ARCHIVE_SCHEMA,
  matchMemoryTrigger,
  parseMemoryArchiveOps,
  rerouteGlobalOpToProject,
  resolveMemoryArchiveScope,
} from "../src/shared/memory-archive.ts";

test("关键词门禁：命中偏好 / 禁止 / 要求词", () => {
  assert.equal(matchMemoryTrigger("以后回答先给结论"), "以后");
  assert.equal(matchMemoryTrigger("不要写多余的注释"), "不要");
  assert.equal(matchMemoryTrigger("请用中文回复我"), "请用");
  assert.equal(matchMemoryTrigger("记得跑测试"), "记得");
});

test("关键词门禁：新增自然表达命中", () => {
  assert.equal(matchMemoryTrigger("我希望你说话口语一点"), "我希望");
  assert.equal(matchMemoryTrigger("后续都按这个格式来"), "后续");
  assert.equal(matchMemoryTrigger("改成用中文回答"), "用中文");
  assert.equal(matchMemoryTrigger("Please use Chinese from now on"), "from now on");
});

test("关键词门禁：多语言命中", () => {
  assert.equal(matchMemoryTrigger("之後都回覆簡短一點"), "之後");
  assert.equal(matchMemoryTrigger("これからは日本語で答えて"), "これから");
  assert.equal(matchMemoryTrigger("앞으로 답변은 간단하게 해줘"), "앞으로");
  assert.equal(matchMemoryTrigger("de ahora en adelante responde en español"), "de ahora en adelante");
  assert.equal(matchMemoryTrigger("с этого момента отвечай кратко"), "с этого момента");
});

test("关键词门禁：普通问答不命中", () => {
  assert.equal(matchMemoryTrigger("今天天气怎么样"), null);
  assert.equal(matchMemoryTrigger("帮我看看这个函数为什么报错"), null);
  assert.equal(matchMemoryTrigger("特别感谢，先这样"), null);
  assert.equal(matchMemoryTrigger(""), null);
  assert.equal(matchMemoryTrigger("¿Cómo estás?"), null);
  assert.equal(matchMemoryTrigger("오늘 날씨 어때?"), null);
  assert.equal(matchMemoryTrigger("今日の天気はどう？"), null);
});

test("归纳 prompt 带上本轮、上一轮与已有记忆", () => {
  const prompt = buildMemoryArchivePrompt({
    currentUser: "以后回答先给结论",
    currentAssistant: "好的，之后我会先给结论。",
    previousUser: "帮我解释一下这段代码",
    previousAssistant: "这段代码做了三件事……",
    existing: [
      { id: "m1", kind: "communication", content: "用中文回答" },
      { id: "m2", kind: "feedback", content: "不要编造结论" },
    ],
  });
  assert.match(prompt, /以后回答先给结论/);
  assert.match(prompt, /帮我解释一下这段代码/);
  assert.match(prompt, /\[m1\] \(communication\) 用中文回答/);
  assert.match(prompt, /语义对比/);
  assert.match(prompt, /add/);
  assert.match(prompt, /update/);
  assert.match(prompt, /merge/);
  assert.match(prompt, /skip/);
});

test("归纳 prompt：无上一轮与无已有记忆时给出占位", () => {
  const prompt = buildMemoryArchivePrompt({
    currentUser: "必须给结论",
    currentAssistant: "",
    existing: [],
  });
  assert.match(prompt, /无上一轮对话/);
  assert.match(prompt, /暂无已有记忆/);
});

test("解析结构化 ops：纯 JSON 与代码围栏", () => {
  const ops = parseMemoryArchiveOps(
    JSON.stringify({
      ops: [
        {
          op: "add",
          targetId: "",
          kind: "communication",
          content: "回答先给结论，再给依据",
          importance: 4,
          confidence: 0.9,
          reason: "用户明确要求",
        },
        {
          op: "update",
          targetId: "m1",
          kind: "communication",
          content: "回答先给结论，再给依据",
          importance: 4,
          confidence: 0.85,
          reason: "更完整",
        },
        { op: "skip", targetId: "m2", reason: "已存在" },
      ],
    }),
  );
  assert.equal(ops.length, 3);
  assert.equal(ops[0].op, "add");
  assert.equal(ops[0].targetId, null);
  assert.equal(ops[1].targetId, "m1");
  assert.equal(ops[2].op, "skip");

  const fenced = parseMemoryArchiveOps(
    "```json\n{\"ops\":[{\"op\":\"skip\"}]}\n```",
  );
  assert.equal(fenced.length, 1);
  assert.equal(fenced[0].op, "skip");
});

test("解析结构化 ops：兼容夹带说明文字并过滤非法 op", () => {
  const ops = parseMemoryArchiveOps(
    '结果如下：\n{"ops":[{"op":"add","kind":"feedback","content":"不要编造"},{"op":"unknown"}]}',
  );
  assert.equal(ops.length, 1);
  assert.equal(ops[0].op, "add");
  assert.equal(ops[0].content, "不要编造");
});

test("解析结构化 ops：非 JSON 或缺 ops 时抛错", () => {
  assert.throws(() => parseMemoryArchiveOps("not json"));
  assert.throws(() => parseMemoryArchiveOps("{\"foo\":[]}"));
  assert.throws(() => parseMemoryArchiveOps(""));
});

test("归纳 prompt：绑定工作区时同时包含全局与项目作用域", () => {
  const prompt = buildMemoryArchivePrompt({
    currentUser: "以后这个项目的迁移文件不要改已发布的",
    currentAssistant: "好的。",
    existing: [{ id: "g1", kind: "communication", content: "用中文回答" }],
    project: {
      name: "NovaStudio",
      cwd: "E:\\Project\\NovaStudio",
      existing: [
        { id: "p1", kind: "convention", content: "IPC 通道需三处登记" },
      ],
    },
  });
  assert.match(prompt, /NovaStudio/);
  assert.match(prompt, /scope=global/);
  assert.match(prompt, /scope=project/);
  assert.match(prompt, /convention：/);
  assert.match(prompt, /\[p1\] \(convention\) IPC 通道需三处登记/);
  assert.match(prompt, /全局记忆.*与项目记忆/);
});

test("解析结构化 ops：保留 scope 并按 kind 兜底推断作用域", () => {
  const ops = parseMemoryArchiveOps(
    JSON.stringify({
      ops: [
        { op: "add", scope: "project", kind: "pitfall", content: "a" },
        { op: "add", kind: "convention", content: "b" },
        { op: "add", scope: "project", kind: "communication", content: "c" },
        { op: "add", scope: "global", kind: "feedback", content: "d" },
        { op: "add", scope: "employee", kind: "preference", content: "e" },
        { op: "add", kind: "preference", content: "f" },
        { op: "add", kind: "identity", content: "g" },
        { op: "add", kind: "decision", content: "h" },
      ],
    }),
  );
  const none = { hasProject: false, hasEmployee: false };
  const projectOnly = { hasProject: true, hasEmployee: false };
  const employeeOnly = { hasProject: false, hasEmployee: true };
  const both = { hasProject: true, hasEmployee: true };

  // 显式 scope 优先，但不可用作用域会被丢弃
  assert.equal(resolveMemoryArchiveScope(ops[0], projectOnly), "project");
  assert.equal(resolveMemoryArchiveScope(ops[0], none), null);
  assert.equal(resolveMemoryArchiveScope(ops[0], both), "project");

  // 共享分类 convention：只剩一种归属时按上下文推断，两者都在时要求显式 scope
  assert.equal(resolveMemoryArchiveScope(ops[1], projectOnly), "project");
  assert.equal(resolveMemoryArchiveScope(ops[1], employeeOnly), "employee");
  assert.equal(resolveMemoryArchiveScope(ops[1], none), "global");
  assert.equal(resolveMemoryArchiveScope(ops[1], both), null);

  // 显式 scope 不受 kind 限制；对应作用域不可用时丢弃
  assert.equal(resolveMemoryArchiveScope(ops[2], projectOnly), "project");
  assert.equal(resolveMemoryArchiveScope(ops[2], none), null);
  assert.equal(resolveMemoryArchiveScope(ops[3], both), "global");

  // 员工专属 scope / 分类
  assert.equal(resolveMemoryArchiveScope(ops[4], employeeOnly), "employee");
  assert.equal(resolveMemoryArchiveScope(ops[4], projectOnly), null);
  assert.equal(resolveMemoryArchiveScope(ops[5], employeeOnly), "employee");
  assert.equal(resolveMemoryArchiveScope(ops[5], none), null);
  assert.equal(resolveMemoryArchiveScope(ops[5], both), "employee");

  // 全局独有分类始终归 global
  assert.equal(resolveMemoryArchiveScope(ops[6], both), "global");

  // 项目独有分类：无项目且存在员工时不能落到错误作用域
  assert.equal(resolveMemoryArchiveScope(ops[7], projectOnly), "project");
  assert.equal(resolveMemoryArchiveScope(ops[7], both), "project");
  assert.equal(resolveMemoryArchiveScope(ops[7], employeeOnly), null);
  assert.equal(resolveMemoryArchiveScope(ops[7], none), "global");
});

test("归纳 prompt：当前回答者是数字员工时包含员工作用域", () => {
  const prompt = buildMemoryArchivePrompt({
    currentUser: "以后缺陷报告必须附复现步骤",
    currentAssistant: "好的。",
    currentSpeaker: "测试工程师",
    existing: [{ id: "g1", kind: "communication", content: "用中文回答" }],
    employee: {
      name: "测试工程师",
      role: "编写与复核测试用例、输出缺陷报告",
      existing: [
        { id: "e1", kind: "convention", content: "测试结论先行" },
      ],
    },
  });
  assert.match(prompt, /测试工程师/);
  assert.match(prompt, /scope=global/);
  assert.match(prompt, /scope=employee/);
  assert.doesNotMatch(prompt, /scope=project/);
  assert.match(prompt, /编写与复核测试用例、输出缺陷报告/);
  assert.match(prompt, /\[e1\] \(convention\) 测试结论先行/);
  assert.match(prompt, /助手（测试工程师）/);
  assert.match(prompt, /二选一/);
});

test("归纳 prompt：同时绑定项目与员工时包含三类作用域", () => {
  const prompt = buildMemoryArchivePrompt({
    currentUser: "以后这个项目的迁移文件不要改已发布的",
    currentAssistant: "好的。",
    currentSpeaker: "测试工程师",
    previousAssistant: "上一轮的话",
    previousSpeaker: "翻译助手",
    existing: [],
    project: { name: "NovaStudio", cwd: "E:\\NovaStudio", existing: [] },
    employee: {
      name: "测试工程师",
      role: "测试",
      existing: [],
    },
  });
  assert.match(prompt, /三类长期记忆/);
  assert.match(prompt, /当前项目/);
  assert.match(prompt, /当前数字员工/);
  assert.match(prompt, /scope=project/);
  assert.match(prompt, /scope=employee/);
  assert.match(prompt, /三选一/);
  assert.match(prompt, /上一轮由「翻译助手」回答/);
});

test("归档 Schema：包含三类作用域与全部分类枚举", () => {
  const item = MEMORY_ARCHIVE_SCHEMA.properties.ops.items.properties;
  assert.deepEqual([...item.scope.enum], ["global", "project", "employee"]);
  assert.ok(item.kind.enum.includes("feedback"));
  assert.ok(item.kind.enum.includes("convention"));
  assert.ok(item.kind.enum.includes("pitfall"));
  assert.ok(item.kind.enum.includes("preference"));
});

test("关键词门禁：普通叙述里的情态泛词不误触发", () => {
  assert.equal(matchMemoryTrigger("这个字段默认不能为空"), null);
  assert.equal(matchMemoryTrigger("The function must return a string here"), null);
  assert.equal(matchMemoryTrigger("Please make sure the test passes"), null);
  assert.equal(matchMemoryTrigger("It will always retry and never stop"), null);
  assert.equal(matchMemoryTrigger("Try to avoid mutating the input array"), null);
  assert.equal(matchMemoryTrigger("このAPIはいつも必ず応答します"), null);
  assert.equal(matchMemoryTrigger("이 값은 항상 반드시 필요합니다"), null);
  assert.equal(matchMemoryTrigger("siempre que ejecuto esto falla"), null);
  assert.equal(matchMemoryTrigger("всегда нужно перезапускать сервер"), null);
});

test("关键词门禁：代码块内的字样不触发", () => {
  assert.equal(
    matchMemoryTrigger("```ts\nexport const defaultHandler = () => {};\n```\n帮我看看这段代码"),
    null,
  );
  assert.equal(
    matchMemoryTrigger("这个字符串 `from now on` 为什么没有高亮？"),
    null,
  );
  // 代码块之外的明确偏好仍然命中
  assert.equal(
    matchMemoryTrigger("以后代码里不要用 any：\n```ts\nlet x: any;\n```"),
    "以后",
  );
});

test("作用域 prompt 的规则编号严格从 1 递增且不重复", () => {
  const numbersOf = (prompt: string): number[] =>
    prompt
      .split("\n")
      .map((line) => /^(\d+)\. /.exec(line)?.[1])
      .filter((value): value is string => value !== undefined)
      .map(Number);

  const both = buildMemoryArchivePrompt({
    currentUser: "以后这个项目的迁移文件不要改已发布的",
    currentAssistant: "好的。",
    currentSpeaker: "测试工程师",
    existing: [],
    project: { name: "NovaStudio", cwd: "E:\\NovaStudio", existing: [] },
    employee: { name: "测试工程师", role: "测试", existing: [] },
  });
  assert.deepEqual(numbersOf(both), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);

  const projectOnly = buildMemoryArchivePrompt({
    currentUser: "以后这个项目的迁移文件不要改已发布的",
    currentAssistant: "好的。",
    existing: [],
    project: { name: "NovaStudio", cwd: "E:\\NovaStudio", existing: [] },
  });
  assert.deepEqual(numbersOf(projectOnly), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

  const employeeOnly = buildMemoryArchivePrompt({
    currentUser: "以后缺陷报告必须附复现步骤",
    currentAssistant: "好的。",
    currentSpeaker: "测试工程师",
    existing: [],
    employee: { name: "测试工程师", role: "测试", existing: [] },
  });
  assert.deepEqual(numbersOf(employeeOnly), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test("关键词门禁：功能迭代里的变更 / 请求句式不误触发", () => {
  assert.equal(matchMemoryTrigger("把群头像改成钉钉式头像墙"), null);
  assert.equal(matchMemoryTrigger("改用头像墙展示成员"), null);
  assert.equal(matchMemoryTrigger("优先处理这个列表的渲染"), null);
  assert.equal(matchMemoryTrigger("I want you to fix this bug"), null);
  assert.equal(matchMemoryTrigger("このコンポーネントを使ってください"), null);
  assert.equal(matchMemoryTrigger("이 함수를 사용해줘"), null);
});

test("归纳 prompt：强调可复用判定与只从用户消息提取", () => {
  const prompt = buildMemoryArchivePrompt({
    currentUser: "这个项目的迁移文件不要改已发布的",
    currentAssistant: "好的，我会注意。",
    existing: [],
    project: { name: "NovaStudio", cwd: "E:\\NovaStudio", existing: [] },
  });
  assert.match(prompt, /可复用判定/);
  assert.match(prompt, /不记（功能描述/);
  assert.match(prompt, /本次改动的实现方案/);
  assert.match(prompt, /助手回复仅用于理解上下文，不作为记忆来源/);
  assert.match(prompt, /核心依据：用户消息/);
});

test("归纳 prompt：项目 decision 分类排除单次功能设计结论", () => {
  const prompt = buildMemoryArchivePrompt({
    currentUser: "以后这个项目的迁移文件不要改已发布的",
    currentAssistant: "好的。",
    existing: [],
    project: { name: "NovaStudio", existing: [] },
  });
  assert.match(prompt, /不记单次功能的设计结论/);
});

test("项目产出规范：output 与项目作用域共享，缺省 scope 且有项目时要求显式指定", () => {
  const both = { hasProject: true, hasEmployee: true };
  const projectOnly = { hasProject: true, hasEmployee: false };
  const employeeOnly = { hasProject: false, hasEmployee: true };
  const none = { hasProject: false, hasEmployee: false };
  const op = { kind: "output" };
  assert.equal(resolveMemoryArchiveScope(op, both), null);
  assert.equal(resolveMemoryArchiveScope(op, projectOnly), null);
  assert.equal(resolveMemoryArchiveScope(op, employeeOnly), "global");
  assert.equal(resolveMemoryArchiveScope(op, none), "global");
  assert.equal(
    resolveMemoryArchiveScope({ scope: "project", kind: "output" }, both),
    "project",
  );
});

test("归纳 prompt：项目分类包含产出规范，并排除场景限定的全局误判", () => {
  const prompt = buildMemoryArchivePrompt({
    currentUser: "做宣传片时一定要通过动画讲清每个功能，不要堆截图",
    currentAssistant: "好的。",
    existing: [],
    project: { name: "RemotionDesign", cwd: "E:\\RemotionDesign", existing: [] },
  });
  assert.match(prompt, /output：产出规范/);
  assert.match(prompt, /项目记忆分类（scope=project 时 kind 必须从以下 7 个值中选择）/);
  assert.match(prompt, /任务场景限定/);
  assert.match(prompt, /不要因为「别的项目也可能做同类任务」就判为 global/);
  assert.match(prompt, /单次任务要求/);
});

test("归纳 prompt：无工作区时场景限定的偏好不从全局硬记", () => {
  const prompt = buildMemoryArchivePrompt({
    currentUser: "做宣传片时一定要通过动画讲清每个功能，不要堆截图",
    currentAssistant: "好的。",
    existing: [],
  });
  assert.match(prompt, /没有绑定对应工作区/);
  assert.match(prompt, /所有任务类型/);
});

test("宿主兜底：全局条目提到当前项目名或目录名时改判为项目作用域", () => {
  const project = { name: "RemotionDesign", cwd: "E:\\Project\\RemotionDesign" };
  const matched = rerouteGlobalOpToProject(
    {
      op: "add",
      scope: "global",
      targetId: null,
      kind: "output",
      content: "RemotionDesign 做宣传片时要用动画讲清功能",
      importance: 3,
      confidence: 0.9,
      reason: "",
    },
    project,
  );
  assert.equal(matched?.scope, "project");
  assert.equal(matched?.kind, "output");

  // 项目不支持的分类归为 other，避免被宿主校验丢弃
  const kindMapped = rerouteGlobalOpToProject(
    {
      op: "add",
      scope: "global",
      targetId: null,
      kind: "feedback",
      content: "remotiondesign 里的改动必须先跑类型检查",
      importance: 3,
      confidence: 0.9,
      reason: "",
    },
    project,
  );
  assert.equal(kindMapped?.scope, "project");
  assert.equal(kindMapped?.kind, "other");

  // update / merge 带有明确的全局目标 id：不能改判作用域，否则会被跳过
  assert.equal(
    rerouteGlobalOpToProject(
      {
        op: "update",
        scope: "global",
        targetId: "mem-global-1",
        kind: "output",
        content: "RemotionDesign 做宣传片时要用动画讲清功能",
        importance: 3,
        confidence: 0.9,
        reason: "",
      },
      project,
    ),
    null,
  );

  // 未提到当前项目时保持不变（返回 null）
  assert.equal(
    rerouteGlobalOpToProject(
      {
        op: "add",
        scope: "global",
        targetId: null,
        kind: "output",
        content: "文档、README 的文字尽量精简",
        importance: 3,
        confidence: 0.9,
        reason: "",
      },
      project,
    ),
    null,
  );
});

test("共享分类 other 在项目与员工同时存在时要求显式 scope", () => {
  const both = { hasProject: true, hasEmployee: true };
  const projectOnly = { hasProject: true, hasEmployee: false };
  const employeeOnly = { hasProject: false, hasEmployee: true };
  const none = { hasProject: false, hasEmployee: false };
  const op = { kind: "other" };
  assert.equal(resolveMemoryArchiveScope(op, both), null);
  assert.equal(resolveMemoryArchiveScope(op, projectOnly), "project");
  assert.equal(resolveMemoryArchiveScope(op, employeeOnly), "employee");
  assert.equal(resolveMemoryArchiveScope(op, none), "global");
});
