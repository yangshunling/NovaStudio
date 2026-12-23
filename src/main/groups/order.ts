/**
 * 群列表排序规则
 *
 * 置顶群固定在最前（按置顶时间倒序），其余按会话最近活动时间倒序；
 * 与会话列表「置顶组」的排序保持一致。
 */

import type { GroupSummary } from "../../shared/types";

export function sortGroupSummaries(groups: GroupSummary[]): GroupSummary[] {
  return [...groups].sort((a, b) => {
    const pinDiff = (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0);
    if (pinDiff !== 0) return pinDiff;
    return b.session.updatedAt - a.session.updatedAt;
  });
}
