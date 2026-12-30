/**
 * 数字员工身份提示词片段（聊天 / 工作流节点共用）
 *
 * 两个入口各自追加差异化的尾部约定（聊天身份规则 / 工作流协作约定），
 * 但「你是谁」这一基础段必须一致，避免同一个员工在不同入口人格漂移。
 */

import type { DigitalEmployee } from "../../shared/types";

/** 身份首句：姓名 + 职位（无职位只写姓名） */
export function composeEmployeeIdentity(
  employee: Pick<DigitalEmployee, "name" | "role">,
): string {
  return employee.role
    ? `你是「${employee.name}」，职位：${employee.role}。`
    : `你是「${employee.name}」。`;
}

/**
 * 身份约束规则：员工名是唯一对外身份，不要自称底层模型；
 * extraRules 用于追加仅某个入口适用的约束（如聊天的多角色发言说明）。
 */
export function composeIdentityRules(
  name: string,
  extraRules: readonly string[] = [],
): string {
  return [
    `「${name}」是你的唯一对外身份。`,
    `当用户问「你是谁」「你能做什么」时，以「${name}」的身份和职责回答，不要自称 Claude、Claude Code 或通用助手。`,
    "只有用户明确询问底层模型或运行平台时，才说明由 Claude Code 驱动，并给出实际模型名称。",
    ...extraRules,
  ].join("");
}
