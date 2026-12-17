/**
 * 记忆自动归档 — 纯函数（主进程 / 测试共用）
 *
 * - 关键词门禁：本轮用户消息命中偏好信号词才继续；
 * - 归纳 prompt 与 JSON Schema；
 * - 模型输出解析（ops 数组）。
 *
 * 真正的模型调用、宿主校验与落库在主进程 memory/archive.ts。
 */

import { GLOBAL_MEMORY_KINDS } from "./memory.ts";
import type { MemoryKind } from "./types/memory.ts";

/** 偏好信号关键词（多字词优先，避免「别」这类单字误伤「特别 / 区别」） */
export const MEMORY_TRIGGER_KEYWORDS: readonly string[] = [
  // 偏好 / 长期
  "以后",
  "接下来",
  "往后",
  "每次",
  "总是",
  "一律",
  "默认",
  // 禁止
  "不要",
  "别用",
  "别写",
  "别再",
  "别总",
  "别加",
  "别把",
  "禁止",
  "避免",
  "不许",
  // 要求
  "必须",
  "记得",
  "记住",
  "务必",
  "一定要",
  // 习惯 / 身份
  "我习惯",
  "我喜欢",
  "我是",
  "我们这边",
  // 工具 / 方式
  "请用",
  "优先",
  "统一用",
  // 英文常见表达
  "from now on",
  "always",
  "never",
  "prefer",
  "remember",
  "do not",
  "don't",
];

/** 返回命中的关键词；未命中返回 null */
export function matchMemoryTrigger(text: string): string | null {
  if (!text) return null;
  const lower = text.toLowerCase();
  for (const keyword of MEMORY_TRIGGER_KEYWORDS) {
    if (lower.includes(keyword.toLowerCase())) return keyword;
  }
  return null;
}

export interface MemoryArchivePromptInput {
  currentUser: string;
  currentAssistant: string;
  previousUser?: string;
  previousAssistant?: string;
  existing: ReadonlyArray<{ id: string; kind: MemoryKind; content: string }>;
}

const KIND_DESCRIPTIONS: Record<MemoryKind, string> = {
  identity: "身份与背景：称呼、职业/领域背景、专业水平",
  communication: "沟通与表达：语言、语气、篇幅、结构、格式、术语偏好",
  collaboration: "协作方式：何时直接动手/先确认、歧义处理、进度汇报方式",
  feedback: "纠偏与红线：用户纠正过的做法、质量要求、明确禁止项",
  output: "产出与规范：文档/报告/代码/提交信息的默认风格与模板习惯",
  environment: "环境与工具：系统/Shell、常用语言、包管理/命令默认值",
  other: "其他：无法归入以上分类但确属稳定通用的偏好",
};

function existingMemoryLine(memory: {
  id: string;
  kind: MemoryKind;
  content: string;
}): string {
  return `- [${memory.id}] (${memory.kind}) ${memory.content}`;
}

