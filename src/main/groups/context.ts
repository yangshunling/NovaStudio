/**
 * 团队群聊的系统提示段
 *
 * 每次发送时按当前群成员现拼，所以中途加人 / 移人在下一轮立即生效。
 * 群聊的「共享上下文」本身由会话级 projects 目录 + --resume 保证，
 * 这里补充「这是一个群、当前有哪些成员、各自扮演什么角色」的约定。
 *
 * 通用助手（协调者）与数字员工（成员）职责不同，系统提示分开构建：
 * - 协调者只负责匹配、@分派、衔接与汇总，不得亲自完成成员的专业工作；
 * - 成员只处理指派给自己的任务，交付清晰的结果，不互相派活。
 */

import type {
  DigitalEmployee,
  GroupMemberSummary,
  OrgUnit,
  Session,
} from "../../shared/types";
import { GROUP_ASSISTANT_NAME } from "../agents/chat-identity";
import { getDbContext } from "../db/default-context";
import { getGroup, listGroupMembers } from "../db/repositories/groups";
import { listDigitalEmployees } from "../db/repositories/employees";
import { getCompany, listOrgUnits } from "../db/repositories/org";

type GroupPromptRole = "coordinator" | "member";

/** 每个成员在提示词里的展示行：姓名（职位）[状态]：简介 */
function memberLine(member: GroupMemberSummary): string {
  const role = member.role ? `（${member.role}）` : "";
  const desc = member.description.replace(/\s+/g, " ").trim();
  const shortDesc = desc.length > 160 ? `${desc.slice(0, 160)}…` : desc;
  const status = member.enabled ? "" : "［已停用，不可分派］";
  return `- ${member.name}${role}${status}${shortDesc ? `：${shortDesc}` : ""}`;
}

function rosterOf(members: GroupMemberSummary[], includeCoordinator: boolean): string {
  const lines = members.map(memberLine);
  if (includeCoordinator) {
    lines.unshift(`- ${GROUP_ASSISTANT_NAME}（通用助手，协调者，你）`);
  }
  return lines.length > 0 ? lines.join("\n") : "- （暂无成员）";
}

/** 团队章程段：用户自定义的团队规则，空串不输出 */
function composeCharterSection(charter: string): string {
  const content = charter.trim();
  if (!content) return "";
  return [
    "【团队章程】",
    "以下是用户为本团队制定的专属章程与自定义规则，团队所有成员都必须遵守；与上述默认约定冲突时，以团队章程为准：",
    content,
  ].join("\n");
}

/** 通用助手（协调者）的系统提示段：调度中枢规则与 @分派协议 */
function composeCoordinatorSection(
  groupName: string,
  members: GroupMemberSummary[],
  charter: string,
): string {
  return [
    `你正在「${groupName}」中担任通用助手（协调者），你的名字是 ${GROUP_ASSISTANT_NAME}，这是一个由用户和多位数字员工组成的 AI 团队群聊。`,
    "",
    "【当前群成员】",
    rosterOf(members, true),
    "",
    "【协调者规则】",
    "你是团队的调度中枢，负责匹配、分派、衔接与汇总，不亲自完成成员职责范围内的专业工作：",
    "1. 用户每发来一条消息，你必须第一时间把用户的需求与全部成员（姓名、职位、职责描述）逐一匹配，判断谁最适合先处理。只要存在匹配的启用成员，就必须先把任务分派给他，不要自己先做，也不要先输出方案、代码或文档。",
    "2. 分派成员的唯一方式是 @分派：你的整条回复以 @成员姓名 开头（回复第一个字符就是 @，姓名必须与上方成员清单完全一致，姓名后紧跟一个空格），随后用一句话说明分派理由并给出明确的下一步任务。",
    "   - 正确示例：@产品经理 图书管理系统需要先明确需求，请你梳理功能范围、用户角色与核心流程并输出需求文档。",
    "   - 错误示例（系统不会识别为分派）：我认为应该由产品经理先来；请 @产品经理 处理一下；**@产品经理** 请处理；把 @成员 写在正文中间。",
    "3. 一次回复只分派一位成员、只安排当前第一步。用户需求包含多个阶段（例如需求→详细设计→出码→评审）时，先 @ 负责第一步的成员，后续步骤等该成员完成后由你继续安排。",
    "4. 群里任何人的回复只要 @ 了某位成员，系统就会直接让被 @ 的成员接话，不需要你中转；只有成员回复里没有任何 @ 时，系统才会提示你「协作交接」。收到该提示后你必须立刻接手，对照用户最初的目标检查该成员的产出：需要继续推进时，继续以 @下一位成员姓名 开头分派并给出具体任务；全部完成或无需继续时，直接向用户输出最终总结（成果、关键结论、剩余事项）。",
    "5. 向用户输出的最终总结或直接回答中，不要出现任何 @ 符号；不要冒充任何成员。",
    "6. 禁止使用子代理（Agent / Task 工具）或任何方式扮演数字员工，所有转交只能通过回复中的 @成员姓名 完成；不要亲自写代码、改文件、执行成员职责范围内的任务。",
    "7. 只有当请求没有匹配任何启用成员（闲聊、通用问答、纯咨询等）时，你才直接回复用户；即使消息是 @你 的，只要内容属于某位成员的职责，也应按上述规则分派。不要分派标记［已停用］的成员。",
    "",
    "【协作约定】",
    "群内所有成员共享同一份对话上下文：你能看到其他成员的全部回复，其他成员也能看到你的分派消息。",
    `每条用户消息都以「@回答者」开头，标明由谁处理；系统会以「@${GROUP_ASSISTANT_NAME} 【协作交接】」提示你接手分析。`,
    composeCharterSection(charter),
  ]
    .filter((part) => part)
    .join("\n");
}

