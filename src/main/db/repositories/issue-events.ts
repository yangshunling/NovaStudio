/**
 * Issue 生命周期事件（SQLite repository）
 *
 * 事件只追加、不更新；seq 自增用于跨进程 / 实时推送后的稳定排序。
 */

import { randomUUID } from "crypto";
import type { DbContext } from "../context";
import type {
  IssueEvent,
  IssueEventActorType,
  IssueEventPayload,
  IssueEventType,
} from "../../../shared/types";

export interface AddIssueEventInput {
  issueId: string;
  type: IssueEventType;
  actorType: IssueEventActorType;
  actorId?: string | null;
  actorName?: string | null;
  payload?: IssueEventPayload;
  createdAt?: number;
}

/** 某个 Issue 的完整生命周期事件（按发生顺序） */
export function listIssueEvents(ctx: DbContext, issueId: string): IssueEvent[] {
  const rows = ctx
    .prepare(
      "SELECT * FROM issue_events WHERE issue_id = ? ORDER BY seq ASC",
    )
    .all(issueId) as any[];
  return rows.map(rowToIssueEvent);
}

/** 删除某个 Issue 的全部生命周期事件（Issue 被删除时清理） */
export function deleteIssueEvents(ctx: DbContext, issueId: string): void {
  ctx.prepare("DELETE FROM issue_events WHERE issue_id = ?").run(issueId);
}

/** 追加一条生命周期事件 */
export function addIssueEvent(
  ctx: DbContext,
  input: AddIssueEventInput,
): IssueEvent {
  const id = randomUUID();
  const createdAt = input.createdAt ?? Date.now();
  const payload = input.payload ?? {};
  const info = ctx
    .prepare(
      `INSERT INTO issue_events
        (id, issue_id, type, actor_type, actor_id, actor_name, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      input.issueId,
      input.type,
      input.actorType,
      input.actorId ?? null,
      input.actorName ?? null,
      JSON.stringify(payload),
      createdAt,
    );
  return {
    seq: Number(info.lastInsertRowid),
    id,
    issueId: input.issueId,
    type: input.type,
    actorType: input.actorType,
    actorId: input.actorId ?? null,
    actorName: input.actorName ?? null,
    payload,
    createdAt,
  };
}

function parsePayload(raw: unknown): IssueEventPayload {
  if (typeof raw !== "string" || !raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as IssueEventPayload) : {};
  } catch {
    return {};
  }
}

function rowToIssueEvent(row: any): IssueEvent {
  return {
    seq: Number(row.seq),
    id: row.id,
    issueId: row.issue_id,
    type: row.type as IssueEventType,
    actorType: row.actor_type as IssueEventActorType,
    actorId: row.actor_id ?? null,
    actorName: row.actor_name ?? null,
    payload: parsePayload(row.payload_json),
    createdAt: row.created_at,
  };
}
