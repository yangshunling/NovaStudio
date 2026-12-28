import assert from "node:assert/strict";
import { test } from "node:test";
import type { Issue, IssueEvent } from "../src/shared/types.ts";
import {
  buildRunStarts,
  eventHasContent,
  executionSessionIdFor,
  isLiveStartEvent,
  mergeEvents,
  summarizeIssueDuration,
} from "../src/renderer/components/issues/issueTimelineHelpers.ts";

function issue(overrides: Partial<Issue> = {}): Issue {
  return {
    id: "i1",
    number: 1,
    prompt: "do something",
    projectId: "p1",
    agentId: "claude",
    employeeId: "emp-1",
    employeeName: "Alice",
    status: "running",
    sessionId: "s1",
    createdAt: 1,
    startedAt: 100,
    completedAt: null,
    error: null,
    ...overrides,
  };
}

function event(
  seq: number,
  type: IssueEvent["type"],
  createdAt: number,
  payload: IssueEvent["payload"] = {},
): IssueEvent {
  return {
    seq,
    id: `e${seq}`,
    issueId: "i1",
    type,
    actorType: type === "started" || type === "completed" ? "employee" : "user",
    actorId: type === "started" ? "emp-1" : null,
    actorName: type === "started" ? "Alice" : null,
    payload,
    createdAt,
  };
}

test("mergeEvents 按 seq 去重并排序", () => {
  const merged = mergeEvents(
    [event(3, "completed", 300), event(1, "created", 100)],
    [event(2, "started", 200, { sessionId: "s1" }), event(3, "completed", 300)],
  );
  assert.deepEqual(merged.map((item) => item.seq), [1, 2, 3]);
});

test("buildRunStarts 为同一会话的多次续跑匹配各自开始时间", () => {
  const events = [
    event(1, "created", 50),
    event(2, "started", 100, { sessionId: "s1" }),
    event(3, "completed", 200, { sessionId: "s1" }),
    event(4, "commented", 250, { comment: "fix it" }),
    event(5, "started", 300, { sessionId: "s1" }),
    event(6, "completed", 400, { sessionId: "s1" }),
  ];
  const runs = buildRunStarts(events, "s1");
  assert.equal(runs.get("e3"), 100);
  assert.equal(runs.get("e6"), 300);
});

test("buildRunStarts 对历史事件缺失 sessionId 时回退当前会话", () => {
  const events = [
    event(1, "started", 100, { sessionId: "s1" }),
    event(2, "completed", 200),
  ];
  const runs = buildRunStarts(events, "s1");
  assert.equal(runs.get("e2"), 100);
});

test("执行过程只归属当前会话，历史旧会话不再展示", () => {
  const oldCompleted = event(3, "completed", 200, { sessionId: "old-session" });
  assert.equal(executionSessionIdFor(oldCompleted, issue()), null);

  const currentCompleted = event(3, "completed", 200, { sessionId: "s1" });
  assert.equal(executionSessionIdFor(currentCompleted, issue()), "s1");
});

test("实时 started 节点仅在执行中且属于当前会话时可展开", () => {
  const started = event(2, "started", 100, { sessionId: "s1" });
  assert.equal(isLiveStartEvent(started, issue({ status: "running" })), true);
  assert.equal(
    isLiveStartEvent(started, issue({ status: "running", sessionId: "s2" })),
    false,
  );
  assert.equal(isLiveStartEvent(started, issue({ status: "review" })), false);
  assert.equal(executionSessionIdFor(started, issue({ status: "review" })), null);
});

test("总耗时汇总复盘：多次续跑的耗时相加，而不是只算最后一轮", () => {
  const events = [
    event(1, "created", 50),
    event(2, "started", 1_000, { sessionId: "s1" }),
    event(3, "completed", 23_000, { sessionId: "s1", durationMs: 22_000 }),
    event(4, "commented", 30_000, { comment: "fix it" }),
    event(5, "started", 40_000, { sessionId: "s1" }),
    event(6, "completed", 47_000, { sessionId: "s1", durationMs: 7_000 }),
  ];
  const summary = summarizeIssueDuration(
    events,
    issue({ status: "review", completedAt: 47_000 }),
  );
  assert.equal(summary.finishedMs, 29_000);
  assert.equal(summary.activeStartedAt, null);
});

test("总耗时在执行中把历史轮次累计折进本轮计时起点", () => {
  const events = [
    event(1, "started", 1_000, { sessionId: "s1" }),
    event(2, "completed", 23_000, { sessionId: "s1", durationMs: 22_000 }),
    event(3, "started", 40_000, { sessionId: "s1" }),
  ];
  const summary = summarizeIssueDuration(
    events,
    issue({ status: "running", startedAt: 40_000 }),
  );
  assert.equal(summary.finishedMs, 22_000);
  assert.equal(summary.activeStartedAt, 40_000);
});

test("总耗时汇总：终态无 durationMs 时按 started → 终态时间计算", () => {
  const events = [
    event(1, "started", 1_000),
    event(2, "failed", 6_500, { reason: "runtime", error: "boom" }),
    event(3, "started", 10_000),
    event(4, "stopped", 12_000, { error: "stopped" }),
  ];
  const summary = summarizeIssueDuration(events, issue({ status: "failed" }));
  assert.equal(summary.finishedMs, 7_500);
  assert.equal(summary.activeStartedAt, null);
});

test("节点内容判定：详情与执行过程", () => {
  const runningIssue = issue();
  assert.equal(
    eventHasContent(
      event(1, "updated", 10, {
        changes: [{ field: "prompt", before: "a", after: "b" }],
      }),
      runningIssue,
    ),
    true,
  );
  assert.equal(
    eventHasContent(event(2, "updated", 10, { changes: [] }), runningIssue),
    false,
  );
  assert.equal(eventHasContent(event(3, "assigned", 10), runningIssue), true);
  assert.equal(
    eventHasContent(event(4, "commented", 10, { comment: "x" }), runningIssue),
    true,
  );
  assert.equal(
    eventHasContent(event(5, "verified", 10), runningIssue),
    false,
  );
  assert.equal(
    eventHasContent(
      event(6, "completed", 10, { sessionId: "s1", durationMs: 100 }),
      runningIssue,
    ),
    true,
  );
});