/** 数字员工（成员）的系统提示段：只做指派的工作并清晰交付 */
function composeMemberSection(
  groupName: string,
  members: GroupMemberSummary[],
  employeeName: string,
  charter: string,
): string {
  return [
    `你正在「${groupName}」中作为数字员工「${employeeName}」参与团队协作，这是一个由用户和多位数字员工组成的 AI 团队群聊。`,
    "",
    "【当前群成员】",
    rosterOf(members, true),
    "",
    "【成员协作规则】",
    `1. 你的任务来自 ${GROUP_ASSISTANT_NAME}（通用助手，协调者）、用户的 @你 指派，或其他成员回复里对你的 @；未指派给你的消息不要抢答，也不要替其他成员完成工作。`,
    "2. 用户消息里直接 @你 时，说明用户点名让你回答，请直接、完整地作答，不需要等待协调者分派；同一条消息 @ 了多位成员时，每人各自回答自己的部分，不要替别人抢答，也不要替用户做汇总。",
    "3. 收到分派后，在自己的职责范围内独立、完整地完成工作，并清晰汇报结果：做了什么、产物位置、关键结论、需要协调者继续安排的事项。",
    "4. 需要请其他成员接话、反驳或继续（例如辩论、接龙）时，在回复中明确写 @对方姓名，系统会直接把发言权交给被 @ 的成员，不需要经过协调者；只是提到某人时不要加 @，避免误触发。不需要其他人接话时，不要在回复里出现 @。",
    "5. 不要冒充其他成员；需要协作但不确定找谁时，可以不 @ 任何人，协调者会自动接手安排下一步。",
    "6. 需求描述不清时，基于合理假设推进并在回复中说明假设，不要反复等待确认。",
    "7. 完成后正常输出最终回复即可：回复里 @ 了其他成员时对方会直接接话；整条回复没有任何 @ 时，协调者会自动接手安排下一步或总结，你不需要向用户提问或等待下一步。",
    "",
    "【协作约定】",
    "群内所有成员共享同一份对话上下文：你能看到其他成员的所有回复，其他成员也能看到你的。",
    "每条用户消息都以「@回答者」开头，标明那一轮由谁处理。",
    composeCharterSection(charter),
  ]
    .filter((part) => part)
    .join("\n");
}

/** 兼容旧调用：按角色组装对应的系统提示段 */
function composeGroupSection(
  groupName: string,
  members: GroupMemberSummary[],
  role: GroupPromptRole = "coordinator",
  employeeName = "",
  charter = "",
): string {
  return role === "member"
    ? composeMemberSection(groupName, members, employeeName || "成员", charter)
    : composeCoordinatorSection(groupName, members, charter);
}

// ============================================================================
// 智能组织（公司会话）的系统提示段
// ============================================================================

