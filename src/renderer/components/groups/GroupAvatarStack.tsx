/**
 * 群头像堆叠：通用助手（固定在场）+ 前几位成员的头像
 */

import claudeAvatarUrl from "../../assets/claude.png";
import type { GroupMemberSummary } from "@shared/types";
import { EmployeeAvatar } from "../employees/EmployeeAvatar";
import { DEFAULT_ASSISTANT } from "../../lib/default-assistant";

export function GroupAvatarStack({
  members,
  size = 20,
  max = 3,
}: {
  members: Pick<GroupMemberSummary, "id" | "name" | "avatar">[];
  size?: number;
  max?: number;
}) {
  const shown = members.slice(0, max);
  return (
    <span className="flex shrink-0 items-center -space-x-1.5">
      <img
        src={claudeAvatarUrl}
        alt={DEFAULT_ASSISTANT.name}
        width={size}
        height={size}
        draggable={false}
        className="relative shrink-0 rounded-full object-cover ring-1 ring-surface"
        style={{ width: size, height: size }}
      />
      {shown.map((member) => (
        <EmployeeAvatar
          key={member.id}
          employee={{ name: member.name, avatar: member.avatar }}
          size={size}
          className="relative ring-1 ring-surface"
        />
      ))}
    </span>
  );
}
