/**
 * Claude Code provider
 *
 * Claude Code 是 Anthropic 的终端 AI 编码智能体。
 * 支持 stream-json 流式事件输出与 --resume 会话恢复。
 *
 * CLI 用法（claude 2.1.316，基于 --help 与实跑输出确认）：
 *   首次调用：claude -p --output-format stream-json --verbose --include-partial-messages
 *   恢复会话：claude -p --resume <session_id> --output-format stream-json --verbose ...
 *   prompt 通过 stdin 传入（含换行，不能作为命令行参数）；
 *   系统提示词写入临时文件后用 --append-system-prompt-file 传入。
 *   检测安装：claude --version
 *   工作目录：claude 无 -C 选项，通过进程的 cwd 设置
 *   模型选择：--model
 *   权限模式：--permission-mode（会话级快照，settings 名 default 映射为 CLI 名 manual）；
 *            无法识别时退回 CLI 读取本机 settings.json 的 permissions.defaultMode
 *
 * 两个开关的取舍（都只影响本包，宿主不知情）：
 *   --verbose              -p 模式下输出 stream-json 需要它，否则 claude 直接拒绝
 *   --include-partial-messages  提供 content_block_delta 增量，界面才有打字机效果；
 *                          最终内容仍由 assistant 权威消息收敛（见 parse.ts）
 *
 * 会话 id（uuid）直接可复用，历史回放靠读 CLI 侧 JSONL 文件（见 sessions.ts）
 */

import { existsSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { homedir, tmpdir } from "os";
import { join } from "path";
import type {
  AgentProvider,
  CompleteOptions,
  RunOptions,
  RunSession,
} from "../types";
import { startLineRun } from "../line-run";
import { execCli, spawnChild, type Transport } from "../transport";
import { trackChildProcess } from "../child-processes";
import { probeVersion } from "../probe";
import { manifest } from "./manifest";
import { createStreamDecoder } from "./parse";
import { buildUserInput } from "./input";
import { buildAbortControlLines } from "./control";
import { createLineStartsResolver } from "./file-lines";
import { prepareClaudeChatRun } from "./chat-runtime";
import { prepareClaudeWorkflowRun } from "./prepare";
import { getClaudeSettingsView } from "./settings";
import { encodeControlResponse, toCliPermissionMode } from "./permission";
import { DEFAULT_PERMISSION_MODE } from "../../../shared/permission";
import { formatModelEntry } from "./models";
import { isEffortLevel } from "../../../shared/effort";
import { checkClaudeUpgrade, installClaude, upgradeClaude } from "./upgrade";
import {
  deleteSession as deleteSessionFile,
  fileVersion,
  locateSessionFile,
  readHistory as readHistoryFile,
  readSubagentTranscript as readSubagentTranscriptFile,
} from "./sessions";
import { errorMessage } from "../../../shared/error";
import { t } from "../../i18n";

const BIN = "claude";

/**
 * 是否支持 --forward-subagent-text（把子代理文本 / 思考 / 工具调用带
 * parent_tool_use_id 转发到主事件流）。较旧版本没有该开关，传了会直接拒绝启动，
 * 因此在 detect 时探测一次并缓存；未知时保持保守（不传），子代理仍显示为卡片。
 */
let forwardSubagentText = false;
let forwardProbeStarted = false;
function probeForwardSubagentText(): void {
  if (forwardProbeStarted) return;
  forwardProbeStarted = true;
  void execCli([BIN, "--help"], 5_000)
    .then((help) => {
      forwardSubagentText = help.includes("--forward-subagent-text");
    })
    .catch(() => {
      forwardSubagentText = false;
    });
}

/**
 * 系统提示词落成临时文件。
 *
 * Windows 下经 cmd.exe 启动时，命令行参数中的换行会把整条命令截断，
 * 多行提示词因此不能作为参数传递。返回文件路径与清理函数。
 */
function writeSystemPromptFile(prompt: string): {
  path: string;
  cleanup: () => void;
} {
  const dir = mkdtempSync(join(tmpdir(), "novastudio-system-"));
  const path = join(dir, "system.md");
  writeFileSync(path, prompt, "utf8");
  return {
    path,
    cleanup: () => {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // 清理失败不影响运行结果
      }
    },
  };
}

