/**
 * 工作流节点的执行报告
 *
 * 产物里的 `execution.md` 不再是“只有系统提示词 + 任务详情”的请求文件，
 * 而是这次调用 Claude（或其他 Agent）的完整现场：
 * - 运行 / 工作流 / 节点 / 员工 / 尝试等身份信息
 * - Agent 平台、模型、权限、Base URL 等本机配置快照
 * - 实际注入的 MCP / Skill / 知识库清单
 * - provider 真正启动子进程时的 argv、cwd、额外环境变量
 * - 告警、系统提示词、stdin 内容与执行结果
 *
 * 敏感值（API Key、TOKEN、SECRET 等）在写入前统一脱敏。
 */

import type { AgentInvocationInfo } from "../agents/types";
// 显式带 .ts：执行报告会被 node --test 直接加载，Node 的 ESM 解析需要扩展名
import { BASE_CHAT_NAME } from "../agents/chat-identity.ts";
import {
  intlLocaleOf,
  translate,
  type Locale,
  type TranslationKey,
} from "../../shared/i18n/index.ts";

type T = (key: TranslationKey, params?: Record<string, string | number>) => string;

function makeT(locale: Locale): T {
  return (key, params) => translate(locale, key, params);
}

export interface ExecutionReportKnowledgeBase {
  name: string;
  path: string;
  fileCount: number;
}

export interface ExecutionReportInput {
  runId: string;
  workflowId: string;
  workflowName: string;
  workspacePath: string;
  nodeId: string;
  nodeName: string;
  nodeType: string;
  /** null 表示节点使用通用助手（不绑定数字员工） */
  employeeId: string | null;
  employeeName: string | null;
  employeeRole: string;
  attempt: number;
  /** 该尝试内的修正轮次，从 1 开始 */
  round: number;
  /** initial / retry / revise */
  kind: string;
  maxRetries: number;
  maxRevisions: number;
  failureStrategy: string;
  reviewMode: string;
  startedAt: number;
  timeoutMinutes: number | null;
  sessionId: string | null;
  sessionRef: string | null;
  agentLabel: string;
  runtimeConfig: Record<string, string>;
  prepared: {
    configDir?: string | null;
    env?: Record<string, string>;
    envRemove?: string[];
    extraArgs?: string[];
    injected?: { mcpServers: string[]; skills: string[] };
  } | null;
  invocation: AgentInvocationInfo | null;
  knowledge: ExecutionReportKnowledgeBase[];
  warnings: string[];
  systemPrompt: string;
  prompt: string;
  outcome: {
    ok: boolean;
    exitCode: number;
    duration: number;
    aborted: boolean;
    error?: string;
  } | null;
  error: string | null;
}

const SECRET_KEY = /(token|secret|password|passwd|auth|api[-_]?key|access[-_]?key|credential)/i;

function formatTime(ts: number | null, locale: Locale): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleString(intlLocaleOf(locale), {
    hour12: false,
  });
}

function formatDurationMs(ms: number, t: T): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const seconds = Math.round(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return minutes > 0
    ? t("workflows.report.durationMinutesSeconds", { minutes, rest })
    : t("workflows.report.durationSeconds", { rest });
}

/** 表格单元格：避免值里的换行 / 竖线破坏 Markdown 表格 */
function cell(value: unknown): string {
  return String(value ?? "—")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, "<br>");
}

function maskEnv(env: Record<string, string> | undefined, t: T): string[] {
  if (!env) return [];
  return Object.entries(env).map(([key, value]) =>
    SECRET_KEY.test(key)
      ? t("workflows.report.hiddenEnv", { key, length: value.length })
      : `${key}=${value}`,
  );
}

