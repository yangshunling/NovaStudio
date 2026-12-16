/**
 * 会话过程导出 —— Markdown 转录
 *
 * 输入是 getSessionWithHistory 返回的完整事件流：用户消息、正文、思考过程、
 * 工具调用与结果、错误 / 警告、token 用量。输出一份可直接分享的 Markdown。
 *
 * 取舍：
 * - 正文与思考过程不截断；
 * - 工具输入 / 输出可能非常大（整文件内容、整段日志），超过上限时截断并标注；
 * - 图片（粘贴的截图、工具返回的图片）只记录数量，不把 base64 写进文档；
 * - 流式增量（text_delta / thinking_delta）与 message_end 忽略：
 *   前者不是最终内容，后者与已收敛的块重复。
 */

import type { AgentEvent, Message, Session } from "../../shared/types";
import {
  translate,
  type Locale,
  type TranslationKey,
  type TranslationParams,
} from "../../shared/i18n/index.ts";

/** 单个工具输入 / 输出的最大字符数：避免一份导出被日志撑到几十 MB */
const MAX_BLOCK_CHARS = 20_000;
const FENCE = "````";

interface TranscriptOptions {
  /** Agent 展示名；未知时回退到 id */
  agentName: string;
  /** 消息里出现的员工 id → 名称 */
  employeeNames: Record<string, string>;
  /** 导出语言；默认 zh-CN 以保持既有调用方与测试兼容 */
  locale?: Locale;
}

type T = (key: TranslationKey, params?: TranslationParams) => string;

function makeT(locale: Locale): T {
  return (key, params) => translate(locale, key, params);
}

export function formatSessionTranscript(
  session: Session,
  options: TranscriptOptions,
): string {
  const locale = options.locale ?? "zh-CN";
  const t = makeT(locale);
  const messages = session.messages ?? [];
  const lines: string[] = [
    `# ${session.title || t("shell.transcript.untitledSession")}`,
    "",
    t("shell.transcript.meta.sessionId", { id: session.id }),
    t("shell.transcript.meta.createdAt", {
      time: formatDateTime(session.createdAt),
    }),
    t("shell.transcript.meta.updatedAt", {
      time: formatDateTime(session.updatedAt),
    }),
    t("shell.transcript.meta.cwd", { path: session.cwd }),
    t("shell.transcript.meta.agent", { name: options.agentName }),
  ];

  if (session.employeeId) {
    lines.push(
      t("shell.transcript.meta.employee", {
        name: options.employeeNames[session.employeeId] ?? t("shell.transcript.unknownEmployee"),
      }),
    );
  }

  lines.push(
    t("shell.transcript.meta.messageCount", { count: messages.length }),
    "",
    t("shell.transcript.headerNote"),
    "",
  );

  if (messages.length === 0) {
    lines.push(t("shell.transcript.emptyMessages"));
    return `${lines.join("\n").trimEnd()}\n`;
  }

  for (const message of messages) {
    lines.push(
      "---",
      "",
      `## ${roleLabel(message, options, t)} · ${formatDateTime(message.timestamp)}`,
      "",
      renderEvents(message.content, t),
      "",
    );
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

/** 默认文件名：去掉 Windows / Unix 非法字符，保留一个可读的标题 */
export function transcriptFileName(
  title: string,
  locale: Locale = "zh-CN",
): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|\r\n\t]+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 80);
  return `${cleaned || translate(locale, "shell.transcript.defaultFileName")}.md`;
}

function roleLabel(message: Message, options: TranscriptOptions, t: T): string {
  if (message.role === "user") return t("shell.transcript.role.user");
  if (message.role === "system") return t("shell.transcript.role.system");
  if (message.employeeId) {
    const name = options.employeeNames[message.employeeId];
    return name
      ? t("shell.transcript.role.assistantNamed", { name })
      : t("shell.transcript.role.assistant");
  }
  return t("shell.transcript.role.assistant");
}