/** 一次性文本生成的默认超时：提交信息等小任务不应无限等待 */
const COMPLETE_TIMEOUT_MS = 120_000;
/** 一次性生成只保留诊断尾部，避免异常输出占满内存 */
const COMPLETE_STDERR_LIMIT = 4000;
/** stdout 上限：异常刷屏时只保留尾部，避免撑爆内存 */
const COMPLETE_STDOUT_LIMIT = 2 * 1024 * 1024;

/**
 * 解析 `--output-format json` 的结果。
 *
 * 正常输出是单个 JSON 对象，结构化结果在 structured_output 里；
 * 个别版本只填 result（内容是 JSON 文本）。诊断信息混入 stdout 时，
 * 从后往前找最后一个可解析的对象行，避免一行告警毁掉整次生成。
 */
function parseJsonCompleteOutput(stdout: string): string {
  const trimmed = stdout.trim();
  const candidates = [trimmed, ...trimmed.split(/\r?\n/).reverse()];
  for (const candidate of candidates) {
    const text = candidate.trim();
    if (!text.startsWith("{")) continue;
    try {
      const value = JSON.parse(text) as Record<string, unknown>;
      if (value.structured_output !== undefined && value.structured_output !== null) {
        return JSON.stringify(value.structured_output);
      }
      if (typeof value.result === "string") return value.result;
    } catch {
      // 不是完整 JSON：继续尝试下一行
    }
  }
  // 完全解析失败：原样返回，调用方按纯文本处理
  return trimmed;
}

/**
 * 一次性文本生成。
 *
 * 与 start() 的差别：
 * - --output-format text / json：只要最终文本或结构化结果，不解析事件流
 * - --json-schema：调用方给了 schema 时，要求模型输出符合 schema 的对象
 * - --tools ""：禁用全部内置工具，模型不能读写仓库
 * - --no-session-persistence：不落盘会话，不污染用户历史
 */
function completeOnce(opts: CompleteOptions): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const limit = opts.timeoutMs ?? COMPLETE_TIMEOUT_MS;
    let stdout = "";
    let stderr = "";
    let settled = false;
    let transport: Transport | null = null;
    let timer: NodeJS.Timeout | null = null;
    let removeAbortListener: (() => void) | null = null;
    /** 注销一次性子进程登记（退出清理表） */
    let untrack: (() => void) | null = null;

    const settle = (action: () => void) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      removeAbortListener?.();
      action();
      untrack?.();
      untrack = null;
    };

    timer = setTimeout(() => {
      settle(() => {
        transport?.kill();
        reject(
          new Error(
            t("agents.error.generateTimeout", {
              seconds: Math.round(limit / 1000),
            }),
          ),
        );
      });
    }, limit);

    /*
     * 有 jsonSchema 时改用 JSON 输出：CLI 会把模型结果约束成 schema 对象，
     * 并在结果对象的 structured_output 字段里返回。
     */
    const jsonSchema = opts.jsonSchema;
    transport = spawnChild(
      [
        BIN,
        "-p",
        "--output-format",
        jsonSchema ? "json" : "text",
        // 空字符串表示禁用全部内置工具
        "--tools",
        "",
        "--no-session-persistence",
        ...(jsonSchema
          ? ["--json-schema", JSON.stringify(jsonSchema)]
          : []),
      ],
      opts.cwd,
      undefined,
      undefined,
      {
        onData: (chunk) => {
          stdout += chunk;
          if (stdout.length > COMPLETE_STDOUT_LIMIT) {
            stdout = stdout.slice(-COMPLETE_STDOUT_LIMIT);
          }
          opts.onChunk?.(chunk);
        },
        onStderr: (chunk) => {
          stderr = (stderr + chunk).slice(-COMPLETE_STDERR_LIMIT);
        },
        onExit: (code) => {
          if (code === 0) {
            settle(() =>
              resolve(jsonSchema ? parseJsonCompleteOutput(stdout) : stdout.trim()),
            );
          } else {
            settle(() =>
              reject(
                new Error(
                stderr.trim() ||
                  t("agents.error.claudeExitCode", { code }),
              ),
              ),
            );
          }
        },
      },
    );

    untrack = trackChildProcess(transport);

    /*
     * 取消信号在 spawn 之后注册：这样 abort 时一定已经拿到真实进程，
     * 不会出现「已 reject 但子进程仍在跑」的泄漏。
     */
    const signal = opts.signal;
    if (signal) {
      if (signal.aborted) {
               settle(() => {
          transport.kill();
          reject(new Error(t("agents.error.canceled")));
        });
        return;
      }
      const onAbort = () => {
        settle(() => {
          transport?.kill();
          reject(new Error(t("agents.error.canceled")));
        });
      };
      signal.addEventListener("abort", onAbort);
      removeAbortListener = () => signal.removeEventListener("abort", onAbort);
    }

    transport.writeInput(opts.prompt);
  });
}

