/**
 * 群聊 @ 提及解析（纯函数）
 *
 * 两套入口，语义严格区分：
 * - `parseMentionTargets`：扫描全文任意位置的 `@成员`，用于通用提及解析；
 * - `parseDispatchDirectives` / `parseDispatchMentions`：只解析发言者回复
 *   **开头连续的分派块**（每个分派独占一行，行首 `@完整姓名 任务`），
 *   正文里的 @ 只当作提及、不再触发接力。主进程调度与渲染层协作链路共用
 *   这一套规则。
 *
 * 共同规则：只认启用成员的全名与协调者名称，按姓名长度降序匹配避免短名
 * 误命中；忽略代码块 / 行内代码里的 @；忽略 @ 当前发言者自己。
 */

import type { GroupMemberSummary } from "./types/group";
import { isEmailAt, maskCode } from "./mention-text.ts";

/** 一次用户请求内最多执行的协作轮次数（含用户初始 @、接力、协调者复核与分派） */
export const MAX_GROUP_TURNS = 8;

/** 同一成员在一轮协作里最多允许被显式【返工】的次数 */
export const MAX_MEMBER_REWORKS = 1;

/** 一次 @ 解析命中的目标：employeeId 为 null 表示通用助手（协调者） */
export interface MentionTarget {
  employeeId: string | null;
  name: string;
  /** 行首姓名后紧跟【返工】标记时为 true（仅分派块解析产出） */
  rework?: true;
}

/** 分派块中的一行：发给某位成员的任务 */
export interface DispatchDirective {
  target: MentionTarget;
  /** 去掉行首 @姓名 与【返工】标记后的任务正文 */
  task: string;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface ParseMentionOptions {
  /** 协调者可用名称（默认 Claude / 通用助手） */
  assistantNames?: readonly string[];
  /**
   * 当前发言者：成员传其 id（忽略自我 @），协调者传 null（忽略 @自己）；
   * 不传表示不做排除。
   */
  excludeEmployeeId?: string | null;
}

/** 组装可被 @ 的候选目标（成员按启用过滤，发言者自己不参与） */
function buildCandidates(
  members: readonly Pick<GroupMemberSummary, "id" | "name" | "enabled">[],
  options: ParseMentionOptions,
  includeAssistant: boolean,
): MentionTarget[] {
  const candidates: MentionTarget[] = [];
  const seenNames = new Set<string>();
  const pushCandidate = (candidate: MentionTarget): void => {
    const name = candidate.name.trim();
    if (!name || seenNames.has(name)) return;
    seenNames.add(name);
    candidates.push({ ...candidate, name });
  };

  for (const member of members) {
    if (!member.enabled) continue;
    if (options.excludeEmployeeId === member.id) continue;
    pushCandidate({ employeeId: member.id, name: member.name });
  }
  if (includeAssistant) {
    const assistantNames = options.assistantNames ?? ["Claude", "通用助手"];
    for (const name of assistantNames) {
      pushCandidate({ employeeId: null, name });
    }
  }
  // 长名优先，避免「产品」抢先命中「产品经理」
  candidates.sort((a, b) => b.name.length - a.name.length);
  return candidates;
}

/**
 * 从任意一条群消息里解析显式 @ 目标（按出现顺序、单条内去重）。
 *
 * - 只认启用成员的全名与协调者名称，按姓名长度降序匹配避免短名误命中；
 * - 忽略代码块 / 行内代码里的 @；
 * - 忽略 @ 当前发言者自己，避免自循环。
 */
export function parseMentionTargets(
  text: string,
  members: readonly Pick<GroupMemberSummary, "id" | "name" | "enabled">[],
  options: ParseMentionOptions = {},
): MentionTarget[] {
  const cleaned = maskCode(text ?? "");
  if (!cleaned.trim()) return [];

  const candidates = buildCandidates(
    members,
    options,
    options.excludeEmployeeId !== null,
  );
  if (candidates.length === 0) return [];

  const pattern = new RegExp(
    `[@＠](?:${candidates.map((c) => escapeRegExp(c.name)).join("|")})`,
    "g",
  );

  const targets: MentionTarget[] = [];
  const seenTargets = new Set<string | null>();
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(cleaned)) !== null) {
    // 邮箱地址里的 @（如 a@b.com）不算提及；bug@小美、1.@小美 仍正常命中
    if (isEmailAt(cleaned, match.index)) continue;
    const matchedName = match[0].slice(1);
    const candidate = candidates.find((item) => item.name === matchedName);
    if (!candidate) continue;
    if (seenTargets.has(candidate.employeeId)) continue;
    seenTargets.add(candidate.employeeId);
    targets.push(candidate);
  }
  return targets;
}

