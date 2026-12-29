/**
 * DeepSeek Harness 的静态元数据
 *
 * dsh 提供 headless 一次性运行与 --session-id 恢复，会话日志固定存放在
 * $DSH_HOME/sessions 下，删除会话时需要同步清理。
 *
 * 员工级技能 / MCP 投影尚未接入（dsh 的 AGENTS.md / 配置机制与 Claude 的
 * skills / mcp.json 不同），capabilities 如实声明为不支持。
 */

import type { AgentManifest } from "../../../shared/contracts/agent";

export const manifest: AgentManifest = {
  id: "dsh",
  displayName: "DeepSeek Harness",
  order: 40,
  tone: "teal",
  capabilities: {
    resume: true,
    sessionCleanup: true,
    skills: false,
    mcp: false,
  },
};
