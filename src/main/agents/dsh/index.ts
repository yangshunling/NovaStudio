/**
 * DeepSeek Harness provider
 *
 * 通过 `dsh headless --json` 驱动一次性任务：任务走 stdin（`-`），
 * 事件流是逐行 JSON（session / status / thinking / text / tool_call /
 * tool_result / final / error），`--session-id` 恢复已有会话，
 * `--permission-mode` 选择权限预设，`--approval-policy never` 拒绝需要
 * 人工批准的调用（headless 没有在线授权通道）。
 *
 * 两个 dsh 专属取舍（都只影响本包，宿主不知情）：
 * - launcher 标志（--patch）必须排在 app 参数（--json 等）之前：
 *   launcher 遇到第一个不认识的 token 就把剩余部分交给 app（见 dsh-cmdline）；
 * - headless profile 默认禁用托管凭证库（按环境变量 / .env 取 key）。
 *   Nova 是桌面客户端的伴生界面，用户已在 GUI 里保存的凭证理应可用，
 *   因此每次运行都用 --patch 叠加层重新启用 credentials / authorization /
 *   deepseek-account，读的仍是本机 $DSH_HOME/.credentials.yaml。
 *
 * 会话历史：dsh 的会话日志是多帧 zstd 压缩的 JSONL（Electron 内置 Node
 * 无 zstd API），宿主侧暂不从 CLI 侧回放历史；消息以 Nova SQLite 为权威，
 * 正常运行链路（prepareRunMessages）不会触发历史导入。
 */

import { existsSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import type { AgentEvent } from "../../../shared/types";
import type {
  AgentProvider,
  CompleteOptions,
  RunOptions,
  RunResult,
  RunSession,
} from "../types";
import { startLineRun } from "../line-run";
import { createLineBuffer, spawnChild, stripAnsi, type Transport } from "../transport";
import { trackChildProcess } from "../child-processes";
import { probeVersion } from "../probe";
import { errorMessage } from "../../../shared/error";
import { t } from "../../i18n";
import { manifest } from "./manifest";
import { dshHeadlessPatchPath, dshHome } from "./config";
import { createStreamDecoder } from "./parse";
import { deleteSessionDir } from "./sessions";
import { toDshPermissionMode } from "./permission";
import { prepareDshChatRun } from "./chat-runtime";
import {
  dshModelSupportedEfforts,
  listDshModelOptions,
  mapDshReasoningEffort,
  parseDshModelString,
  readDshDefaultModel,
  readDshDesktopProfile,
} from "./models";

const BIN = "dsh";

/** 一次性文本生成默认超时（标题 / 提交信息等小任务不应无限等待） */
const COMPLETE_TIMEOUT_MS = 120_000;
/** 一次性生成只保留诊断尾部 */
const COMPLETE_STDERR_LIMIT = 4000;

const CREDENTIALS_PATCH = [
  "- id: credentials",
  "  disabled: false",
  "- id: authorization",
  "  disabled: false",
  "- id: deepseek-account",
  "  disabled: false",
  "",
].join("\n");

/** 把凭证恢复叠加层落成临时文件；运行结束由调用方清理 */
function writeCredentialsPatch(): { path: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), "novastudio-dsh-"));
  const path = join(dir, "credentials.patch.yml");
  writeFileSync(path, CREDENTIALS_PATCH, "utf8");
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

/**
 * 工作流等未经 prepareChatRun 的入口会直接带 systemPrompt 进入 start：
 * 落成临时 AGENTS.md 并用 DSH_AGENTS_HOME 指过去，机制与聊天运行时一致。
 */
function writeTempAgentsHome(systemPrompt: string): { dir: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), "novastudio-dsh-agents-"));
  writeFileSync(join(dir, "AGENTS.md"), systemPrompt, "utf8");
  return {
    dir,
    cleanup: () => {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // 清理失败不影响运行结果
      }
    },
  };
}