/** 行首可选的列表 / 强调装饰（`- `、`1. `、`**` 等） */
const LINE_DECORATION = /^\s*(?:[-*•]\s+|\d+[.)、]\s*)?(?:\*\*|__|\*|_)?/;
/** 姓名后必须出现分隔符，避免「@产品经理」误命中「@产品经理助理」 */
const AFTER_NAME_BOUNDARY =
  /^(?:$|[\s:：,，。.、;；!！?？)）\]】]|\*\*|__|\*|_|【返工】|\[返工\])/;
/** 姓名后的返工标记（允许前后带 Markdown 强调） */
const REWORK_MARKER =
  /^(?:\*\*|__|\*|_)?\s*(?:【返工】|\[返工\])\s*(?:\*\*|__|\*|_)?/;

/**
 * 解析发言者回复开头连续的分派块。
 *
 * 规则：
 * - 跳过开头空行；从第一个非空行起，只接受行首（可带列表 / 强调装饰）
 *   以 `@姓名` 开头的行，每行最多一个目标；
 * - 遇到第一个不是 `@姓名` 开头的行、或分派块中间的空行即停止，
 *   之后正文里的 @ 一律不算派活；
 * - 姓名后必须有空白 / 标点 / 强调符或结束，否则视为无效（如 @产品经理助理）；
 * - 姓名后可紧跟【返工】标记，表示对已发言成员的返工分派。
 */
export function parseDispatchDirectives(
  text: string,
  members: readonly Pick<GroupMemberSummary, "id" | "name" | "enabled">[],
  options: ParseMentionOptions = {},
): DispatchDirective[] {
  // 不预先遮罩代码块：代码围栏行本身不是分派行，会自动终止分派块
  const source = text ?? "";
  if (!source.trim()) return [];

  const candidates = buildCandidates(
    members,
    options,
    options.excludeEmployeeId !== null,
  );
  if (candidates.length === 0) return [];

  const directives: DispatchDirective[] = [];
  let startedBlock = false;
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+$/, "");
    if (!line.trim()) {
      if (startedBlock) break;
      continue;
    }
    const decoration = line.match(LINE_DECORATION);
    const atIndex = decoration ? decoration[0].length : 0;
    const atChar = line[atIndex];
    if (atChar !== "@" && atChar !== "＠") break;

    startedBlock = true;
    const rest = line.slice(atIndex + 1);
    const candidate = candidates.find((item) =>
      rest.startsWith(item.name),
    );
    if (!candidate) continue;
    const afterName = rest.slice(candidate.name.length);
    if (!AFTER_NAME_BOUNDARY.test(afterName)) continue;

    let task = afterName;
    let rework = false;
    const reworkMatch = task.match(REWORK_MARKER);
    if (reworkMatch) {
      rework = true;
      task = task.slice(reworkMatch[0].length);
    }
    // 去掉 Markdown 收尾强调与紧跟的冒号，保留干净的任务正文
    task = task
      .replace(/^(?:\*\*|__|\*|_)\s*/, "")
      .replace(/^[：:]\s*/, "")
      .trim();

    directives.push({
      target: {
        employeeId: candidate.employeeId,
        name: candidate.name,
        ...(rework ? { rework: true as const } : {}),
      },
      task,
    });
  }
  return directives;
}

/**
 * 解析分派块里的全部目标（按出现顺序、按目标去重；忽略任务正文）。
 */
export function parseDispatchMentions(
  text: string,
  members: readonly Pick<GroupMemberSummary, "id" | "name" | "enabled">[],
  options: ParseMentionOptions = {},
): MentionTarget[] {
  const targets: MentionTarget[] = [];
  const seenTargets = new Set<string | null>();
  for (const directive of parseDispatchDirectives(text, members, options)) {
    const id = directive.target.employeeId;
    if (seenTargets.has(id)) continue;
    seenTargets.add(id);
    targets.push(directive.target);
  }
  return targets;
}