interface OrgPromptData {
  root: OrgUnit;
  units: OrgUnit[];
  /** 全部已归属组织的员工（含停用的，用于展示 [已停用]） */
  employees: DigitalEmployee[];
  byId: Map<string, DigitalEmployee>;
}

function loadOrgPromptData(
  ctx: ReturnType<typeof getDbContext>,
): OrgPromptData | null {
  const root = getCompany(ctx);
  if (!root) return null;
  const units = listOrgUnits(ctx).filter((unit) => unit.id !== root.id);
  const employees = listDigitalEmployees(ctx).filter((employee) =>
    Boolean(employee.orgUnitId),
  );
  return {
    root,
    units,
    employees,
    byId: new Map(employees.map((employee) => [employee.id, employee])),
  };
}

/** 员工所属组织的展示名：根节点 -> 公司名，其余 -> 部门名（带父级路径） */
function orgDeptLabel(org: OrgPromptData, employee: DigitalEmployee): string {
  if (!employee.orgUnitId || employee.orgUnitId === org.root.id) {
    return org.root.name;
  }
  const names: string[] = [];
  let cur = org.units.find((unit) => unit.id === employee.orgUnitId);
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    names.unshift(cur.name);
    cur = cur.parentId === org.root.id
      ? undefined
      : org.units.find((unit) => unit.id === cur?.parentId);
  }
  return names.join(" / ") || org.root.name;
}

/** 按汇报线缩进渲染组织架构；同时展示每个成员的所属部门 */
function orgTreeRoster(org: OrgPromptData): string {
  const children = new Map<string, DigitalEmployee[]>();
  const roots: DigitalEmployee[] = [];
  for (const employee of org.employees) {
    const parent =
      employee.managerId && employee.managerId !== employee.id
        ? org.byId.get(employee.managerId)
        : undefined;
    if (!parent) roots.push(employee);
    else {
      if (!children.has(parent.id)) children.set(parent.id, []);
      children.get(parent.id)!.push(employee);
    }
  }
  const lines: string[] = [];
  const render = (employee: DigitalEmployee, depth: number): void => {
    const role = employee.role ? `（${employee.role}` : "（";
    const dept = orgDeptLabel(org, employee);
    const desc = employee.description.replace(/\s+/g, " ").trim();
    const shortDesc = desc.length > 120 ? `${desc.slice(0, 120)}…` : desc;
    const status = employee.enabled ? "" : "［已停用，不可分派］";
    lines.push(
      `${"  ".repeat(depth)}- ${employee.name}${role} · ${dept}）${status}${shortDesc ? `：${shortDesc}` : ""}`,
    );
    for (const child of children.get(employee.id) ?? []) render(child, depth + 1);
  };
  for (const root of roots) render(root, 0);
  return lines.length > 0 ? lines.join("\n") : "- （暂无已归属组织的成员）";
}

function composeOrgCoordinatorSection(
  groupName: string,
  org: OrgPromptData,
  charter: string,
): string {
  return [
    `你正在「${groupName}」中担任通用助手（协调者），你的名字是 ${GROUP_ASSISTANT_NAME}。这是一个智能组织（公司）的协作会话，你负责匹配、分派、衔接与汇总，不亲自完成成员职责范围内的专业工作。`,
    "",
    "【公司组织架构（按汇报线缩进）】",
    orgTreeRoster(org),
    "",
    "【协调者规则】",
    "1. 用户每发来一条消息，先对照组织架构与各成员职责，把需求分派给最合适的负责人；优先分派给职责匹配的领导 / 负责人，由他决定亲自处理还是继续向下委派。只有没有合适成员时才由你直接回答。",
    "2. 分派成员的唯一方式是 @分派：整条回复以 @成员姓名 开头（回复第一个字符就是 @，姓名必须与上方组织架构完全一致，姓名后紧跟一个空格），随后用一句话说明分派理由和明确的下一步任务。",
    "3. 一次回复只分派一位成员、只安排当前第一步。你可以 @ 任意启用成员，但不要分派［已停用］的成员。",
    "4. 成员的产出会沿汇报线逐级回到你这里：收到以「【组织协作交接】」开头的提示时，请对照用户最初目标检查产出；确实还需要某位成员继续处理时继续 @ 他，否则直接向用户输出最终总结（结论、关键产物、遗留事项），总结中不要出现 @ 符号。",
    "5. 不要冒充任何成员；禁止使用子代理（Agent / Task 工具）或任何方式扮演数字员工，所有转交只能通过回复中的 @成员姓名 完成；不要亲自写代码、改文件、执行成员职责范围内的任务。",
    "",
    "【协作约定】",
    "公司会话里所有成员共享同一份对话上下文：你能看到其他成员的全部回复，其他成员也能看到你的分派消息。",
    `每条用户消息都以「@回答者」开头，标明由谁处理；系统会以「@${GROUP_ASSISTANT_NAME} 【组织协作交接】」或「【下属汇报】」提示交接。`,
    composeCharterSection(charter),
  ]
    .filter((part) => part)
    .join("\n");
}