/** 组装一次自动归档的完整 prompt */
export function buildMemoryArchivePrompt(
  input: MemoryArchivePromptInput,
): string {
  const kindLines = GLOBAL_MEMORY_KINDS.map(
    (kind) => `- ${kind}：${KIND_DESCRIPTIONS[kind]}`,
  ).join("\n");

  const existingBlock =
    input.existing.length > 0
      ? input.existing.map(existingMemoryLine).join("\n")
      : "（暂无已有记忆）";

  const previousParts: string[] = [];
  if (input.previousUser?.trim()) {
    previousParts.push(`用户：${input.previousUser.trim()}`);
  }
  if (input.previousAssistant?.trim()) {
    previousParts.push(`助手：${input.previousAssistant.trim()}`);
  }
  const previousBlock =
    previousParts.length > 0
      ? previousParts.join("\n\n")
      : "（无上一轮对话）";

  return [
    "你是 Nova 的全局记忆整理助手。请从对话中归纳用户稳定、通用的长期偏好，并与已有记忆去重。",
    "",
    "## 分类（kind 必须从以下 7 个值中选择）",
    kindLines,
    "",
    "## 当前已有的全局记忆（供语义对比）",
    existingBlock,
    "",
    "## 上一轮问答（仅用于消歧指代，不作为新信号来源）",
    previousBlock,
    "",
    "## 本轮问答（核心依据）",
    `用户：${input.currentUser.trim()}`,
    "",
    `助手：${input.currentAssistant.trim() || "（无回复）"}`,
    "",
    "## 判定规则",
    "1. 只记录对所有回答者、所有项目都成立的稳定偏好或纠偏反馈；",
    "2. 不记：密钥/密码/Token、个人敏感信息、一次性任务状态、临时上下文、项目/代码库专属事实、助手自己说的话；",
    "3. 如果本轮没有值得记录的偏好，返回 {\"ops\": []}，不要硬凑；",
    "4. 一条记忆只表达一个原子偏好，用中文一句完整的话，不超过 200 字；",
    "5. 归纳候选偏好后，先判断分类，再与【当前已有的全局记忆】中**同一分类**的条目做语义对比（不是字面匹配，而是意思是否相同）：",
    "   - 没有语义等价的条目 → op=\"add\"，targetId 填 \"\"；",
    "   - 同一个偏好但新表述更准确 / 更完整 → op=\"update\"，targetId 填对应已有条目 id；",
    "   - 同一个偏好的不同侧面可以整合成一句更完整的表述 → op=\"merge\"，targetId 填对应已有条目 id；",
    "   - 已有等价内容，或候选只是重复 → op=\"skip\"，targetId 填对应已有条目 id（没有则填 \"\"）；",
    "6. 不得把不同主题的偏好合并成一条；不得用新候选替换语义不同的已有条目；",
    "7. importance 取 1-5（5 最重要）；confidence 取 0-1；reason 用一句话说明本次决策理由。",
    "",
    "## 输出",
    "只输出一个符合给定 JSON Schema 的对象：{\"ops\": [...]}，不要输出任何额外文字。",
  ].join("\n");
}

export const MEMORY_ARCHIVE_SCHEMA = {
  type: "object",
  properties: {
    ops: {
      type: "array",
      description: "本次归纳产生的记忆操作，每条候选记忆一个 op",
      items: {
        type: "object",
        properties: {
          op: {
            type: "string",
            enum: ["add", "update", "merge", "skip"],
          },
          targetId: {
            type: "string",
            description: "update / merge / skip 时对应的已有记忆 id；add 时为空字符串",
          },
          kind: {
            type: "string",
            enum: [...GLOBAL_MEMORY_KINDS],
            description: "记忆分类",
          },
          content: {
            type: "string",
            description: "单条原子偏好，≤200 字；skip 时可留空",
          },
          importance: {
            type: "integer",
            minimum: 1,
            maximum: 5,
          },
          confidence: {
            type: "number",
            minimum: 0,
            maximum: 1,
          },
          reason: {
            type: "string",
            description: "本次决策理由",
          },
        },
        required: ["op"],
        additionalProperties: false,
      },
    },
  },
  required: ["ops"],
  additionalProperties: false,
} as const;

export type MemoryArchiveOpName = "add" | "update" | "merge" | "skip";

export interface MemoryArchiveOp {
  op: MemoryArchiveOpName;
  targetId: string | null;
  kind: unknown;
  content: unknown;
  importance: unknown;
  confidence: unknown;
  reason: string;
}

const VALID_OPS = new Set<MemoryArchiveOpName>([
  "add",
  "update",
  "merge",
  "skip",
]);

function toText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * 解析模型返回（JSON 文本，可能带代码块围栏或夹带少量说明）。
 * 解析失败抛错，由调用方记录失败任务；单条 op 形状问题由宿主校验逐条跳过。
 */
export function parseMemoryArchiveOps(raw: string): MemoryArchiveOp[] {
  let text = (raw ?? "").trim();
  if (!text) throw new Error("memory archive: empty response");

  const fence = text.match(/^```(?:json)?\s*([\s\S]*?)```$/i);
  if (fence) text = fence[1].trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end <= start) {
      throw new Error("memory archive: response is not JSON");
    }
    parsed = JSON.parse(text.slice(start, end + 1));
  }

  const opsRaw = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object"
      ? (parsed as { ops?: unknown }).ops
      : undefined;
  if (!Array.isArray(opsRaw)) {
    throw new Error("memory archive: missing ops array");
  }

  const ops: MemoryArchiveOp[] = [];
  for (const item of opsRaw) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const op = toText(record.op) as MemoryArchiveOpName;
    if (!VALID_OPS.has(op)) continue;
    const target = toText(record.targetId).trim();
    ops.push({
      op,
      targetId: target ? target : null,
      kind: record.kind,
      content: record.content,
      importance: record.importance,
      confidence: record.confidence,
      reason: toText(record.reason).trim(),
    });
  }
  return ops;
}
