import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

/**
 * 只测候选地址生成：模型列表请求本身要访问网络，不适合放进单测。
 * 这段逻辑决定「Base URL 怎么填入才能命中模型列表」，写错会让用户
 * 以为配置有问题（404），因此把各种粘贴方式都固定下来。
 */
const bundled = await build({
  entryPoints: [
    fileURLToPath(new URL("../src/main/agents/claude/models.ts", import.meta.url)),
  ],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  logLevel: "silent",
});
const models = (await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`
)) as typeof import("../src/main/agents/claude/models.ts");

test("根地址：先试 /v1/models，再兜底 /models", () => {
  assert.deepEqual(models.modelsUrlCandidates("https://api.anthropic.com"), [
    "https://api.anthropic.com/v1/models?limit=1000",
    "https://api.anthropic.com/models?limit=1000",
  ]);
});

test("已带 /v1：不重复拼", () => {
  assert.deepEqual(models.modelsUrlCandidates("https://gw.example.com/v1"), [
    "https://gw.example.com/v1/models?limit=1000",
  ]);
});

test("误粘贴完整接口地址：还原成根路径", () => {
  assert.deepEqual(
    models.modelsUrlCandidates("https://api.anthropic.com/v1/messages"),
    [
      "https://api.anthropic.com/v1/models?limit=1000",
      "https://api.anthropic.com/models?limit=1000",
    ],
  );
  // 结尾斜杠也要能识别
  assert.deepEqual(
    models.modelsUrlCandidates("https://api.anthropic.com/v1/messages/"),
    [
      "https://api.anthropic.com/v1/models?limit=1000",
      "https://api.anthropic.com/models?limit=1000",
    ],
  );
});

test("保留网关路径前缀，只去掉接口后缀", () => {
  assert.deepEqual(
    models.modelsUrlCandidates("https://gw.example.com/proxy/v1/messages"),
    [
      "https://gw.example.com/proxy/v1/models?limit=1000",
      "https://gw.example.com/proxy/models?limit=1000",
    ],
  );
});

test("Anthropic 兼容子路径：回退到厂商根路径的模型列表", () => {
  // DeepSeek 的 Anthropic 兼容入口只代理 /v1/messages，
  // 模型列表在根路径的 OpenAI 兼容接口上。
  assert.deepEqual(
    models.modelsUrlCandidates("https://api.deepseek.com/anthropic"),
    [
      "https://api.deepseek.com/anthropic/v1/models?limit=1000",
      "https://api.deepseek.com/anthropic/models?limit=1000",
      "https://api.deepseek.com/v1/models?limit=1000",
      "https://api.deepseek.com/models?limit=1000",
    ],
  );
});

test("空 Base URL 使用官方端点", () => {
  assert.deepEqual(models.modelsUrlCandidates(""), [
    "https://api.anthropic.com/v1/models?limit=1000",
    "https://api.anthropic.com/models?limit=1000",
  ]);
});

test("忽略查询串与锚点", () => {
  assert.deepEqual(
    models.modelsUrlCandidates("https://gw.example.com/v1/messages?beta=1#x"),
    [
      "https://gw.example.com/v1/models?limit=1000",
      "https://gw.example.com/models?limit=1000",
    ],
  );
});

test("非 http(s) 地址直接拒绝", () => {
  assert.throws(() => models.modelsUrlCandidates("ftp://gw.example.com"));
});


test("模型列表解析上下文窗口：兼容 context_window / contextWindow 与非法值", () => {
  const parsed = models.parseModels({
    data: [
      { id: "MiniMax-M2.5", context_window: 196000 },
      { id: "deepseek-v4-flash0731", context_window: null },
      { id: "camel", contextWindow: 1000000 },
      { id: "negative", context_window: -1 },
      { id: "str", context_window: "200000" },
      { id: "zero", context_window: 0 },
      { id: "named", display_name: "Named", context_window: 128000.6 },
    ],
  });
  assert.deepEqual(parsed, [
    { id: "MiniMax-M2.5", contextWindow: 196000 },
    { id: "deepseek-v4-flash0731" },
    { id: "camel", contextWindow: 1000000 },
    { id: "negative" },
    { id: "str" },
    { id: "zero" },
    { id: "named", displayName: "Named", contextWindow: 128001 },
  ]);
});

test("模型上下文：显式后缀优先，无后缀时回查同名配置，只给 1M 补 [1m]", async () => {
  const ctx = await import("../src/shared/model-context.ts");
  const entries = [
    { name: "hs-deepseek-flash-latest", context: "1m" },
    { name: "MiniMax-M2.5", context: "200K" },
  ];
  assert.equal(ctx.resolveModelContext("hs-deepseek-flash-latest", entries), "1m");
  assert.equal(ctx.resolveModelContext("MiniMax-M2.5", entries), "200K");
  assert.equal(ctx.resolveModelContext("other[1M]", entries), "1M");
  assert.equal(ctx.resolveModelContext("other", entries), "");
  assert.equal(ctx.parseContextWindow("1m"), 1_000_000);
  assert.equal(ctx.parseContextWindow("196K"), 196_000);
  assert.equal(ctx.parseContextWindow(""), null);
  // 只补齐 CLI 识别的 [1m]；200K 拼进 --model 会被网关当成模型名的一部分而找不到模型
  assert.equal(
    ctx.modelWithConfiguredContext("hs-deepseek-flash-latest", entries),
    "hs-deepseek-flash-latest[1m]",
  );
  assert.equal(
    ctx.modelWithConfiguredContext("MiniMax-M2.5", entries),
    "MiniMax-M2.5",
  );
  assert.equal(
    ctx.modelWithConfiguredContext("hs-deepseek-flash-latest[1m]", entries),
    "hs-deepseek-flash-latest[1m]",
  );
});