/** 用比正文更长的反引号围栏，避免正文里的 ``` 提前结束代码块 */
function codeBlock(content: string, language = "text"): string {
  const longest = Math.max(
    3,
    ...(content.match(/`+/g) ?? []).map((run) => run.length),
  );
  const fence = "`".repeat(longest + 1);
  return `${fence}${language}\n${content}\n${fence}`;
}

function bullets(items: string[], empty: string): string {
  return items.length > 0 ? items.map((item) => `- ${item}`).join("\n") : empty;
}

function displayArg(arg: string): string {
  return /[\s"]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg;
}

function resultText(input: ExecutionReportInput, t: T): string {
  if (input.error) {
    return t("workflows.report.resultFailedException", { error: input.error });
  }
  if (!input.outcome) return t("workflows.report.resultPending");
  if (input.outcome.aborted) {
    return t("workflows.report.resultAborted", {
      duration: formatDurationMs(input.outcome.duration, t),
    });
  }
  if (!input.outcome.ok) {
    const detail = input.outcome.error
      ? input.outcome.error
      : `exit ${input.outcome.exitCode}`;
    return t("workflows.report.resultFailedWithDetail", { detail });
  }
  const state =
    input.outcome.exitCode === 0
      ? t("workflows.report.statusSucceeded")
      : t("workflows.report.statusFailed");
  const detail =
    input.outcome.exitCode === 0
      ? "exit 0"
      : input.outcome.error
        ? t("workflows.report.exitWithError", {
            code: input.outcome.exitCode,
            error: input.outcome.error,
          })
        : `exit ${input.outcome.exitCode}`;
  return t("workflows.report.resultLine", {
    state,
    detail,
    duration: formatDurationMs(input.outcome.duration, t),
  });
}

export function buildExecutionReport(
  input: ExecutionReportInput,
  locale: Locale = "zh-CN",
): string {
  const t = makeT(locale);
  const lines: string[] = [];

  lines.push(
    t("workflows.report.title"),
    "",
    t("workflows.report.noteContext"),
    t("workflows.report.noteRedacted"),
    "",
    t("workflows.report.basicInfo"),
    "",
    t("workflows.report.tableHeader"),
    "| --- | --- |",
    t("workflows.report.runIdRow", { value: cell(input.runId) }),
    t("workflows.report.workflowRow", { value: cell(input.workflowName) }),
    t("workflows.report.workflowIdRow", { value: cell(input.workflowId) }),
    t("workflows.report.nodeRow", { value: cell(input.nodeName) }),
    t("workflows.report.nodeIdRow", { value: cell(input.nodeId) }),
    t("workflows.report.nodeTypeRow", { value: cell(input.nodeType) }),
    t("workflows.report.executorRow", {
      value: cell(
        input.employeeId
          ? t("workflows.report.employeeWithId", {
              name: input.employeeName ?? t("workflows.report.unknownEmployee"),
              id: input.employeeId,
            })
          : t("workflows.report.genericAssistant", { name: BASE_CHAT_NAME }),
      ),
    }),
    t("workflows.report.employeeRoleRow", {
      value: cell(input.employeeRole || "—"),
    }),
    t("workflows.report.attemptRow", {
      attempt: input.attempt,
      maxRetries: input.maxRetries,
    }),
    t("workflows.report.kindRow", {
      value: cell(
        input.kind === "revise"
          ? t("workflows.report.kindRevise")
          : input.kind === "retry"
            ? t("workflows.report.kindRetry")
            : t("workflows.report.kindInitial"),
      ),
    }),
    t("workflows.report.roundRow", {
      round: input.round,
      maxRevisions: input.maxRevisions,
    }),
    t("workflows.report.failureStrategyRow", {
      value: cell(input.failureStrategy),
    }),
    t("workflows.report.reviewModeRow", { value: cell(input.reviewMode) }),
    t("workflows.report.sessionIdRow", {
      value: cell(input.sessionId ?? t("workflows.report.notCreated")),
    }),
    t("workflows.report.cliSessionIdRow", {
      value: cell(input.sessionRef ?? t("workflows.report.notPersisted")),
    }),
    t("workflows.report.workspaceRow", { value: cell(input.workspacePath) }),
    t("workflows.report.startedAtRow", {
      value: cell(formatTime(input.startedAt, locale)),
    }),
    t("workflows.report.timeoutRow", {
      value: input.timeoutMinutes
        ? t("workflows.report.timeoutValue", {
            minutes: input.timeoutMinutes,
          })
        : t("workflows.report.defaultTimeout"),
    }),
    t("workflows.report.resultRow", {
      value: cell(resultText(input, t)),
    }),
    "",
  );

  lines.push(
    t("workflows.report.agentConfig"),
    "",
    t("workflows.report.tableHeader"),
    "| --- | --- |",
  );
  lines.push(t("workflows.report.agentRow", { value: cell(input.agentLabel) }));
  const runtimeEntries = Object.entries(input.runtimeConfig);
  if (runtimeEntries.length === 0) {
    lines.push(t("workflows.report.localConfigRow"));
  } else {
    for (const [key, value] of runtimeEntries) {
      lines.push(`| ${cell(key)} | ${cell(value)} |`);
    }
  }
  lines.push("");

  const none = t("workflows.report.none");
  const injected = input.prepared?.injected;
  lines.push(
    t("workflows.report.injected"),
    "",
    t("workflows.report.mcpSection", {
      count: injected?.mcpServers.length ?? 0,
    }),
    "",
    injected ? bullets(injected.mcpServers, none) : t("workflows.report.mcpMissing"),
    "",
    t("workflows.report.skillsSection", {
      count: injected?.skills.length ?? 0,
    }),
    "",
    injected ? bullets(injected.skills, none) : t("workflows.report.skillsMissing"),
    "",
    t("workflows.report.knowledgeSection", {
      count: input.knowledge.length,
    }),
    "",
    input.knowledge.length > 0
      ? bullets(
          input.knowledge.map((base) =>
            t("workflows.report.knowledgeItem", {
              name: base.name,
              path: base.path,
              count: base.fileCount,
            }),
          ),
          none,
        )
      : none,
    "",
  );

  lines.push(t("workflows.report.actualArgs"), "");
  if (input.invocation) {
    const { invocation } = input;
    // provider 的 args 通常已包含可执行文件；没有时补上，避免命令行重复
    const argv =
      invocation.args[0] === invocation.command
        ? invocation.args
        : [invocation.command, ...invocation.args];
    const commandLine = argv.map(displayArg).join(" ");
    lines.push(
      t("workflows.report.commandLineLabel"),
      "",
      codeBlock(commandLine),
      "",
      t("workflows.report.argvLabel"),
      "",
      codeBlock(argv.map((arg, index) => `[${index}] ${arg}`).join("\n")),
      "",
      t("workflows.report.cwd", { cwd: invocation.cwd }),
      t("workflows.report.stdin", { value: invocation.stdin ?? none }),
      "",
    );

    const envLines = maskEnv(invocation.env, t);
    lines.push(
      t("workflows.report.extraEnv"),
      "",
      bullets(envLines, none),
      "",
      t("workflows.report.removedEnv"),
      "",
      bullets(invocation.envRemove ?? [], none),
      "",
    );

    if (invocation.notes?.length) {
      lines.push(
        t("workflows.report.notes"),
        "",
        bullets(invocation.notes, none),
        "",
      );
    }
  } else {
    lines.push(t("workflows.report.noInvocation"), "");
    if (input.prepared?.extraArgs?.length) {
      lines.push(
        t("workflows.report.providerExtraArgs"),
        "",
        codeBlock(input.prepared.extraArgs.join("\n")),
        "",
      );
    }
  }

  if (input.prepared?.configDir) {
    lines.push(
      t("workflows.report.runtimeDir", { path: input.prepared.configDir }),
      "",
    );
  }

  lines.push(
    t("workflows.report.warnings"),
    "",
    bullets(input.warnings, none),
    "",
    t("workflows.report.systemPrompt"),
    "",
    input.systemPrompt.trim() ? codeBlock(input.systemPrompt) : none,
    "",
    t("workflows.report.taskInput"),
    "",
    codeBlock(input.prompt),
    "",
  );

  return lines.join("\n");
}
