/**
 * 会话级运行时编排
 *
 * 本模块只负责“宿主侧”的职责：
 * - 为每个会话分配稳定的运行时根目录与共享 projects 目录；
 * - 把同一会话的运行时准备串行化，避免并发删建链接；
 * - 把具体的 home 布局 / CLI 参数交给 Agent provider。
 *
 * Claude 的 claude-home、mcp.json、--mcp-config 等细节见
 * `agents/claude/chat-runtime.ts`；新增 Agent 只需实现
 * `AgentProvider.prepareChatRun`，本文件无需改动。
 */

import { rm, rmdir } from "fs/promises";
import { join } from "path";
import type { DigitalEmployee, Session } from "../../shared/types";
import { assertId } from "../utils/ids";
import { createSerialQueue } from "../utils/serial-queue";
import { RUNTIME_ROOT } from "../utils/runtime-paths";
import { getProvider } from "../agents/registry";
import { defaultAgentId } from "../agents/default-agent";
import type { AgentProvider, ChatRuntimePaths } from "../agents/types";
import { t } from "../i18n";

/**
 * 会话运行时根目录：~/.novastudio/runtime/<sessionId>/
 *
 * 员工的工作流运行时也在同一根目录下（<employeeId>）。
 * 两者 id 都是 UUID，不会冲突。
 */
/** 会话运行时根目录 */
export function sessionRuntimeDir(sessionId: string): string {
  assertId(sessionId, t("shell.main.ids.label.session"));
  return join(RUNTIME_ROOT, sessionId);
}

/** 会话共享的 CLI projects 目录 */
function sessionProjectsDir(sessionId: string): string {
  return join(sessionRuntimeDir(sessionId), "projects");
}

/** 传给 provider 的会话级路径（provider 不得自行推导） */
function chatRuntimePaths(sessionId: string): ChatRuntimePaths {
  return {
    root: sessionRuntimeDir(sessionId),
    projectsDir: sessionProjectsDir(sessionId),
  };
}

function providerFor(agentId: string): AgentProvider {
  const provider = getProvider(agentId);
  if (!provider) {
    throw new Error(t("shell.main.session.unknownAgent", { agentId }));
  }
  return provider;
}

interface SessionChatPreparation {
  /**
   * 本轮使用的 CLI 配置目录。
   * provider 不需要会话级运行时时为 null（沿用 CLI 默认配置）。
   */
  configDir: string | null;
  /** 本轮子进程追加的环境变量（例如 CLAUDE_CONFIG_DIR） */
  env?: Record<string, string>;
  extraArgs: string[];
  /** 员工人设 + 知识库；base 轮次为通用助手提示词 */
  systemPrompt?: string;
  warnings: string[];
}

/**
 * 同一会话的运行时准备串行执行。
 *
 * 群聊路由 / 指派与 agent:send 的发送前物化可能并发进入，
 * 排队可以避免两边同时删/建链接。
 */
const enqueueSession = createSerialQueue<string>();

/**
 * 为一轮聊天准备运行时。
 *
 * @param employee null 表示本轮不指定员工，使用通用助手环境。
 */
export function prepareSessionChatRun(
  session: Session,
  employee: DigitalEmployee | null,
): Promise<SessionChatPreparation> {
  return enqueueSession(session.id, async () => {
    /*
     * 执行器归属：
     * - 通用助手（employee = null，含团队主 Agent / 协调者）：跟随会话绑定的 Agent；
     * - 数字员工（子 Agent）：跟随员工运行时定义，未配置时取默认 Agent 执行器
     *   （设置 defaultAgent；未设置时回退 Agent 配置列表第一个）。
     */
    const agentId = employee
      ? employee.agentId?.trim() || defaultAgentId()
      : session.agentId;
    const provider = providerFor(agentId);
    if (!provider.prepareChatRun) {
      // 不需要会话级运行时的 Agent：沿用 CLI 默认配置
      return {
        configDir: session.configDir ?? null,
        extraArgs: [],
        warnings: [],
      };
    }

    const prepared = await provider.prepareChatRun({
      session,
      employee,
      paths: chatRuntimePaths(session.id),
      purpose: "send",
    });

    return {
      configDir: prepared.configDir,
      env: prepared.env,
      extraArgs: prepared.extraArgs ?? [],
      systemPrompt: prepared.systemPrompt,
      warnings: prepared.warnings ?? [],
    };
  });
}

/**
 * 会话创建时提前准备 base 环境（普通会话与群聊通用）。
 * 返回 CLI 配置目录，供 sessions.config_dir 记录；null 表示无需记录。
 */
export function ensureSessionBaseRuntime(
  session: Session,
): Promise<string | null> {
  return enqueueSession(session.id, async () => {
    const provider = providerFor(session.agentId);
    if (!provider.prepareChatRun) return session.configDir ?? null;

    const prepared = await provider.prepareChatRun({
      session,
      employee: null,
      paths: chatRuntimePaths(session.id),
      purpose: "warmup",
    });
    return prepared.configDir;
  });
}

/** 删除某个会话的运行时目录；链接只删链接，不会碰全局技能 */
export async function removeSessionRuntime(sessionId: string): Promise<void> {
  await rm(sessionRuntimeDir(sessionId), {
    recursive: true,
    force: true,
    maxRetries: 3,
    retryDelay: 100,
  }).catch(() => {
    // 删除失败不影响会话记录
  });
  await rmdir(RUNTIME_ROOT).catch(() => {});
}
