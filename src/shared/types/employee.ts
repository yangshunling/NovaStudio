// ============================================================================
// 数字员工
// ============================================================================

import type { EmployeeKnowledge, EmployeeSkill } from "./assets";

/**
 * 数字员工绑定的 MCP 服务。
 *
 * 新版只存资产引用；旧版是内联配置（assetId 为空）。内联字段保留是为了
 * 兼容历史数据：运行时仍可直接用 command/args/env 注入，UI 会提示迁移。
 */
export interface EmployeeMcpServer {
  /** Claude MCP 的引用键：通常为 mcpServers 里的服务名 */
  assetId: string;
  /** 展示名 / 服务名 */
  name: string;
  enabled: boolean;
  /** 旧版内联字段，仅用于迁移兼容；新数据不再写入 */
  command?: string;
  /** 旧版参数文本，仅用于迁移兼容 */
  args?: string;
  /** 旧版环境变量，仅用于迁移兼容 */
  env?: string;
}

/**
 * 数字员工的可编辑字段；新建与更新共用。
 *
 * 员工不绑定 Agent：执行平台由工作流节点在选择员工时一并指定，
 * 这样同一位员工可以在不同工作流 / 节点里使用不同的 Agent。
 */
export interface DigitalEmployeeDraft {
  name: string;
  /** 职位 / 角色，如「产品分析」 */
  role: string;
  description: string;
  /** 头像 data URL；null 表示未设置 */
  avatar: string | null;
  systemPrompt: string;
  mcpServers: EmployeeMcpServer[];
  skills: EmployeeSkill[];
  knowledgeBases: EmployeeKnowledge[];
  enabled: boolean;
  /** 所属组织节点 id；null 表示尚未归属任何组织（待归属员工） */
  orgUnitId: string | null;
  /** 直接上级员工 id；null 表示无上级（顶层） */
  managerId: string | null;
}

/** 持久化后的数字员工 */
export interface DigitalEmployee extends DigitalEmployeeDraft {
  id: string;
  createdAt: number;
  updatedAt: number;
}
