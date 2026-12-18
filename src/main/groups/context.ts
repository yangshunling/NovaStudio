/**
 * 团队群聊的系统提示段
 *
 * 每次发送时按当前群成员现拼，所以中途加人 / 移人在下一轮立即生效。
 * 群聊的「共享上下文」本身由会话级 projects 目录 + --resume 保证，
 * 这里只补充「这是一个群、当前有哪些成员、@回答者前缀怎么读」的约定。
 */

import type { GroupMemberSummary, Session } from "../../shared/types";
import { getDbContext } from "../db/default-context";
import { getGroup, listGroupMembers } from "../db/repositories/groups";

function memberLine(member: GroupMemberSummary): string {
  const role = member.role ? `（${member.role}）` : "";
  const desc = member.description.replace(/\s+/g, " ").trim();
  const shortDesc = desc.length > 80 ? `${desc.slice(0, 80)}…` : desc;
  const status = member.enabled ? "" : "［已停用］";
  return `- ${member.name}${role}${status}${shortDesc ? `：${shortDesc}` : ""}`;
}

export function composeGroupSection(
  groupName: string,
  members: GroupMemberSummary[],
): string {
  const roster = members.map(memberLine).join("\n");
  return [
    `你正在「${groupName}」中协作，这是一个由用户和其数字员工组成的 AI 团队群聊。`,
    roster
      ? `当前群成员：\n- 通用助手（协调者）\n${roster}`
      : "当前群成员：通用助手（协调者）",
    "群内所有成员共享同一份对话上下文：你能看到其他成员的所有回复，其他成员也能看到你的。",
    "每条用户消息都以「@回答者」开头，标明那一轮由谁处理；@你 或明确指派给你的才是你的任务。",
    "不要冒充其他成员，也不要沿用他们的身份自述。",
    "遇到明显不属于你职责的请求，可以简短说明并建议交给更合适的成员，由用户决定是否转交。",
  ].join("\n");
}

/** 群会话的系统提示段；非群会话返回空串 */
export function resolveGroupSection(session: Session): string {
  if (session.source !== "group" || !session.groupId) return "";
  try {
    const ctx = getDbContext();
    const group = getGroup(ctx, session.groupId);
    if (!group) return "";
    return composeGroupSection(group.name, listGroupMembers(ctx, session.groupId));
  } catch (err) {
    console.warn("[groups] 读取群上下文失败：", err);
    return "";
  }
}