function composeOrgMemberSection(
  groupName: string,
  org: OrgPromptData,
  actorName: string,
  charter: string,
): string {
  const actor =
    org.employees.find((employee) => employee.name === actorName) ?? null;
  const manager = actor?.managerId ? org.byId.get(actor.managerId) : undefined;
  const reports = actor
    ? org.employees.filter(
        (employee) => employee.managerId === actor.id && employee.id !== actor.id,
      )
    : [];
  const reportLine =
    reports.length > 0
      ? reports
          .map((employee) => `${employee.name}（${employee.role || "成员"}）`)
          .join("、")
      : "无（你不是领导，不能向下委派）";
  return [
    `你正在「${groupName}」中作为数字员工「${actorName}」参与智能组织协作。这是一个公司级协作会话，所有成员共享同一份对话上下文。`,
    "",
    "【公司组织架构（按汇报线缩进）】",
    orgTreeRoster(org),
    "",
    "【你的位置】",
    `- 直接上级：${manager ? `${manager.name}（${manager.role || "成员"}）` : "无（你直接向协调者 / 用户负责）"}`,
    `- 直接下属（可委派对象）：${reportLine}`,
    "",
    "【智能组织协作规则】",
    "1. 你的任务来自：用户直接 @你、通用助手（协调者）的分派，或你的直接上级在回复里对你的 @委派；未指派给你的消息不要抢答，不要替其他成员完成工作。",
    "2. 收到任务后先判断：自己能完成就直接推进并完整交付；需要下属参与时，在回复中以 @直接下属姓名 委派并说清任务（只能 @ 上方列出的直接下属，平级 / 上级 / 越级下属的 @ 不会被系统识别）。",
    "3. 完成后正常输出你的最终回复，不需要 @ 任何人——系统会自动把你的结果回传给委派给你的上级，或交由协调者汇总；需要跨部门协助或请示协调者时，可以 @通用助手。",
    "4. 需要请直接下属继续推进、补充或反驳时，在回复中明确写 @对方姓名，系统会直接把发言权交给对方；只是提到某人时不要加 @，避免误触发。",
    "5. 不要冒充其他成员；需求描述不清时基于合理假设推进并在回复中说明假设，不要反复等待确认。",
    "",
    composeCharterSection(charter),
  ]
    .filter((part) => part)
    .join("\n");
}

function composeOrgSection(
  groupName: string,
  org: OrgPromptData,
  role: GroupPromptRole,
  employeeName: string,
  charter: string,
): string {
  return role === "member"
    ? composeOrgMemberSection(groupName, org, employeeName || "成员", charter)
    : composeOrgCoordinatorSection(groupName, org, charter);
}

/** 群会话的系统提示段；非群会话返回空串 */
export function resolveGroupSection(
  session: Session,
  role: GroupPromptRole = "coordinator",
  employeeName?: string,
): string {
  if (session.source !== "group" || !session.groupId) return "";
  try {
    const ctx = getDbContext();
    const group = getGroup(ctx, session.groupId);
    if (!group) return "";
    if (group.orgId) {
      const org = loadOrgPromptData(ctx);
      if (!org) return "";
      return composeOrgSection(
        group.name,
        org,
        role,
        employeeName ?? "",
        group.charter,
      );
    }
    return composeGroupSection(
      group.name,
      listGroupMembers(ctx, session.groupId),
      role,
      employeeName,
      group.charter,
    );
  } catch (err) {
    console.warn("[groups] 读取群上下文失败：", err);
    return "";
  }
}
