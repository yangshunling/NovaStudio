/**
 * 团队（群组）业务编排
 *
 * 群 = groups 行 + group_members 成员表 + 一条 source = 'group' 的共享会话。
 * 工作区、模型、权限模式都记在会话上；这里负责把三者作为一个整体创建、
 * 修改与清理，并产出渲染层需要的 GroupSummary。
 */

import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import type { AgentService } from "../agents/agent-service";
import { defaultAgentId } from "../agents/default-agent";
import { getProvider } from "../agents/registry";
import { HEADLESS_PERMISSION_MODE } from "../../shared/permission";
import type {
  Group,
  GroupSummary,
  GroupType,
  Message,
  Session,
} from "../../shared/types";
import type { DbContext } from "../db/context";
import { getDigitalEmployee } from "../db/repositories/employees";
import { getProject } from "../db/repositories/projects";
import {
  addGroupMembers,
  createGroupRow,
  deleteGroupRow,
  getGroup,
  listGroupMemberIds,
  listGroupMembers,
  listGroupMembersByGroupIds,
  listGroupRows,
  removeGroupMember as removeGroupMemberRow,
  renameGroupRow,
  setGroupPinned as setGroupPinnedRow,
  updateGroupRow,
} from "../db/repositories/groups";
import { sortGroupSummaries } from "./order";
import { getSetting } from "../db/repositories/settings";
import {
  clearIngestionsForSession,
  detachSessionSource,
} from "../db/repositories/memories";
import {
  clearSessionHistory,
  createSession,
  deleteSession,
  getLastMessagePreview,
  getLastMessagePreviews,
  getSessionByGroupId,
  listGroupSessions,
  saveSessionMessage,
  setSessionConfigDir,
} from "../db/repositories/sessions";
import {
  ensureSessionBaseRuntime,
  removeSessionRuntime,
} from "../sessions/runtime";
import { isSessionPreparing } from "../sessions/active-sends";
import { t } from "../i18n";

const MAX_GROUP_NAME = 60;
const MAX_GROUP_CHARTER = 8000;

function normalizeGroupName(raw: string): string {
  const name = raw.trim();
  if (!name) throw new Error(t("groups.error.nameEmpty"));
  if (name.length > MAX_GROUP_NAME) throw new Error(t("groups.error.nameTooLong"));
  return name;
}

/** 团队章程允许为空；统一换行并去掉首尾空白 */
function normalizeGroupCharter(raw: string): string {
  const charter = raw.replace(/\r\n/g, "\n").trim();
  if (charter.length > MAX_GROUP_CHARTER) {
    throw new Error(t("groups.error.charterTooLong"));
  }
  return charter;
}

/** 把群与会话组装成渲染层使用的摘要；会话缺失时返回 null */
function buildGroupSummary(
  ctx: DbContext,
  group: Group,
): GroupSummary | null {
  const session = getSessionByGroupId(ctx, group.id);
  if (!session) return null;
  return {
    id: group.id,
    name: group.name,
    agentId: group.agentId,
    charter: group.charter,
    groupType: group.groupType,
    pinnedAt: group.pinnedAt,
    session,
    members: listGroupMembers(ctx, group.id),
    lastMessage: getLastMessagePreview(ctx, session.id),
    createdAt: group.createdAt,
    updatedAt: group.updatedAt,
  };
}

function requireGroupSummary(ctx: DbContext, groupId: string): GroupSummary {
  const group = getGroup(ctx, groupId);
  if (!group) throw new Error(t("groups.error.notFound"));
  const summary = buildGroupSummary(ctx, group);
  if (!summary) throw new Error(t("groups.error.notFound"));
  return summary;
}

/** 按会话最近活动时间倒序列出全部团队 */
export function listGroupSummaries(ctx: DbContext): GroupSummary[] {
  const groups = listGroupRows(ctx);
  if (groups.length === 0) return [];

  const sessionsByGroup = listGroupSessions(ctx);
  const membersByGroup = listGroupMembersByGroupIds(
    ctx,
    groups.map((group) => group.id),
  );
  const summaries: Array<{ group: Group; session: Session }> = [];
  for (const group of groups) {
    const session = sessionsByGroup.get(group.id);
    if (session) summaries.push({ group, session });
  }
  if (summaries.length === 0) return [];

  const previews = getLastMessagePreviews(
    ctx,
    summaries.map((item) => item.session.id),
  );
  return sortGroupSummaries(
    summaries.map(({ group, session }): GroupSummary => ({
      id: group.id,
      name: group.name,
      agentId: group.agentId,
      charter: group.charter,
    groupType: group.groupType,
      pinnedAt: group.pinnedAt,
      session,
      members: membersByGroup.get(group.id) ?? [],
      lastMessage: previews.get(session.id) ?? null,
      createdAt: group.createdAt,
      updatedAt: group.updatedAt,
    })),
  );
}

