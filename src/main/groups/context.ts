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

import type { GroupMemberSummary, Session } from "../../shared/types";
import { GROUP_ASSISTANT_NAME } from "../agents/chat-identity";
import { getDbContext } from "../db/default-context";
import { getGroup, listGroupMembers } from "../db/repositories/groups";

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
    "2. 分派成员的唯一方式是 @分派：你在回复里写到由某位成员承接的任务时，必须给该成员写 @完整姓名（姓名与上方成员清单完全一致，姓名后紧跟一个空格）；整条回复以第一位被分派成员的 @姓名 开头，随后说明分派理由并给出明确的下一步任务。",
    "   - 正确示例：@产品经理 图书管理系统需要先明确需求，请你梳理功能范围、用户角色与核心流程并输出需求文档。",
    "   - 正确示例（并行分派）：@设计师 请先把文档补充到 v0.2；@架构师 请并行输出技术方案。",
    "   - 错误示例（系统不会识别为分派，任务会被遗漏）：我认为应该由产品经理先来；下一步建议产品经理补充文档；请把 @成员 写成纯文字姓名或只写「由某某负责」。",
    "3. 一次回复可以分派一位或多位成员：多个任务可以并行推进且互不依赖时，在同一条回复里分别对每一位成员写 @完整姓名，系统会按 @ 出现的顺序依次让他们执行；存在先后依赖时（例如需求→详细设计→出码→评审），只分派当前第一步，后续步骤等该成员完成后由你继续安排。任何被你安排任务的成员都必须 @，不要只在文字里提名字。",
    "4. 群里任何人的回复只要 @ 了某位成员，系统就会直接让被 @ 的成员接话，不需要你中转；只有成员回复里没有任何 @ 时，系统才会提示你「协作交接」。收到该提示后你必须立刻接手，对照用户最初的目标检查该成员的产出：需要继续推进时，检查本轮对话中已提出但尚未执行的后续事项（包括其他成员回复里提到的并行任务），对每一位要继续安排的成员写 @完整姓名 并给出具体任务；全部完成或无需继续时，直接向用户输出最终总结（成果、关键结论、剩余事项）。",
    "5. 向用户输出的最终总结或直接回答中，不要出现任何 @ 符号；没有要分派的成员时也不要写 @。不要冒充任何成员。",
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
    "4. 需要请其他成员接话、反驳、继续或承接下一步工作（例如辩论、接龙、交接下一阶段、并行推进）时，在回复中明确写 @对方姓名，系统会直接把发言权交给被 @ 的成员，不需要经过协调者；一次可以 @ 多位成员，系统会按 @ 出现的顺序依次让他们执行。只要你在回复里写明了要哪位成员做什么，就必须给该成员加 @（只写姓名、「建议某某负责」或「某某的某任务可以并行补」都不会触发接话，任务会被遗漏）；只是引用或复述某人已经完成的工作、不需要对方再发言时不要加 @，避免误触发；不需要其他人接话时，不要在回复里出现 @。",
    "5. 不要冒充其他成员；需要协作但不确定找谁时，可以不 @ 任何人，由协调者自动接手安排下一步；一旦明确知道该由谁跟进，请直接 @ 对方并说明任务。",
    "6. 需求描述不清时，基于合理假设推进并在回复中说明假设，不要反复等待确认。",
    "7. 完成后正常输出最终回复即可：回复里 @ 了其他成员时对方会直接接话，此时系统不会再请协调者复核你消息里的其他待办，所以还有别的成员要跟进时也要在同一条回复里 @ 到；整条回复没有任何 @ 时，协调者会自动接手安排下一步或总结，你不需要向用户提问或等待下一步。",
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
