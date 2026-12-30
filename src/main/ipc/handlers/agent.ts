/**
 * Agent 相关 IPC：检测 / 发送 / 中断
 */

import { getProvider } from "../../agents/registry";
import {
  getClaudeSettingsView,
  saveClaudeSettings,
} from "../../agents/claude/settings";
import { listClaudeModels } from "../../agents/claude/models";
import type { AgentService } from "../../agents/agent-service";
import { getDbContext } from "../../db/default-context";
import { push } from "../push";
import { handle } from "../register";
import { revealPath } from "../nativeUi";
import { createChatSender } from "../../sessions/chat-send";
import { t } from "../../i18n";

export function registerAgentHandlers(service: AgentService): void {
  // 发送 / 中断的占位与取消协调都在控制器闭包内
  const chatSender = createChatSender({ ctx: getDbContext(), service });

  handle("agent:detect", async () => {
    const agents = await service.listAgentInfos();
    push("agents:detected", agents);
    return agents;
  });

  handle("agent:settings:get", ({ agentId }) => {
    // 只有 Claude 有可编辑的本机配置视图；其它 Agent 返回 null 而不是抛错——
    // 通用读取（模型选择器 / 上下文仪表 / 员工运行时）对每个 Agent 都会调，
    // 抛错会在主进程日志里刷 "Error occurred in handler" 的无关异常栈。
    if (agentId !== "claude") return null;
    return getClaudeSettingsView();
  });

  handle("agent:settings:save", ({ draft }) => saveClaudeSettings(draft));

  /** 按当前 Base URL / API Key 拉取可用模型（Claude 兼容端点）；其它 Agent 走 provider 自带模型目录 */
  handle(
    "agent:models:list",
    ({ agentId, baseUrl, apiKey, authMode, customHeaders }) => {
      if (agentId === "claude") {
        return listClaudeModels(baseUrl, apiKey, authMode, customHeaders);
      }
      const provider = getProvider(agentId);
      if (!provider) {
        throw new Error(t("agents.error.unknownAgent", { agentId }));
      }
      if (!provider.listModels) {
        throw new Error(t("agents.error.unsupportedListModels", { agentId }));
      }
      return provider.listModels();
    },
  );

  /** 安装 Agent 到本机；输出实时推送到设置页 */
  handle("agent:install:run", async ({ agentId }) => {
    const provider = getProvider(agentId);
    if (!provider?.install) {
      throw new Error(t("agents.error.installUnsupported", { agentId }));
    }
    return provider.install((chunk) =>
      push("agent:install:progress", { agentId, chunk }),
    );
  });

  /** 检查 Agent 是否有新版本（不修改本机安装） */
  handle("agent:upgrade:check", ({ agentId }) => {
    const provider = getProvider(agentId);
    if (!provider?.checkUpgrade) {
      throw new Error(t("agents.error.upgradeCheckUnsupported", { agentId }));
    }
    return provider.checkUpgrade();
  });

  /** 升级 Agent 到最新版本；输出实时推送到设置页 */
  handle("agent:upgrade:run", async ({ agentId }) => {
    const provider = getProvider(agentId);
    if (!provider?.upgrade) {
      throw new Error(t("agents.error.upgradeUnsupported", { agentId }));
    }
    return provider.upgrade((chunk) =>
      push("agent:upgrade:progress", { agentId, chunk }),
    );
  });

  /** 打开某个 Agent 的本机配置目录 */
  handle("agent:openConfigDir", async ({ agentId }) => {
    const provider = getProvider(agentId);
    const config = provider?.configInfo?.();
    if (!config?.configPath) return false;

    return revealPath(config.configPath);
  });

  /** 运行配置摘要（只读）：没有实现 describeRuntimeConfig 的 provider 返回空对象 */
  handle("agent:runtimeConfig", ({ agentId }) => {
    const provider = getProvider(agentId);
    if (!provider) {
      throw new Error(t("agents.error.unknownAgent", { agentId }));
    }
    return provider.describeRuntimeConfig?.() ?? {};
  });

  /**
   * 统一发送：主进程按会话是否已存会话引用、以及 provider 是否支持多轮，
   * 决定新建还是恢复（判断逻辑在 AgentService 内，编排细节见 chat-send）。
   */
  handle("agent:send", (input) => chatSender.send(input));

  /** 中断指定会话（多会话并发时互不影响） */
  handle("agent:abort", ({ sessionId }) => chatSender.abort(sessionId));

  /** 回答工具授权询问；请求已超时或被中断时返回 ok:false */
  handle("agent:permission:respond", ({ sessionId, requestId, decision }) => {
    if (decision.behavior !== "allow" && decision.behavior !== "deny") {
      return { ok: false, error: t("agents.error.invalidPermissionDecision") };
    }
    return service.respondPermission(sessionId, requestId, decision);
  });

  /** 渲染层刷新 / 重载后恢复仍待处理的授权询问 */
  handle("agent:permission:list", () => service.listPendingPermissions());
}
