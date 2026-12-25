/**
 * Issue 生命周期事件记录
 *
 * 统一「写库 + 推送」两步。生命周期记录属于旁路观测，失败只记录日志，
 * 不能反过来影响 Issue 本身的创建 / 指派 / 状态流转。
 */

import type { Emit } from "../../shared/contracts/ipc";
import type { DbContext } from "../db/context";
import type { IssueEvent } from "../../shared/types";
import {
  addIssueEvent,
  type AddIssueEventInput,
} from "../db/repositories/issue-events";

export function recordIssueEvent(
  ctx: DbContext,
  emit: Emit,
  input: AddIssueEventInput,
): IssueEvent | null {
  try {
    const event = addIssueEvent(ctx, input);
    emit("issues:event", event);
    return event;
  } catch (err) {
    console.warn("[issues] 记录生命周期事件失败：", err);
    return null;
  }
}
