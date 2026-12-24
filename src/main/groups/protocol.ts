/**
 * 团队协作协议
 *
 * 统一触发规则：群里任何一位发言者（用户、通用助手或数字员工）的回复里
 * 只要明确 @ 了某位启用成员（或通用助手），宿主就直接让被 @ 的人接话，
 * 不需要协调者中转；只有整条回复里没有任何可识别的 @ 时，才把通用助手
 * （协调者）请出来分析并决定下一步或向用户总结。
 *
 * @ 解析等纯函数放在 shared/group-mentions，渲染层协作链路共用同一套规则；
 * 这里保留主进程侧的协议导出与交接提示词。
 */

import { GROUP_ASSISTANT_NAME } from "../agents/chat-identity.ts";
import { MAX_GROUP_DISPATCHES } from "../../shared/group-mentions.ts";

export {
  findUnmentionedMemberNames,
  MAX_GROUP_DISPATCHES,
  parseMentionTargets,
} from "../../shared/group-mentions.ts";
export type { MentionTarget } from "../../shared/group-mentions.ts";

interface CoordinatorReviewInput {
  /** 刚完成工作的成员姓名 */
  memberName: string;
  /** 该成员本轮是否没有产出任何正文 */
  emptyOutput: boolean;
  /** 已发生的连续 @ 接球 / 派活次数 */
  hop: number;
  /** 派活次数上限 */
  maxDispatches?: number;
  /** 本轮对话里只写了姓名、没有 @ 的成员（兜底提醒，避免并行任务被遗漏） */
  pendingMembers?: readonly string[];
}

/**
 * 成员回复里没有任何 @ 时，宿主自动唤醒通用助手时附带的交接提示词。
 *
 * 通用助手据此分析成员产出，决定继续 @ 下一位还是向用户总结交付。
 */
export function buildCoordinatorReviewPrompt(input: CoordinatorReviewInput): string {
  const max = input.maxDispatches ?? MAX_GROUP_DISPATCHES;
  const lines = [
    `@${GROUP_ASSISTANT_NAME} 【协作交接】成员「${input.memberName}」${
      input.emptyOutput
        ? "本轮没有产出有效回复，请判断是重新 @ 该成员、改派其他成员，还是向用户说明情况。"
        : "的回复里没有 @ 其他成员，本轮发言告一段落，回复见上一条消息。"
    }`,
    "请你作为协调者立刻接手，对照用户最初的目标分析该成员的产出：",
    "1. 如果还需要其他成员继续推进下一步，请对每一位要安排的成员单独写 @完整姓名（可以一次安排多位并行推进；整条回复以第一个 @完整姓名 开头，姓名后接一个空格），一句话说明理由并给出明确的下一步任务，并逐项检查本轮对话中已提出但尚未执行的后续事项，不要遗漏；只在文字里写到成员姓名而不加 @ 不会触发接话，该成员的任务会被遗漏。",
    "2. 如果任务已经完成或无需继续，请直接向用户总结最终结果（结论、关键产物、遗留事项），总结中不要出现 @ 符号。",
  ];
  if (
    input.hop < max &&
    input.pendingMembers &&
    input.pendingMembers.length > 0
  ) {
    lines.push(
      `提醒：本轮对话中提到了成员「${input.pendingMembers.join("、")}」但没有用 @ 分派。如果确实还有需要他们承接的任务，请按第 1 条用 @完整姓名 明确分派；如果只是提及或已无需继续，请按第 2 条总结并忽略此提醒。`,
    );
  }
  if (input.hop >= max) {
    lines.push(
      `注意：本轮协作已经达到步数上限（${max} 次），请不要再 @ 任何成员，直接向用户总结当前进展与后续建议，且不要出现 @ 符号。`,
    );
  }
  return lines.join("\n");
}
