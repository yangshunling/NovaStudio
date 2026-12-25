import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildGroupChainTree,
  deriveGroupChain,
} from "../src/shared/group-chain.ts";
import type { GroupChainSnapshot } from "../src/shared/types/group.ts";

const roster = [
  { id: "e-pm", name: "产品经理", role: "需求", enabled: true },
  { id: "e-arch", name: "架构师", role: "架构", enabled: true },
  { id: "e-front", name: "前端工程师", role: "前端", enabled: true },
  { id: "e-qa", name: "测试工程师", role: "测试", enabled: true },
];
const assistant = { name: "Claude", role: "通用助手" };

test("用户 @ 多人：回复里的新分派按 FIFO 排到用户队列之后", () => {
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
      fromOrder: item.fromOrder,
    })),
    [
      { id: "e-qa", source: "user", from: "user", fromOrder: undefined },
      { id: "e-arch", source: "mention", from: "e-pm", fromOrder: 1 },
    ],
  );
});

test("未 @ 任何人：通用助手承接 → 分派 → 成员无分派后自动复核", () => {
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
      fromOrder: item.fromOrder,
    })),
    [
      { id: null, status: "done", order: 1, source: "init", from: "user", fromOrder: undefined },
      { id: "e-front", status: "done", order: 2, source: "dispatch", from: "assistant", fromOrder: 1 },
      { id: null, status: "done", order: 3, source: "review", from: "e-front", fromOrder: 2 },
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
      { employeeId: "e-pm", name: "产品经理", role: "需求", text: "处理中…", streaming: true },
    ],
    running: true,
  });
  assert.equal(snapshot.state, "running");
  const running = snapshot.items.find((item) => item.status === "running");
  assert.equal(running?.employeeId, "e-pm");
  assert.equal(running?.order, 1);
});

test("成员回复里正文中的 @ 只是提及：不触发接力，直接进入协调者复核", () => {
  const snapshot = deriveGroupChain({
    sessionId: "s-ref",
    roster,
    assistant,
    assignment: {
      targetEmployeeId: "e-front",
      routedBy: "mention",
      mode: "direct",
    },
    turns: [
      {
        employeeId: "e-front",
        name: "前端工程师",
        role: "前端",
        text: "已完成，参考了 @产品经理 的需求文档，请 @测试工程师 回归。",
      },
    ],
    running: false,
  });
  assert.deepEqual(
    snapshot.items.map((item) => [item.employeeId, item.source]),
    [
      ["e-front", "user"],
      [null, "review"],
    ],
  );
});

test("已发言成员默认不再被分派：没有【返工】标记时 @ 被忽略并转入协调者复核", () => {
  const snapshot = deriveGroupChain({
    sessionId: "s-rework",
    roster,
    assistant,
    assignment: {
      targetEmployeeId: "e-pm",
      routedBy: "mention",
      mode: "direct",
    },
    turns: [
      { employeeId: "e-pm", name: "产品经理", role: "需求", text: "@前端工程师 请实现。" },
      { employeeId: "e-front", name: "前端工程师", role: "前端", text: "@产品经理 请确认接口。" },
    ],
    running: false,
  });
  // 前端回复没有【返工】标记，@产品经理 被忽略 → 队列为空，直接由协调者复核
  assert.deepEqual(
    snapshot.items.map((item) => [item.employeeId, item.status, item.source]),
    [
      ["e-pm", "done", "user"],
      ["e-front", "done", "mention"],
      [null, "queued", "review"],
    ],
  );
});

test("协作链路树：A @ B、B【返工】@ A 产出独立节点", () => {
  const snapshot = deriveGroupChain({
    sessionId: "s4",
    roster,
    assistant,
    assignment: {
      targetEmployeeId: "e-pm",
      routedBy: "mention",
      mode: "direct",
    },
    turns: [
      { employeeId: "e-pm", name: "产品经理", role: "需求", text: "@前端工程师 补充方案。" },
      {
        employeeId: "e-front",
        name: "前端工程师",
        role: "前端",
        text: "@产品经理【返工】 补充完成，请确认。",
      },
      { employeeId: "e-pm", name: "产品经理", role: "需求", text: "确认通过。" },
    ],
    running: false,
  });
  const tree = buildGroupChainTree(snapshot, assistant);
  // 产品经理的两次发言各自成节点，不被合并成一个节点
  assert.equal(tree.length, 1);
  const first = tree[0]!;
  assert.equal(first.employeeId, "e-pm");
  assert.equal(first.order, 1);
  const second = first.children[0]!;
  assert.equal(second.employeeId, "e-front");
  assert.equal(second.order, 2);
  const third = second.children[0]!;
  assert.equal(third.employeeId, "e-pm");
  assert.equal(third.order, 3);
  // 末尾自动交接给协调者复核，同样独立成节点挂在第三棒下面
  const review = third.children[0]!;
  assert.equal(review.employeeId, null);
  assert.equal(review.source, "review");
  assert.equal(review.status, "queued");
});

test("协作链路树：通用助手多次发言也按棒独立成节点", () => {
  const snapshot = deriveGroupChain({
    sessionId: "s5",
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
  const tree = buildGroupChainTree(snapshot, assistant);
  assert.equal(tree.length, 1);
  const first = tree[0]!;
  assert.equal(first.employeeId, null);
  assert.equal(first.order, 1);
  const front = first.children[0]!;
  assert.equal(front.employeeId, "e-front");
  assert.equal(front.order, 2);
  const secondAssistant = front.children[0]!;
  assert.equal(secondAssistant.employeeId, null);
  assert.equal(secondAssistant.source, "review");
  assert.equal(secondAssistant.order, 3);
});

test("协作链路树：fromOrder 精确挂载到发起那一棒，而不是同成员最近一棒", () => {
  const snapshot: GroupChainSnapshot = {
    sessionId: "s6",
    userMessageId: null,
    state: "done",
    items: [
      { employeeId: "e-pm", name: "产品经理", role: "需求", source: "user", from: "user", status: "done", order: 1 },
      { employeeId: "e-arch", name: "架构师", role: "架构", source: "mention", from: "e-pm", fromOrder: 1, status: "done", order: 2 },
      { employeeId: "e-pm", name: "产品经理", role: "需求", source: "user", from: "user", status: "done", order: 3 },
      { employeeId: "e-qa", name: "测试工程师", role: "测试", source: "mention", from: "e-pm", fromOrder: 1, status: "done", order: 4 },
    ],
  };
  const tree = buildGroupChainTree(snapshot, assistant);
  assert.equal(tree.length, 2);
  const firstPm = tree[0]!;
  assert.equal(firstPm.order, 1);
  assert.deepEqual(
    firstPm.children.map((child) => child.order),
    [2, 4],
  );
  const secondPm = tree[1]!;
  assert.equal(secondPm.order, 3);
  assert.equal(secondPm.children.length, 0);
});