/** headless 参数：launcher 标志在前，app 参数（--json 起）在后 */
function buildHeadlessArgs(
  patchPath: string,
  options: {
    sessionRef?: string | null;
    permissionPreset?: string;
    approvalPolicy?: "never";
    /** 运行叠加层（客户端 providers / 模型覆盖）的第二个 --patch（可选） */
    overlayPatchPath?: string;
  } = {},
): string[] {
  const args = [BIN, "headless", "--patch", patchPath];
  // --patch 可重复：凭证恢复在前，运行叠加层在后（后叠加的在更上层生效）
  if (options.overlayPatchPath) args.push("--patch", options.overlayPatchPath);
  args.push("--json");
  if (options.permissionPreset) {
    args.push("--permission-mode", options.permissionPreset);
  }
  // headless 没有在线的授权应答通道：需要人工批准的调用宁可拒绝也不挂起
  args.push("--approval-policy", options.approvalPolicy ?? "never");
  if (options.sessionRef) args.push("--session-id", options.sessionRef);
  // 任务从 stdin 读取；prompt 不进命令行（Windows cmd.exe 会截断换行）
  args.push("-");
  return args;
}

/** dsh 拒绝推理档位的失败诊断（stderr 尾部或 error 事件文案） */
const UNSUPPORTED_EFFORT_RE =
  /UNSUPPORTED_REASONING_EFFORT|does not support reasoning effort/i;

function findUnsupportedEffort(
  stderr: string | undefined,
  errors: ReadonlyArray<{ message: string }>,
): string | null {
  const texts = [stderr ?? "", ...errors.map((event) => event.message)];
  return texts.find((text) => UNSUPPORTED_EFFORT_RE.test(text)) ?? null;
}

/**
 * 运行叠加层（--patch）：把 DeepSeek Harness 客户端 profile 的配置带进 headless 运行。
 *
 * 1. llm-pi-ai providers：客户端「Models」页配置的自定义 API 地址与模型目录，
 *    原文注入——headless profile 与客户端 profile 相互独立，不注入就不知道
 *    这些 provider 路由（本机存储的凭证已由凭证叠加层恢复，apiKeyEnv 可解析）；
 * 2. agent-default-model：默认模型跟随客户端选择，或本轮显式指定的模型 / 推理档位
 *    （headless 没有 --model / --effort 开关，只能整行覆盖 profile 配置）。
 *
 * 两者都没有时不生成叠加层（沿用 headless profile 自身默认）。
 */
async function writeRuntimeOverlay(
  opts: RunOptions,
  options: { dropEffort?: boolean } = {},
): Promise<{
  path: string;
  cleanup: () => void;
  description: string;
  /** 实际写入叠加层的 dsh 档位 id（未写入则缺省） */
  effort?: string;
} | null> {
  const desktop = readDshDesktopProfile();
  const requestedModel = opts.model?.trim();
  const requestedEffort = options.dropEffort
    ? undefined
    : mapDshReasoningEffort(opts.effort?.trim());
  const needModelPatch = Boolean(
    requestedModel || requestedEffort || desktop.defaultModel,
  );
  if (!desktop.providersBlock && !needModelPatch) return null;

  const sections: string[] = [];
  const notes: string[] = [];
  let appliedEffort: string | undefined;
  if (desktop.providersBlock) {
    sections.push(desktop.providersBlock.trimEnd());
    notes.push(`注入客户端 Providers（${desktop.models.length} 个模型）`);
  }
  if (needModelPatch) {
    // patch 整行替换 agent-default-model：未显式覆盖时以客户端默认模型为基准
    const defaults = await readDshDefaultModel();
    // 模型值形如 "<provider>/<model>"；裸模型名沿用默认 provider
    const target = requestedModel
      ? parseDshModelString(requestedModel, defaults.provider)
      : { provider: defaults.provider, model: defaults.model };
    // 默认模型的档位只属于默认路由：显式换了模型时不能把默认模型的档位带过去
    const sameRouteAsDefault =
      target.provider === defaults.provider && target.model === defaults.model;
    const fallbackEffort =
      !options.dropEffort && sameRouteAsDefault ? defaults.reasoningEffort : undefined;
    const requested = requestedEffort ?? fallbackEffort;
    /*
     * 模型与推理档位联动兜底：目标模型明确不支持该档位时不传——手写网关模型
     * 未声明 reasoningEfforts 时 dsh 会报 UNSUPPORTED_REASONING_EFFORT 整轮失败；
     * 能力未知（目录型 provider）保持原样交由 dsh 自行校验。
     */
    const targetId = `${target.provider}/${target.model}`;
    const supportedDsh = dshModelSupportedEfforts(targetId);
    const effort =
      requested &&
      (supportedDsh === undefined || supportedDsh.includes(requested))
        ? requested
        : undefined;
    appliedEffort = effort;
    sections.push(
      [
        "- id: agent-default-model",
        "  config:",
        `    provider: ${JSON.stringify(target.provider)}`,
        `    model: ${JSON.stringify(target.model)}`,
        ...(effort ? [`    reasoningEffort: ${JSON.stringify(effort)}`] : []),
      ].join("\n"),
    );
    notes.push(
      `模型：${target.provider}/${target.model}${effort ? ` · 推理档位 ${effort}` : ""}`,
    );
  }

  const dir = mkdtempSync(join(tmpdir(), "novastudio-dsh-overlay-"));
  const path = join(dir, "overlay.patch.yml");
  writeFileSync(path, `${sections.join("\n")}\n`, "utf8");
  return {
    path,
    description: notes.join("；"),
    ...(appliedEffort ? { effort: appliedEffort } : {}),
    cleanup: () => {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // 清理失败不影响运行结果
      }
    },
  };
}