function renderEvents(events: AgentEvent[], t: T): string {
  const blocks: string[] = [];
  let imageCount = 0;

  for (const event of events) {
    switch (event.type) {
      case "text":
        if (event.content.trim()) blocks.push(event.content.trim());
        break;
      case "thinking":
        if (event.content.trim()) {
          blocks.push(
            [
              "<details>",
              `<summary>${t("shell.transcript.thinkingSummary")}</summary>`,
              "",
              event.content.trim(),
              "",
              "</details>",
            ].join("\n"),
          );
        }
        break;
      case "tool_call":
        blocks.push(renderToolCall(event, t));
        break;
      case "tool_result":
        blocks.push(renderToolResult(event, t));
        break;
      case "error":
        blocks.push(t("shell.transcript.eventError", { message: event.message }));
        break;
      case "warning":
        blocks.push(
          t("shell.transcript.eventWarning", { message: event.message }),
        );
        break;
      case "reference":
        blocks.push(renderReference(event, t));
        break;
      case "image":
        imageCount += 1;
        break;
      case "usage":
        // context 是单次 API 调用的上下文快照，会频繁出现；
        // 只记录每轮结束的汇总，避免导出被用量行刷屏。
        if (event.scope !== "context") {
          blocks.push(
            t("shell.transcript.usage", {
              input: event.inputTokens,
              output: event.outputTokens,
              cost:
                event.costUsd !== undefined
                  ? ` · $${event.costUsd.toFixed(4)}`
                  : "",
            }),
          );
        }
        break;
      default:
        // text_delta / thinking_delta / done / message_end：不是最终内容或与上重复
        break;
    }
  }

  if (imageCount > 0) {
    blocks.push(t("shell.transcript.imagesAttached", { count: imageCount }));
  }

  return blocks.length > 0
    ? blocks.join("\n\n")
    : t("shell.transcript.noExportableContent");
}

const REFERENCE_LABEL_KEYS: Record<
  Extract<AgentEvent, { type: "reference" }>["kind"],
  TranslationKey
> = {
  file: "shell.transcript.reference.kind.file",
  session: "shell.transcript.reference.kind.session",
  tool: "shell.transcript.reference.kind.tool",
  skill: "shell.transcript.reference.kind.skill",
  knowledge: "shell.transcript.reference.kind.knowledge",
};

function renderReference(
  event: Extract<AgentEvent, { type: "reference" }>,
  t: T,
): string {
  const lines = [
    t("shell.transcript.reference", {
      kind: t(REFERENCE_LABEL_KEYS[event.kind]),
      name: event.name,
    }),
  ];
  if (event.detail) lines.push(`> \`${event.detail}\``);
  return lines.join("\n");
}

function renderToolCall(
  event: Extract<AgentEvent, { type: "tool_call" }>,
  t: T,
): string {
  const parts = [t("shell.transcript.toolCall", { name: event.name })];
  if (event.target) {
    parts.push(t("shell.transcript.toolTarget", { target: event.target }));
  }
  const input = formatValue(event.input);
  if (input) parts.push("", fenced("json", input, t));
  return parts.join("\n");
}

function renderToolResult(
  event: Extract<AgentEvent, { type: "tool_result" }>,
  t: T,
): string {
  const parts = [
    t("shell.transcript.toolResult", {
      name: event.name,
      failed: event.isError ? t("shell.transcript.toolFailed") : "",
    }),
  ];
  if (event.output.trim()) parts.push("", fenced("text", event.output, t));
  if (event.images?.length) {
    parts.push(
      t("shell.transcript.toolImages", { count: event.images.length }),
    );
  }
  return parts.join("\n");
}

function formatValue(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function fenced(language: string, body: string, t: T): string {
  return `${FENCE}${language}\n${cap(body, t)}\n${FENCE}`;
}

function cap(text: string, t: T): string {
  if (text.length <= MAX_BLOCK_CHARS) return text;
  return t("shell.transcript.truncated", {
    text: text.slice(0, MAX_BLOCK_CHARS),
    count: text.length,
  });
}

function formatDateTime(ms: number): string {
  const date = new Date(ms);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(
    date.getSeconds(),
  )}`;
}
