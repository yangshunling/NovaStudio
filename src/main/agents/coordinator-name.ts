/**
 * 团队群聊里通用助手（协调者）的展示名
 *
 * 协调者的执行器是团队绑定的 Agent（新建团队时取「默认 Agent 执行器」）。
 * 名字随执行器走：Claude 执行器沿用「Claude」（与既有群聊提示词 / @ 习惯
 * 兼容），其它执行器用其显示名（如 DeepSeek Harness），避免用别的执行器
 * 却自称 Claude。
 */

import { getProvider } from "./registry";
import { GROUP_ASSISTANT_NAME } from "./chat-identity";

export function coordinatorAssistantName(
  agentId: string | null | undefined,
): string {
  const id = agentId?.trim();
  if (!id || id === "claude") return GROUP_ASSISTANT_NAME;
  return getProvider(id)?.manifest.displayName ?? GROUP_ASSISTANT_NAME;
}
