/**
 * 群聊成员身份解析
 *
 * 群聊里「某条分派 / 回复属于谁」统一走这里解析，不再直接依赖单个数据源：
 * 1. 当前群成员名册（与 @ 选择器同源，进入群聊时已随群摘要加载）；
 * 2. 全局员工目录（成员被移出群但员工仍在，或需要取最新姓名 / 头像）；
 * 3. 消息上固化的展示快照（员工已被删除时仍能还原「当时是谁」）；
 * 4. 都没有时区分「目录尚未就绪」与「确实不存在」，不再一律当作「员工已失效」。
 */

import { useCallback } from "react";
import type { GroupMemberSnapshot } from "@shared/types";
import { useChatStore } from "../stores/chat";
import { useGroupsStore } from "../stores/groups";
import { useEmployeesStore } from "../stores/employees";

export interface ResolvedGroupMember {
  employeeId: string;
  name: string;
  role: string;
  avatar: string | null;
}

export type GroupMemberResolution =
  | ({ status: "resolved" } & ResolvedGroupMember)
  | { status: "loading" }
  | { status: "missing" };

export function useGroupMemberResolver(): (
  employeeId: string | null | undefined,
  snapshot?: GroupMemberSnapshot | null,
) => GroupMemberResolution {
  const groupId = useChatStore(
    (s) =>
      s.sessions.find((item) => item.id === s.currentSessionId)?.groupId ??
      null,
  );
  const members = useGroupsStore((s) =>
    groupId
      ? (s.groups.find((group) => group.id === groupId)?.members ?? null)
      : null,
  );
  const employees = useEmployeesStore((s) => s.employees);
  const directoryReady = useEmployeesStore((s) => s.loaded);

  return useCallback(
    (employeeId, snapshot) => {
      if (!employeeId) return { status: "missing" };

      const member = members?.find((item) => item.id === employeeId);
      if (member) {
        return {
          status: "resolved",
          employeeId,
          name: member.name,
          role: member.role,
          avatar: member.avatar,
        };
      }

      const employee = employees.find((item) => item.id === employeeId);
      if (employee) {
        return {
          status: "resolved",
          employeeId,
          name: employee.name,
          role: employee.role,
          avatar: employee.avatar,
        };
      }

      if (
        snapshot &&
        snapshot.employeeId === employeeId &&
        snapshot.name.trim().length > 0
      ) {
        return {
          status: "resolved",
          employeeId,
          name: snapshot.name,
          role: snapshot.role,
          avatar: null,
        };
      }

      // 目录从未成功加载过：只能认为信息尚未就绪，不能断言成员已不存在
      return directoryReady ? { status: "missing" } : { status: "loading" };
    },
    [members, employees, directoryReady],
  );
}
