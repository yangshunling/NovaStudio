import assert from "node:assert/strict";
import { test } from "node:test";
import type { Issue, IssueEvent } from "../src/shared/types.ts";
import {
  buildRunStarts,
  eventHasContent,
  executionSessionIdFor,
  isLiveStartEvent,
  mergeEvents,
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