/**
 * 一次性文本生成（标题 / 提交信息 / 周报草稿）。
 *
 * 只接受最终文本，不落历史：运行结束把本次创建的 dsh 会话目录删掉。
 * jsonSchema / onChunk 不支持（调用方按纯文本结果处理）。
 */
function completeOnce(opts: CompleteOptions): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const limit = opts.timeoutMs ?? COMPLETE_TIMEOUT_MS;
    const patch = writeCredentialsPatch();
    const lines = createLineBuffer();
    let sessionId: string | null = null;
    let finalText: string | null = null;
    let stderr = "";
    let settled = false;
    let transport: Transport | null = null;
    let timer: NodeJS.Timeout | null = null;
    let removeAbortListener: (() => void) | null = null;
    let untrack: (() => void) | null = null;

    // 一次性生成不落历史：删除本次创建出来的 dsh 会话目录
    const cleanupSession = () => {
      if (!sessionId) return;
      void deleteSessionDir(opts.cwd, sessionId);
    };

    const settle = (action: () => void) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      removeAbortListener?.();
      untrack?.();
      patch.cleanup();
      action();
    };

    timer = setTimeout(() => {
      transport?.kill();
      settle(() => {
        cleanupSession();
        reject(
          new Error(
            t("agents.error.generateTimeout", {
              seconds: Math.round(limit / 1000),
            }),
          ),
        );
      });
    }, limit);

    const handleLine = (raw: string) => {
      const line = raw.trim();
      if (!line) return;
      let obj: Record<string, unknown>;
      try {
        const parsed = JSON.parse(line) as Record<string, unknown>;
        if (!parsed || typeof parsed !== "object") return;
        obj = parsed;
      } catch {
        return;
      }
      if (obj.type === "session" && typeof obj.sessionId === "string") {
        sessionId = obj.sessionId;
      } else if (obj.type === "final" && typeof obj.text === "string") {
        finalText = obj.text;
      }
    };

    // 一次性生成只读沙箱：提示词任务本身不需要改工作区
    const args = buildHeadlessArgs(patch.path, { permissionPreset: "read-only" });
    transport = spawnChild(args, opts.cwd, undefined, {
      onData: (chunk) => {
        for (const line of lines.push(stripAnsi(chunk))) handleLine(line);
      },
      onStderr: (chunk) => {
        stderr = (stderr + stripAnsi(chunk)).slice(-COMPLETE_STDERR_LIMIT);
      },
      onExit: (code) => {
        const tail = lines.take();
        if (tail) handleLine(tail);
        if (code === 0) {
          settle(() => {
            cleanupSession();
            resolve(finalText ?? "");
          });
        } else {
          settle(() => {
            cleanupSession();
            reject(
              new Error(
                stderr.trim() || t("agents.error.processExitCode", { code }),
              ),
            );
          });
        }
      },
    });
    untrack = trackChildProcess(transport);

    const signal = opts.signal;
    if (signal) {
      if (signal.aborted) {
        settle(() => {
          transport?.kill();
          cleanupSession();
          reject(new Error(t("agents.error.canceled")));
        });
        return;
      }
      const onAbort = () => {
        settle(() => {
          transport?.kill();
          cleanupSession();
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

  detect: () => probeVersion(BIN),

  // install / checkUpgrade / upgrade 暂不提供：dsh 随桌面客户端分发，
  // 没有与 Claude（npm 全局包）对称的升级通道，界面只展示状态与配置位置。

  configInfo() {
    const configPath = dshHome();
    return {
      configPath,
      configExists: existsSync(configPath),
      configNote: "直接使用本机 DeepSeek Harness 配置（headless profile）",
    };
  },

  /** 运行产物用的本机配置快照 */
  describeRuntimeConfig() {
    return {
      "DSH 配置目录": dshHome(),
      "运行 Profile": "headless",
      "用户 Patch": dshHeadlessPatchPath(),
      "权限预设": "bypassPermissions → danger-full-access · default/auto/acceptEdits → workspace-write · plan/dontAsk → read-only",
    };
  },

  prepareChatRun(input) {
    return prepareDshChatRun(input);
  },

  start(opts: RunOptions): RunSession {
    const credentials = writeCredentialsPatch();
    const cleanups: Array<() => void> = [credentials.cleanup];

    const env: Record<string, string> = { ...(opts.env ?? {}) };
    if (!env.DSH_AGENTS_HOME && opts.opts?.systemPrompt?.trim()) {
      const agentsHome = writeTempAgentsHome(opts.opts.systemPrompt);
      env.DSH_AGENTS_HOME = agentsHome.dir;
      cleanups.push(agentsHome.cleanup);
    }

    /*
     * 模型 / 档位覆盖要先读 profile 默认模型（`--dump-config`，异步），
     * 而 provider.start 是同步契约：用延迟启动的句柄包一层，对外语义不变
     * （done / aborted / abort）。
     */
    let aborted = false;
    let inner: RunSession | null = null;
    let settle!: (result: RunResult) => void;
    const done = new Promise<RunResult>((resolve) => {
      settle = resolve;
    });
    const runCleanup = () => {
      for (const cleanup of cleanups) {
        try {
          cleanup();
        } catch {
          // 清理失败不影响结果
        }
      }
    };

    const launch = async () => {
      let overlay: Awaited<ReturnType<typeof writeRuntimeOverlay>> = null;
      try {
        overlay = await writeRuntimeOverlay(opts);
      } catch (err) {
        // 叠加层准备失败不阻断运行：退回 headless profile 默认配置
        console.warn("[dsh] 运行叠加层准备失败，沿用 headless 默认配置：", err);
      }
      if (aborted) {
        overlay?.cleanup();
        runCleanup();
        settle({ exitCode: -1, duration: 0 });
        return;
      }
      if (overlay) cleanups.push(overlay.cleanup);

      const preset = toDshPermissionMode(opts.permissionMode);

      /** 组装一次尝试的命令行并上报调用信息 */
      const prepareAttempt = (
        sessionRef: string | null,
        attemptOverlay: typeof overlay,
        extraNote?: string,
      ): string[] => {
        // launcher 标志（--patch）必须排在 app 参数之前；prompt 走 stdin 的 `-`
        const args = buildHeadlessArgs(credentials.path, {
          sessionRef,
          ...(preset ? { permissionPreset: preset } : {}),
          ...(attemptOverlay ? { overlayPatchPath: attemptOverlay.path } : {}),
        });
        opts.onInvocation?.({
          command: BIN,
          args: [...args],
          cwd: opts.cwd,
          stdin: "任务输入（headless 以 `-` 从 stdin 读取）",
          env,
          notes: [
            "任务经由 stdin 传入（`-` 表示读取 stdin，避免 Windows cmd.exe 截断换行）",
            "使用 --patch 叠加层恢复本机已保存的 DeepSeek Harness 凭证（headless 默认禁用托管凭证库）",
            ...(attemptOverlay
              ? [`运行叠加层：${attemptOverlay.description}（--patch）`]
              : []),
            preset
              ? `权限预设：${preset}（--approval-policy never）`
              : "未指定权限预设：沿用会话已存策略",
            sessionRef ? `恢复会话：${sessionRef}` : "新建会话",
            env.DSH_AGENTS_HOME
              ? `运行指令写入 AGENTS.md：${env.DSH_AGENTS_HOME}`
              : "",
            extraNote ?? "",
          ].filter(Boolean) as string[],
        });
        return args;
      };

      const spawnAttempt = (
        args: string[],
        handlers: Pick<RunOptions, "onEvent" | "onSessionId">,
      ): RunSession =>
        startLineRun(
          {
            args,
            cwd: opts.cwd,
            // dsh 从 stdin 读到 EOF 才开始任务：写完即关，不能保持打开
            stdin: opts.prompt,
            timeoutMs: opts.timeoutMs,
            env,
            // 每次运行新建解码器：记住 callId → 工具名并累计整轮用量
            decodeLine: createStreamDecoder(),
          },
          handlers,
        );

      /*
       * 恢复会话（或携带显式档位）的首轮可能被 dsh 以「模型不支持该推理档位」拒绝：
       * - 恢复会话时本次部署路由省略了档位，而会话记录里有显式档位：dsh headless
       *   会在同路由下继承会话里的旧档位（profile 无法显式清空），旧档位与当前
       *   模型不兼容就整轮失败（员工已在 Nova 里清空/换了档位也拦不住）；
       * - 能力未知的模型（目录型 provider）由 dsh 运行时校验，显式档位被拒。
       * 这两种情况自动改用全新会话、去掉显式档位重试一次；首轮的 error 事件先
       * 暂扣，判定需要重试时丢弃，避免界面先闪一条失败消息。新会话 id 由
       * onSessionId 上报，宿主会把会话引用换成新 id。
       */
      const retryable = Boolean(opts.sessionRef) || Boolean(overlay?.effort);
      if (!retryable) {
        const args = prepareAttempt(opts.sessionRef ?? null, overlay);
        inner = spawnAttempt(args, opts);
        void inner.done.then((result) => settle(result)).finally(runCleanup);
        return;
      }

      const heldErrors: Array<Extract<AgentEvent, { type: "error" }>> = [];
      const firstArgs = prepareAttempt(opts.sessionRef ?? null, overlay);
      const first = spawnAttempt(firstArgs, {
        onEvent: (event) => {
          if (event.type === "error") {
            heldErrors.push(event);
            return;
          }
          opts.onEvent(event);
        },
        onSessionId: opts.onSessionId,
      });
      inner = first;
      let handedOff = false;
      void first.done
        .then(async (result) => {
          const unsupported =
            result.exitCode !== 0 && !first.aborted
              ? findUnsupportedEffort(result.error, heldErrors)
              : null;
          if (!unsupported || aborted) {
            for (const event of heldErrors) opts.onEvent(event);
            settle(result);
            return;
          }
          // 重建不含显式档位的叠加层（原叠加层可能带了被拒的档位）
          let retryOverlay = overlay;
          try {
            retryOverlay = await writeRuntimeOverlay(opts, { dropEffort: true });
            if (retryOverlay) cleanups.push(retryOverlay.cleanup);
          } catch (err) {
            console.warn("[dsh] 重试叠加层准备失败，沿用原叠加层：", err);
          }
          if (aborted) {
            for (const event of heldErrors) opts.onEvent(event);
            settle(result);
            return;
          }
          handedOff = true;
          const retryArgs = prepareAttempt(
            null,
            retryOverlay,
            `上一轮被拒（${unsupported}），已改用新会话、不指定推理档位重试`,
          );
          const fresh = spawnAttempt(retryArgs, opts);
          inner = fresh;
          void fresh.done
            .then((next) => settle(next))
            .finally(runCleanup);
        })
        .catch((err) => {
          const message = errorMessage(err);
          opts.onEvent({ type: "error", message, fatal: true });
          settle({ exitCode: -1, duration: 0, error: message });
        })
        .finally(() => {
          if (!handedOff) runCleanup();
        });
    };

    void launch().catch((err) => {
      const message = errorMessage(err);
      opts.onEvent({ type: "error", message, fatal: true });
      runCleanup();
      settle({ exitCode: -1, duration: 0, error: message });
    });

    return {
      done,
      get aborted() {
        return aborted || Boolean(inner?.aborted);
      },
      abort() {
        aborted = true;
        inner?.abort();
      },
    };
  },

  /** 模型候选：deepseek-official 官方目录 + 当前 profile 默认模型 */
  async listModels() {
    return { models: await listDshModelOptions() };
  },

  complete: completeOnce,

  /** `--session-id` 收的就是 session-<uuid> 本体，无需规范化 */
  normalizeSessionRef(rawId) {
    return rawId;
  },

  /** 会话日志是多帧 zstd 压缩，宿主侧不做廉价变更判断（无缓存） */
  async historyVersion() {
    return null;
  },

  /** 暂不从 CLI 侧回放历史：消息以 Nova SQLite 为权威，正常运行链路不依赖它 */
  async readHistory() {
    return [];
  },

  async deleteSession(ref, ctx) {
    await deleteSessionDir(ctx.cwd, ref);
  },
};
