/**
 * 团队协作协议
 *
 * 统一触发规则：发言者（通用助手或数字员工）回复**开头连续的分派块**里
 * 明确 @ 了某位启用成员，宿主才让被 @ 的人接话；正文任意位置的 @ 只作为
 * 普通提及展示，不再触发接力。只有整条回复没有任何有效分派目标时，才把
 * 通用助手（协调者）请出来复核：默认收束总结，确有待办才继续分派。
 *
 * 分派解析等纯函数放在 shared/group-mentions，渲染层协作链路共用同一套规则；
 * 这里保留主进程侧的协议导出与交接提示词。
 */

import { MAX_GROUP_TURNS } from "../../shared/group-mentions.ts";

export {
  MAX_GROUP_TURNS,
  MAX_MEMBER_REWORKS,
  parseDispatchDirectives,
  parseDispatchMentions,
  parseMentionTargets,
} from "../../shared/group-mentions.ts";
export type {
  DispatchDirective,
  MentionTarget,
} from "../../shared/group-mentions.ts";

export interface CoordinatorReviewInput {
  /** 刚完成工作的成员姓名 */
  memberName: string;
  /** 该成员本轮是否没有产出任何正文 */
  emptyOutput: boolean;
  /** 本轮协作已使用的轮次数（含刚完成的这一轮） */
  turnsUsed?: number;
  /** 本轮协作总轮次预算 */
  maxTurns?: number;
  /** 是否还有足够预算继续分派（默认根据 turnsUsed / maxTurns 推导） */
  canDispatch?: boolean;
  /** 本轮已经发言过的成员姓名 */
  spokenMembers?: readonly string[];
}

/**
 * 成员回复里没有分派目标时，宿主自动唤醒通用助手时附带的交接提示词。
 *
 * 默认要求协调者直接总结；只有在确有尚未开始的子任务时才使用行首分派块。
 * 提示词中不出现 @ 控制标记，避免在共享上下文里强化模型用 @ 点名。
 */
export function buildCoordinatorReviewPrompt(input: CoordinatorReviewInput): string {
  const maxTurns = input.maxTurns ?? MAX_GROUP_TURNS;
  const turnsUsed = input.turnsUsed;
  const canDispatch =
    input.canDispatch ??
    (turnsUsed === undefined ? true : turnsUsed + 2 < maxTurns);
  const lines = [
    `【协作交接】来自成员「${input.memberName}」的回复${
      input.emptyOutput
        ? "没有产出有效内容，请判断是继续说明、改派还是向用户说明情况。"
        : "见上一条消息，本轮发言告一段落。"
    }`,
    "请你作为协调者接手复核，对照用户最初的目标判断下一步：",
    "1. 默认做法：如果任务已经完成或无需继续，请直接向用户总结最终结果（结论、关键产物、遗留事项），总结正文不要出现 @ 符号，也不要写分派块。",
    "2. 确有待办时再分派：只有当用户最初的目标里还存在尚未开始或尚未完成的明确子任务，才在回复最开头写分派块继续安排。",
    "   - 分派块必须从回复第一行开始，每个分派单独一行，行首写 @完整姓名 后跟一个空格和具体任务，每行只写一位成员；",
    "   - 分派块遇到第一个不是 @姓名 开头的行就结束，后面的正文不会再触发接话，正文里的 @ 只是提及；",
    "   - 系统会按行顺序串行执行（不是同时并行），后一位能看到前一位的产出，互不依赖的任务可以在同一条回复中用多行一次列出；",
    "   - 只在文字里写姓名或把 @ 写在正文中间不会触发接话，任务会被遗漏。",
  ];
  if (input.spokenMembers && input.spokenMembers.length > 0) {
    lines.push(
      `3. 本轮已经发言过的成员：${input.spokenMembers.join("、")}。默认不要再次分派这些成员；确实需要返工时，才在该成员姓名后紧跟【返工】再写任务（例如 @成员【返工】请修改…），同一成员最多返工 1 次。`,
    );
  } else {
    lines.push(
      "3. 已发言成员默认不要重复分派；确实需要返工时，才在该成员姓名后紧跟【返工】再写任务（例如 @成员【返工】请修改…），同一成员最多返工 1 次。",
    );
  }
  if (!canDispatch) {
    lines.push(
      `4. 本轮协作已用 ${turnsUsed ?? maxTurns}/${maxTurns} 轮，没有剩余预算继续分派：请不要再写分派块，也不要出现 @，直接总结当前进展与后续建议。`,
    );
  } else if (turnsUsed !== undefined) {
    lines.push(
      `4. 本轮协作已用 ${turnsUsed}/${maxTurns} 轮，请控制分派数量，保留至少 1 轮用于最终总结。`,
    );
  }
  return lines.join("\n");
}
