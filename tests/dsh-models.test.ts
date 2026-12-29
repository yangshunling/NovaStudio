import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

/** 与 dsh-parse.test.ts 相同：esbuild 打包后导入真实源码 */
const bundled = await build({
  entryPoints: [fileURLToPath(new URL("../src/main/agents/dsh/models.ts", import.meta.url))],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  logLevel: "silent",
});
const models = (await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`
)) as typeof import("../src/main/agents/dsh/models.ts");

const DUMP_SAMPLE = `# == @deepseek-ai/dsh-base
- id: agent
  name: '@deepseek-ai/dsh-agent'
- id: agent-default-model
  name: '@deepseek-ai/dsh-agent-default-model'
  config:
    provider: deepseek-official
    model: deepseek-flash
- id: jobs
  name: '@deepseek-ai/dsh-jobs-local'
`;

test("parseDumpDefaultModel：读取 agent-default-model 行", () => {
  assert.deepEqual(models.parseDumpDefaultModel(DUMP_SAMPLE), {
    provider: "deepseek-official",
    model: "deepseek-flash",
  });
});

test("parseDumpDefaultModel：支持引号与 reasoningEffort，跳过 !!js 表达式", () => {
  const dump = `- id: agent-default-model
  config:
    provider: "deepseek-official"
    model: 'deepseek-v4-pro'
    reasoningEffort: max
- id: next
`;
  assert.deepEqual(models.parseDumpDefaultModel(dump), {
    provider: "deepseek-official",
    model: "deepseek-v4-pro",
    reasoningEffort: "max",
  });
  const templated = `- id: agent-default-model
  config:
    provider: deepseek-official
    model: !!js ctx.defaultModel
    reasoningEffort: !!js "x"
`;
  assert.deepEqual(models.parseDumpDefaultModel(templated), {
    provider: "deepseek-official",
    model: "deepseek-flash",
  });
});

test("parseDumpDefaultModel：缺失该行回退出厂默认", () => {
  assert.deepEqual(models.parseDumpDefaultModel("- id: other\n  config:\n"), {
    provider: "deepseek-official",
    model: "deepseek-flash",
  });
});

test("parseDshModelString：<provider>/<model> 按第一个 / 切分，裸模型名回退 provider", () => {
  assert.deepEqual(
    models.parseDshModelString("deepseek-official/deepseek-flash", "deepseek-official"),
    { provider: "deepseek-official", model: "deepseek-flash" },
  );
  // 模型 id 自身可含 `/`：只按第一个 `/` 切
  assert.deepEqual(
    models.parseDshModelString("zhouzhijun/codex/gpt-6.2-astra", "deepseek-official"),
    { provider: "zhouzhijun", model: "codex/gpt-6.2-astra" },
  );
  assert.deepEqual(
    models.parseDshModelString("deepseek-v4-pro", "deepseek-official"),
    { provider: "deepseek-official", model: "deepseek-v4-pro" },
  );
});

test("mapDshReasoningEffort：Nova 档位映射到 dsh 档位 id", () => {
  assert.equal(models.mapDshReasoningEffort("low"), "low");
  assert.equal(models.mapDshReasoningEffort("medium"), "high");
  assert.equal(models.mapDshReasoningEffort("high"), "high");
  assert.equal(models.mapDshReasoningEffort("xhigh"), "max");
  assert.equal(models.mapDshReasoningEffort("max"), "max");
  assert.equal(models.mapDshReasoningEffort("off"), "off");
  assert.equal(models.mapDshReasoningEffort("turbo"), undefined);
  assert.equal(models.mapDshReasoningEffort(undefined), undefined);
  assert.equal(models.mapDshReasoningEffort(""), undefined);
});

const DESKTOP_PATCH_SAMPLE = `# 客户端 profile patch
- id: llm-pi-ai
  name: "@deepseek-ai/dsh-llm-pi-ai"
  config:
    providers:
      my-gw:
        displayName: My Gateway
        apiKeyEnv: MY_GW_API_KEY
        api: openai-completions
        baseURL: http://10.0.0.1:8090/v1
        models:
          - id: hs-deepseek-flash-latest
            name: hs-deepseek-flash-latest
          - id: my-model
            name: "My Model"
      plain:
        models:
          - id: m1
      think-gw:
        api: openai-completions
        baseURL: http://10.0.0.2/v1
        models:
          - id: t1
            name: Think One
            reasoningEfforts:
              off:
              high: high
          - id: t2
            reasoningEfforts: false
          - id: t3
            reasoningEfforts:
              low:
              medium: medium
              high: high
- id: agent-default-model
  name: "@deepseek-ai/dsh-agent-default-model"
  config:
    provider: my-gw
    model: hs-deepseek-flash-latest
- id: ui-chat
  config:
    transcriptView: standard
`;

test("parseDshPiAiProviders：提取 llm-pi-ai 原文块并列出客户端配置的模型", () => {
  const parsed = models.parseDshPiAiProviders(DESKTOP_PATCH_SAMPLE);
  assert.ok(parsed.providersBlock);
  assert.match(parsed.providersBlock!, /^- id: llm-pi-ai/m);
  assert.match(parsed.providersBlock!, /baseURL: http:\/\/10\.0\.0\.1:8090\/v1/);
  // 原文块到下一个顶层配置项（agent-default-model）为止
  assert.equal(parsed.providersBlock!.includes("agent-default-model"), false);
  assert.equal(parsed.providersBlock!.includes("ui-chat"), false);
  assert.deepEqual(parsed.models, [
    // 手写网关（带 api）未声明 reasoningEfforts → 不支持推理档位
    { id: "my-gw/hs-deepseek-flash-latest", reasoningEfforts: [] },
    { id: "my-gw/my-model", displayName: "My Model", reasoningEfforts: [] },
    // 目录型 provider（无 api）未声明 → 能力未知，不约束
    { id: "plain/m1" },
    // 显式声明：off/high → Nova 可用 medium/high（映射到 dsh high）
    {
      id: "think-gw/t1",
      displayName: "Think One",
      reasoningEfforts: ["medium", "high"],
    },
    // reasoningEfforts: false → 显式不支持
    { id: "think-gw/t2", reasoningEfforts: [] },
    // 声明 low/medium/high → Nova 可用 low/medium/high
    {
      id: "think-gw/t3",
      reasoningEfforts: ["low", "medium", "high"],
    },
  ]);
  assert.deepEqual(parsed.effortsByModel, {
    "my-gw/hs-deepseek-flash-latest": [],
    "my-gw/my-model": [],
    "think-gw/t1": ["off", "high"],
    "think-gw/t2": [],
    "think-gw/t3": ["low", "medium", "high"],
  });
});

test("parseDshPiAiProviders：没有 llm-pi-ai 配置时返回空", () => {
  assert.deepEqual(models.parseDshPiAiProviders("- id: other\n  config:\n"), {
    providersBlock: null,
    models: [],
    effortsByModel: {},
  });
});

test("parseAgentDefaultModelRow：从客户端 patch 读取默认模型", () => {
  assert.deepEqual(models.parseAgentDefaultModelRow(DESKTOP_PATCH_SAMPLE), {
    provider: "my-gw",
    model: "hs-deepseek-flash-latest",
  });
  assert.equal(models.parseAgentDefaultModelRow("- id: other\n"), null);
});
