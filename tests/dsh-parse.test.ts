import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { appendEvent } from "../src/shared/agent-events.ts";
import type { AgentEvent } from "../src/shared/types.ts";

/**
 * parse.ts 用无扩展名相对导入（由 Vite 解析），Node 的类型剥离无法直接加载。
 * 与 parse.test.ts 相同的做法：esbuild 打包成 data URL 再导入真实源码。
 */
const bundled = await build({
  entryPoints: [fileURLToPath(new URL("../src/main/agents/dsh/parse.ts", import.meta.url))],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  logLevel: "silent",
});
const parse = (await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`
)) as typeof import("../src/main/agents/dsh/parse.ts");

function line(obj: unknown): string {
  return JSON.stringify(obj);
}

function run(lines: unknown[]): { events: AgentEvent[]; sessionId: string | null } {
  const decode = parse.createStreamDecoder();
  const events: AgentEvent[] = [];
  let sessionId: string | null = null;
  for (const obj of lines) {
    const out = decode(line(obj));
    if (!out) continue;
    if (out.sessionId) sessionId = out.sessionId;
    if (!out.event) continue;
    for (const event of Array.isArray(out.event) ? out.event : [out.event]) {
      events.push(event);
    }
  }
  return { events, sessionId };
}

test("session 行给出会话 id，status 行不产生事件", () => {
  const { events, sessionId } = run([
    { type: "session", sessionId: "session-abc", cwd: "C:\\work" },
    { type: "status", phase: "turn_start", turn: 1 },
    { type: "status", phase: "step_start", turn: 1, step: 1 },
    { type: "status", phase: "step_end", turn: 1, step: 1 },
    { type: "status", phase: "turn_end", turn: 1, reason: { kind: "completed" } },
  ]);
  assert.equal(sessionId, "session-abc");
  assert.deepEqual(events, []);
});

test("thinking / text 整块映射；空文本忽略", () => {
  const { events } = run([
    { type: "thinking", text: "先看一下文件" },
    { type: "thinking", text: "" },
    { type: "text", text: "完成了" },
    { type: "text", text: "" },
  ]);
  assert.deepEqual(events, [
    { type: "thinking", content: "先看一下文件" },
    { type: "text", content: "完成了" },
  ]);
});

test("tool_call 归一化：分类与操作对象", () => {
  const { events } = run([
    { type: "tool_call", callId: "c1", tool: "write", input: { file_path: "C:\\w\\a.txt", content: "x" } },
    { type: "tool_call", callId: "c2", tool: "pwsh", input: { command: "Get-ChildItem" } },
    { type: "tool_call", callId: "c3", tool: "grep", input: { pattern: "TODO", path: "src" } },
    { type: "tool_call", callId: "c4", tool: "subagent", input: { description: "查一下调用链" } },
    { type: "tool_call", callId: "c5", tool: "todo_write", input: { todos: [] } },
  ]);
  assert.equal(events.length, 5);
  const calls = events.filter((e) => e.type === "tool_call");
  assert.deepEqual(
    calls.map((e) => (e.type === "tool_call" ? [e.name, e.kind, e.target] : null)),
    [
      ["write", "write", "C:\\w\\a.txt"],
      ["pwsh", "exec", "Get-ChildItem"],
      ["grep", "search", "src"],
      ["subagent", "subagent", "查一下调用链"],
      ["todo_write", "other", ""],
    ],
  );
});

test("tool_result 按 callId 回填工具名，错误详情并入输出", () => {
  const { events } = run([
    { type: "tool_call", callId: "c1", tool: "read", input: { file_path: "a.ts" } },
    {
      type: "tool_result",
      callId: "c1",
      status: "completed",
      result: "file body",
    },
    {
      type: "tool_result",
      callId: "c1",
      status: "error",
      result: "",
      error: { name: "AUTO_REVIEW_DENIED", code: "DENIED", reason: "需要人工批准" },
    },
  ]);
  const results = events.filter((e) => e.type === "tool_result");
  assert.equal(results.length, 2);
  const [ok, bad] = results;
  assert.equal(ok.type === "tool_result" && ok.name, "read");
  assert.equal(ok.type === "tool_result" && ok.isError, false);
  assert.equal(ok.type === "tool_result" && ok.output, "file body");
  assert.equal(bad.type === "tool_result" && bad.name, "read");
  assert.equal(bad.type === "tool_result" && bad.isError, true);
  assert.match(bad.type === "tool_result" ? bad.output : "", /AUTO_REVIEW_DENIED: DENIED: 需要人工批准/);
});

test("usage 按 step 累计，final 处汇总成整轮用量", () => {
  const { events } = run([
    { type: "status", phase: "step_end", turn: 1, step: 1, usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 900, cacheWriteTokens: 10, totalTokens: 1030 } },
    { type: "status", phase: "step_end", turn: 1, step: 2, usage: { inputTokens: 50, outputTokens: 5, cacheReadTokens: 200, cacheWriteTokens: 0 } },
    { type: "final", sessionId: "session-abc", reason: { kind: "completed" }, text: "ok" },
  ]);
  assert.deepEqual(events, [
    {
      type: "usage",
      inputTokens: 150,
      outputTokens: 25,
      cacheCreationInputTokens: 10,
      cacheReadInputTokens: 1100,
    },
  ]);
});

test("final 的 error 终态与 error 行都转成 fatal error", () => {
  const fromFinal = run([
    {
      type: "final",
      sessionId: "session-abc",
      reason: { kind: "error", error: { message: "502 网关错误", code: "SERVER" } },
      text: "",
    },
  ]);
  assert.deepEqual(fromFinal.events, [
    { type: "error", message: "502 网关错误", fatal: true },
  ]);

  const fromErrorLine = run([
    { type: "error", message: "session \"x\" does not exist" },
  ]);
  assert.deepEqual(fromErrorLine.events, [
    { type: "error", message: "session \"x\" does not exist", fatal: true },
  ]);

  const nonCompletedReason = run([
    { type: "final", sessionId: "s", reason: { kind: "max-tokens" }, text: "部分回答" },
  ]);
  assert.equal(nonCompletedReason.events.length, 1);
  const first = nonCompletedReason.events[0];
  assert.equal(first.type === "error" && first.fatal, true);
  assert.match(first.type === "error" ? first.message : "", /max-tokens/);
});

test("非 JSON 行与其他事件被忽略；事件可被宿主 appendEvent 正常累积", () => {
  const decode = parse.createStreamDecoder();
  assert.equal(decode("dsh: some diagnostic"), null);
  assert.equal(decode("[1,2,3]"), null);
  assert.equal(decode(line({ type: "workspace/changes", turn: 1 })), null);

  const { events } = run([
    { type: "thinking", text: "思考" },
    { type: "text", text: "正文" },
    { type: "tool_call", callId: "c1", tool: "read", input: { file_path: "a" } },
    { type: "tool_result", callId: "c1", status: "completed", result: "ok" },
    { type: "status", phase: "step_end", usage: { inputTokens: 1, outputTokens: 2 } },
    { type: "final", sessionId: "s", reason: { kind: "completed" }, text: "正文" },
  ]);
  const blocks = events.reduce<AgentEvent[]>((acc, event) => appendEvent(acc, event), []);
  assert.deepEqual(
    blocks.map((b) => b.type),
    ["thinking", "text", "tool_call", "tool_result", "usage"],
  );
});
