import assert from "node:assert/strict";
import { test } from "node:test";
import { deriveGroupChain } from "../src/shared/group-chain.ts";

const roster = [
  { id: "e-pm", name: "产品经理", role: "需求", enabled: true },
  { id: "e-arch", name: "架构师", role: "架构", enabled: true },
  { id: "e-front", name: "前端工程师", role: "前端", enabled: true },
  { id: "e-qa", name: "测试工程师", role: "测试", enabled: true },
];
const assistant = { name: "Claude", role: "通用助手" };

test("用户 @ 多人：成员 @ 接力优先，再回到用户队列", () => {
  const snapshot = deriveGroupChain({
    sessionId: "s1",
    userMessageId: "u1",
    roster,
    assistant,
    assignment: {
      targetEmployeeId: "e-pm",
      targetEmployeeIds: ["e-pm", "e-qa"],
      routedBy: "mention",
      mode: "direct",
    },
    turns: [
      { employeeId: "e-pm", name: "产品经理", role: "需求", text: "@架构师 请补充方案。" },
    ],
    running: true,
  });
  assert.equal(snapshot.state, "running");
  const pm = snapshot.items.find((item) => item.employeeId === "e-pm");
  assert.equal(pm?.status, "done");
  assert.equal(pm?.order, 1);
  assert.equal(pm?.source, "user");
  assert.equal(pm?.from, "user");

  assert.deepEqual(
    snapshot.items.filter((item) => item.status === "queued").map((item) => ({
      id: item.employeeId,
      source: item.source,
      from: item.from,
    })),
    [
      { id: "e-arch", source: "mention", from: "e-pm" },
      { id: "e-qa", source: "user", from: "user" },
    ],
  );
});

test("未 @ 任何人：通用助手承接 → 分派 → 成员无 @ 后自动复核", () => {
  const snapshot = deriveGroupChain({
    sessionId: "s2",
    userMessageId: "u2",
    roster,
    assistant,
    assignment: {
      targetEmployeeId: null,
      routedBy: "fallback",
      mode: "coordinate",
    },
    turns: [
      { employeeId: null, text: "@前端工程师 请实现登录页。" },
      { employeeId: "e-front", name: "前端工程师", role: "前端", text: "页面已完成。" },
      { employeeId: null, text: "全部完成，建议发版评审。" },
    ],
    running: false,
  });
  assert.equal(snapshot.state, "done");
  assert.deepEqual(
    snapshot.items.map((item) => ({
      id: item.employeeId,
      status: item.status,
      order: item.order,
      source: item.source,
      from: item.from,
    })),
    [
      { id: null, status: "done", order: 1, source: "init", from: "user" },
      { id: "e-front", status: "done", order: 2, source: "dispatch", from: "assistant" },
      { id: null, status: "done", order: 3, source: "review", from: "e-front" },
    ],
  );
});

test("流式中的最后一轮标记为 running，后续队列保持等待", () => {
  const snapshot = deriveGroupChain({
    sessionId: "s3",
    roster,
    assistant,
    assignment: {
      targetEmployeeId: "e-pm",
      routedBy: "mention",
      mode: "direct",
    },
    turns: [
      { employeeId: "e-pm", name: "产品经理", role: "需求", text: "需求文档已完成。" },
      { employeeId: null, text: "正在复核…", streaming: true },
    ],
    running: true,
  });
  assert.equal(snapshot.state, "running");
  const running = snapshot.items.find((item) => item.status === "running");
  assert.equal(running?.employeeId, null);
  assert.equal(running?.source, "review");
  assert.equal(running?.order, 2);
});