/**
 * 置顶 / 取消置顶群：只改 pinned_at，不触碰 updated_at 与会话活跃度。
 * 群不存在返回 false（渲染层据此提示保存失败）。
 */
export function setGroupPinned(
  ctx: DbContext,
  groupId: string,
  pinned: boolean,
): boolean {
  if (!getGroup(ctx, groupId)) return false;
  setGroupPinnedRow(ctx, groupId, pinned);
  return true;
}

interface CreateGroupInput {
  name: string;
  /** 必选：团队必须绑定工作区，成员的产物写入该目录 */
  projectId: string;
  /** 主 Agent（协调者）执行器；空串时回退默认 Agent 执行器 */
  agentId: string;
  employeeIds: string[];
  /** 团队章程（选填） */
  charter?: string;
  /** 群组类型（缺省 internal） */
  groupType?: GroupType;
}

/** 新建群：写入群、成员与共享会话，并提前物化通用助手运行时 */
export async function createGroupWorkspace(
  ctx: DbContext,
  service: AgentService,
  input: CreateGroupInput,
): Promise<GroupSummary> {
  const name = normalizeGroupName(input.name);
  const charter = normalizeGroupCharter(input.charter ?? "");
  /*
   * 团队绑定的 Agent 是主 Agent（协调者 / 通用助手）的执行器。
   * 新建时默认跟随「默认 Agent 执行器」（设置 defaultAgent；未设置回退
   * Agent 配置列表第一个），调用方未显式指定时由这里兜底。
   */
  const agentId = input.agentId.trim() || defaultAgentId();
  const provider = getProvider(agentId);
  if (!provider) {
    throw new Error(t("agents.error.unknownAgent", { agentId }));
  }

  /*
   * 工作区必选：团队所有成员都在该目录下协作，产物写在这里。
   * 权限固定为最高权限（bypassPermissions）；团队绑定的 Agent 是主 Agent
   * （协调者 / 通用助手）的执行器，数字员工（子 Agent）的执行器 / 模型 /
   * 推理档位由员工自己的运行时定义决定。
   */
  if (!input.projectId) {
    throw new Error(t("groups.error.projectRequired"));
  }
  const project = getProject(ctx, input.projectId);
  if (!project) {
    throw new Error(t("groups.error.projectNotFound"));
  }
  const cwd = service.resolveCwd(
    project.cwd,
    getSetting(ctx, "defaultCwd"),
    homedir(),
  );

  // 去重并校验成员存在且已启用
  const memberIds = [...new Set(input.employeeIds)];
  for (const id of memberIds) {
    const employee = getDigitalEmployee(ctx, id);
    if (!employee) throw new Error(t("agents.error.employeeNotFound"));
    if (!employee.enabled) {
      throw new Error(t("agents.error.employeeDisabled", { name: employee.name }));
    }
  }

  const group = createGroupRow(ctx, {
    id: randomUUID(),
    name,
    agentId,
    charter,
    groupType: input.groupType ?? "internal",
  });
  const session = createSession(
    ctx,
    agentId,
    project.id,
    cwd,
    name,
    null,
    "group",
    null,
    HEADLESS_PERMISSION_MODE,
    null,
    group.id,
  );
  if (memberIds.length > 0) addGroupMembers(ctx, group.id, memberIds);

  try {
    const baseHome = await ensureSessionBaseRuntime(session);
    if (baseHome) setSessionConfigDir(ctx, session.id, baseHome);
  } catch (err) {
    // 首次发送时会重试准备运行时，不阻断建群
    console.warn("[groups] 创建群运行时失败，将在首次发送时重试：", err);
  }

  return requireGroupSummary(ctx, group.id);
}

export function renameGroupWorkspace(
  ctx: DbContext,
  groupId: string,
  name: string,
): GroupSummary {
  const group = getGroup(ctx, groupId);
  if (!group) throw new Error(t("groups.error.notFound"));
  renameGroupRow(ctx, groupId, normalizeGroupName(name));
  return requireGroupSummary(ctx, groupId);
}

/** 更新群名称 / 团队章程（仅更新传入的字段） */
export function updateGroupWorkspace(
  ctx: DbContext,
  groupId: string,
  patch: { name?: string; charter?: string },
): GroupSummary {
  const group = getGroup(ctx, groupId);
  if (!group) throw new Error(t("groups.error.notFound"));
  updateGroupRow(ctx, groupId, {
    ...(patch.name !== undefined
      ? { name: normalizeGroupName(patch.name) }
      : {}),
    ...(patch.charter !== undefined
      ? { charter: normalizeGroupCharter(patch.charter) }
      : {}),
  });
  return requireGroupSummary(ctx, groupId);
}

