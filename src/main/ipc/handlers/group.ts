/**
 * AI 团队（群组协作）相关 IPC：列表 / 新建 / 改名 / 成员增删 / 删除
 */

import type { AgentService } from "../../agents/agent-service";
import { getDbContext } from "../../db/default-context";
import {
  addMembersToGroup,
  clearGroupHistory,
  createGroupWorkspace,
  deleteGroupWorkspace,
  listGroupSummaries,
  removeMemberFromGroup,
  renameGroupWorkspace,
  setGroupPinned,
  updateGroupWorkspace,
} from "../../groups/service";
import { handle } from "../register";

export function registerGroupHandlers(service: AgentService): void {
  handle("group:list", () => listGroupSummaries(getDbContext()));

  handle("group:create", (input) =>
    createGroupWorkspace(getDbContext(), service, input),
  );

  handle("group:rename", ({ groupId, name }) =>
    renameGroupWorkspace(getDbContext(), groupId, name),
  );

  handle("group:update", ({ groupId, ...patch }) =>
    updateGroupWorkspace(getDbContext(), groupId, patch),
  );

  handle("group:addMembers", ({ groupId, employeeIds }) =>
    addMembersToGroup(getDbContext(), groupId, employeeIds),
  );

  handle("group:removeMember", ({ groupId, employeeId }) =>
    removeMemberFromGroup(getDbContext(), groupId, employeeId),
  );

  handle("group:clearHistory", ({ groupId }) =>
    clearGroupHistory(getDbContext(), service, groupId),
  );

  handle("group:delete", ({ groupId }) =>
    deleteGroupWorkspace(getDbContext(), service, groupId),
  );

  handle("group:setPinned", ({ groupId, pinned }) =>
    setGroupPinned(getDbContext(), groupId, Boolean(pinned)),
  );
}