export const provider: AgentProvider = {
  manifest,

  detect: async () => {
    const status = await probeVersion(BIN);
    if (status.installed) probeForwardSubagentText();
    return status;
  },

  checkUpgrade: () => checkClaudeUpgrade(),

  install: (onProgress) => installClaude(onProgress),

  upgrade: (onProgress) => upgradeClaude(onProgress),

  configInfo() {
    const configPath =
      process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
    return {
      configPath,
      configExists: existsSync(configPath),
      configNote: t("agents.runtimeConfig.configNote"),
    };
  },

  /** 运行产物用的本机配置快照：只包含可展示值，API Key 已脱敏 */
  describeRuntimeConfig() {
    try {
      const view = getClaudeSettingsView();
      const config: Record<string, string> = {
        [t("agents.runtimeConfig.settingsFile")]: view.settingsPath,
        [t("agents.runtimeConfig.defaultModel")]:
          formatModelEntry(view.defaultModel) ||
          t("agents.runtimeConfig.defaultModelUnset"),
        [t("agents.runtimeConfig.effortLevel")]:
          view.effortLevel || t("agents.runtimeConfig.effortLevelUnset"),
        [t("agents.runtimeConfig.permissionMode")]: view.permissionMode,
        "Base URL": view.baseUrl || t("agents.runtimeConfig.officialDefault"),
        "API Key": view.hasApiKey
          ? view.apiKeyHint
          : t("agents.runtimeConfig.notConfigured"),
      };
      for (const [alias, entry] of Object.entries(view.modelAliases)) {
        const formatted = formatModelEntry(entry);
        if (formatted) {
          config[t("agents.runtimeConfig.modelAlias", { alias })] = formatted;
        }
      }

      /*
       * 宿主进程里的 ANTHROPIC_* / CLAUDE_* / MCP_* 会继承给 CLI，
       * 经常是“配置没错但行为不对”的真正原因。这里一并记录，敏感值脱敏。
       */
      const secret = /(token|secret|password|passwd|auth|api[-_]?key|access[-_]?key|credential)/i;
      for (const [key, value] of Object.entries(process.env)) {
        if (!value || !/^(ANTHROPIC|CLAUDE|MCP)_/i.test(key)) continue;
        config[t("agents.runtimeConfig.hostEnv", { key })] = secret.test(key)
          ? t("agents.runtimeConfig.hidden", { length: value.length })
          : value;
      }
      return config;
    } catch (err) {
      return {
        [t("agents.runtimeConfig.readFailed")]: errorMessage(err),
      };
    }
  },

  /** 新会话 / 无工具栏运行的默认权限：读 settings.json，未配置时用 Nova 默认 */
  defaultPermissionMode() {
    try {
      return getClaudeSettingsView().permissionMode;
    } catch {
      return DEFAULT_PERMISSION_MODE;
    }
  },

  prepareRun(input) {
    return prepareClaudeWorkflowRun(input);
  },

  prepareChatRun(input) {
    return prepareClaudeChatRun(input);
  },

  start(opts: RunOptions): RunSession {
    // prompt 不放进命令行：Windows 上含换行的参数会被 cmd.exe 截断，
    // 后半段开关（--output-format / --mcp-config 等）会整个丢失。
    const args = [
      BIN,
      "-p",
      "--output-format",
      "stream-json",
      "--verbose",
      "--include-partial-messages",
    ];
    if (opts.sessionRef) args.push("--resume", opts.sessionRef);
    // 子代理详情实时转发（只在支持该开关的新版本 CLI 上启用）
    if (forwardSubagentText) args.push("--forward-subagent-text");

    /*
     * 会话级权限：宿主已把「会话快照 / Agent 默认值」解析成 settings 命名，
     * 这里只做 CLI 名字映射。无法识别的值不传，退回 CLI 读取本机配置。
     */
    const cliPermissionMode = toCliPermissionMode(opts.permissionMode);
    if (cliPermissionMode) {
      args.push("--permission-mode", cliPermissionMode);
    }

    /*
     * 会话级模型覆盖：只影响本次进程，不写回 settings.json。
     * 未指定时不传，继续由 CLI 读取本机配置的 ANTHROPIC_MODEL / 别名。
     * 空字符串会被 CLI 当作非法值，因此清洗后再判断。
     */
    const model = opts.model?.trim();
    if (model) {
      args.push("--model", model);
    }

    /*
     * 会话级推理档位覆盖：只影响本次进程，不写回 settings.json。
     * 未指定时不传，由 CLI 读取 settings.json 的 effortLevel 或按模型推荐档位决定。
     */
    const effort = opts.effort?.trim();
    const cliEffort = effort && isEffortLevel(effort) ? effort : null;
    if (cliEffort) {
      args.push("--effort", cliEffort);
    }

    /*
     * 交互式工具授权与用户询问：只要带 UI 的聊天运行就启用。
     *
     * 不能再用 modeMayAsk 收窄：`bypassPermissions`（Nova 默认）下普通工具
     * 仍自动放行，但 CLI 只有在挂上 `--permission-prompt-tool stdio` 后才会
     * 把 AskUserQuestion 工具暴露给模型，并通过控制通道把问卷发给宿主。
     * `dontAsk` / `plan` 由 CLI 自己决定是否拒绝或转发。
     *
     * CLI 会把 can_use_tool 发到 stdout 的控制通道，宿主必须把
     * control_response 写回同一根 stdin，因此还要强制 stream-json 输入
     * 并保持 stdin 打开。
     */
    const interactive = opts.allowPermissionPrompts === true;
    if (interactive) args.push("--permission-prompt-tool", "stdio");

    /*
     * stream-json 输入的两种触发条件：
     * - 带图片：text 格式只能传纯文本，图片必须是 content block
     * - 交互授权：控制应答要写回 stdin
     * CLI 要求该输入格式与 stream-json 输出搭配（输出格式本来就是）。
     */
    /*
     * 统一使用 stream-json 输入并保持 stdin 打开：
     * 控制应答（权限询问）和中断控制请求（stop_task / interrupt）都要写回
     * 同一根 stdin；收到 result 行后仍由 line-run 关闭 stdin 让 CLI 正常退出。
     */
    const streamInput = true;
    args.push("--input-format", "stream-json");

    // 系统提示词同样是多行文本，写入临时文件后用 --append-system-prompt-file
    const systemPrompt = opts.opts?.systemPrompt;
    const systemPromptFile = systemPrompt
      ? writeSystemPromptFile(systemPrompt)
      : null;
    if (systemPromptFile) {
      args.push("--append-system-prompt-file", systemPromptFile.path);
    }

    // 工作流隔离参数（--mcp-config 等）由 prepareRun 通过 extraArgs 注入
    if (opts.extraArgs?.length) args.push(...opts.extraArgs);

    // 启动前把精确的调用信息交给宿主，写入运行产物
    opts.onInvocation?.({
      command: BIN,
      args: [...args],
      cwd: opts.cwd,
      stdin: streamInput
        ? t("agents.invocation.stdinStreamJson")
        : t("agents.invocation.stdinPrompt"),
      env: opts.env,
      envRemove: opts.envRemove,
      notes: [
        t("agents.invocation.promptViaStdinNote"),
        streamInput ? t("agents.invocation.streamInputNote") : "",
        interactive ? t("agents.invocation.interactiveNote") : "",
        systemPromptFile ? t("agents.invocation.systemPromptNote") : "",
        model
          ? t("agents.invocation.modelFromSession", { model })
          : t("agents.invocation.defaultModelNote"),
        cliEffort
          ? t("agents.invocation.effortFromSession", { effort: cliEffort })
          : "",
        cliPermissionMode
          ? t("agents.invocation.permissionFromSession", {
              mode: cliPermissionMode,
            })
          : t("agents.invocation.defaultPermissionNote"),
      ].filter(Boolean) as string[],
    });

    const session = startLineRun(
      {
        args,
        cwd: opts.cwd,
        // prompt 通过 stdin 传入，参数里只剩单行开关与路径，
        // Windows 下由 transport 显式经 cmd.exe 解析 .cmd 入口。
        // stream-json 本身逐行输出，不需要 TTY 也能实时流式。
        stdin: buildUserInput(opts.prompt, opts.images, streamInput),
        // stdin 保持打开以支持 control_request；收到 result 行再关闭
        keepStdinOpen: true,
        abortControlLines: buildAbortControlLines,
        onControlMessage: opts.onControl,
        timeoutMs: opts.timeoutMs,
        env: opts.env,
        envRemove: opts.envRemove,
        // 每次运行新建解码器：它记住本次运行内 tool_use id → 工具名，
        // 让随后到达的 tool_result 能补上工具名。
        // 所有工具（含 Bash 等命令类）都进入事件流，聊天、任务中心与
        // 工作流运行记录看到的是同一条完整执行链路。
        // 行号定位需要 cwd：Edit / MultiEdit 的 old_string 要在磁盘上的
        // 改动前文件里找位置，供聊天里的 diff 展示真实行号
        decodeLine: createStreamDecoder({
          resolveLineStarts: createLineStartsResolver(opts.cwd),
        }),
      },
      opts,
    );

    if (systemPromptFile) {
      void session.done.finally(systemPromptFile.cleanup);
    }

    if (!interactive) return session;

    /*
     * 语义层应答：AgentService 只调 respondPermission，不感知
     * control_response 的 wire shape。
     */
    return {
      done: session.done,
      get aborted() {
        return session.aborted;
      },
      abort: () => session.abort(),
      respondPermission(requestId, decision) {
        if (!session.respondControl) return false;
        return session.respondControl(
          encodeControlResponse(requestId, decision),
        );
      },
    };
  },

  /** 一次性文本生成（提交信息等宿主内部任务） */
  complete: completeOnce,

  /** claude --resume 收的就是会话 id，无需规范化 */
  normalizeSessionRef(rawId) {
    return rawId;
  },

  /** 会话文件是文件，用 mtime 作为版本号，命中率极高 */
  async historyVersion(ref, ctx) {
    return fileVersion(ref, ctx.cwd, ctx.configDir);
  },

  async readHistory(ref, ctx) {
    return readHistoryFile(ref, ctx.cwd, ctx.configDir);
  },

  async deleteSession(ref, ctx) {
    await deleteSessionFile(ref, ctx.cwd, ctx.configDir);
  },

  /** 原始 JSONL 路径：`@` 会话引用只传路径，由 Agent 自己读取 */
  async sessionFilePath(ref, ctx) {
    return locateSessionFile(ctx.cwd, ref, ctx.configDir);
  },

  /** 子代理完整对话：详情抽屉懒加载，读取 <sessionId>/subagents/agent-<id>.jsonl */
  async readSubagentTranscript(ref, ctx, agentId) {
    return readSubagentTranscriptFile(ref, ctx.cwd, ctx.configDir, agentId);
  },
};