function appendGroupEvent(
  ctx: DbContext,
  sessionId: string,
  meta: NonNullable<Message["meta"]>,
  text: string,
): void {
  // 群事件只用于界面展示，不送入 CLI
  saveSessionMessage(ctx, sessionId, {
    id: randomUUID(),
    role: "system",
    content: [{ type: "text", content: text }],
    timestamp: Date.now(),
    meta,
  });
}

/** 往群里加人（幂等）；新成员立即共享全部历史上下文 */
export function addMembersToGroup(
  ctx: DbContext,
  groupId: string,
  employeeIds: string[],
): GroupSummary {
  const group = getGroup(ctx, groupId);
  if (!group) throw new Error(t("groups.error.notFound"));
  const session = getSessionByGroupId(ctx, groupId);
  if (!session) throw new Error(t("groups.error.notFound"));

  const existing = new Set(listGroupMemberIds(ctx, groupId));
  const candidates = [...new Set(employeeIds)].filter((id) => !existing.has(id));
  const validIds: string[] = [];
  const names = new Map<string, string>();
  for (const id of candidates) {
    const employee = getDigitalEmployee(ctx, id);
    if (!employee) throw new Error(t("agents.error.employeeNotFound"));
    if (!employee.enabled) {
      throw new Error(t("agents.error.employeeDisabled", { name: employee.name }));
    }
    validIds.push(id);
    names.set(id, employee.name);
  }

  const added = addGroupMembers(ctx, groupId, validIds);
  for (const employeeId of added) {
    const name = names.get(employeeId) ?? "";
    appendGroupEvent(
      ctx,
      session.id,
      { groupEvent: { type: "member_added", employeeId } },
      t("groups.event.memberAdded", { name }),
    );
  }
  return requireGroupSummary(ctx, groupId);
}

/** 把成员移出群（幂等） */
export function removeMemberFromGroup(
  ctx: DbContext,
  groupId: string,
  employeeId: string,
): GroupSummary {
  const group = getGroup(ctx, groupId);
  if (!group) throw new Error(t("groups.error.notFound"));
  const session = getSessionByGroupId(ctx, groupId);
  if (!session) throw new Error(t("groups.error.notFound"));

  const employee = getDigitalEmployee(ctx, employeeId);
  const name = employee?.name ?? "";
  if (removeGroupMemberRow(ctx, groupId, employeeId)) {
    appendGroupEvent(
      ctx,
      session.id,
      { groupEvent: { type: "member_removed", employeeId } },
      t("groups.event.memberRemoved", { name }),
    );
  }
  return requireGroupSummary(ctx, groupId);
}

/**
 * 清空团队的全部聊天历史：
 * - 运行中拒绝（先让用户停止当前任务）；
 * - 清理 CLI 侧会话文件与缓存，删除本地 messages，重置会话引用与计数；
 * - 断开旧记忆来源引用与抽取水位线，成员与群本身保留。
 */
export async function clearGroupHistory(
  ctx: DbContext,
  service: AgentService,
  groupId: string,
): Promise<GroupSummary> {
  const group = getGroup(ctx, groupId);
  if (!group) throw new Error(t("groups.error.notFound"));
  const session = getSessionByGroupId(ctx, groupId);
  if (!session) throw new Error(t("groups.error.notFound"));
  if (service.isRunning(session.id)) {
    throw new Error(t("groups.clear.running"));
  }
  // 发送准备阶段（尚未进入 service.run）也不能清空：否则进程随后仍会把新消息写回
  if (isSessionPreparing(session.id)) {
    throw new Error(t("agents.error.sessionBusy"));
  }
  await service.releaseSession(session.id);
  ctx.transaction(() => {
    clearSessionHistory(ctx, session.id);
    detachSessionSource(ctx, [session.id]);
    clearIngestionsForSession(ctx, session.id);
  });
  return requireGroupSummary(ctx, groupId);
}

/** 删除群：先中断并释放会话运行，再删群（成员级联）、会话与运行时 */
export async function deleteGroupWorkspace(
  ctx: DbContext,
  service: AgentService,
  groupId: string,
): Promise<boolean> {
  const group = getGroup(ctx, groupId);
  if (!group) return true;
  const session = getSessionByGroupId(ctx, groupId);
  if (session) {
    if (isSessionPreparing(session.id)) {
      throw new Error(t("agents.error.sessionBusy"));
    }
    await service.releaseSession(session.id);
    const sessionId = session.id;
    ctx.transaction(() => {
      deleteGroupRow(ctx, groupId);
      deleteSession(ctx, sessionId);
      detachSessionSource(ctx, [sessionId]);
      clearIngestionsForSession(ctx, sessionId);
    });
    await removeSessionRuntime(sessionId);
  } else {
    deleteGroupRow(ctx, groupId);
  }
  return true;
}
