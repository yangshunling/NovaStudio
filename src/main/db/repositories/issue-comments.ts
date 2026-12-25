/**
 * Issue 评论（SQLite repository）
 */

import { randomUUID } from "crypto";
import type { DbContext } from "../context";
import type { IssueComment } from "../../../shared/types";

export interface AddIssueCommentInput {
  issueId: string;
  content: string;
  authorType?: "user";
  authorName?: string | null;
}

export function listIssueComments(
  ctx: DbContext,
  issueId: string,
): IssueComment[] {
  const rows = ctx
    .prepare(
      "SELECT * FROM issue_comments WHERE issue_id = ? ORDER BY created_at ASC, rowid ASC",
    )
    .all(issueId) as any[];
  return rows.map(rowToIssueComment);
}

/** 尚未被继续执行消费的评论（按时间顺序） */
export function listPendingIssueComments(
  ctx: DbContext,
  issueId: string,
): IssueComment[] {
  const rows = ctx
    .prepare(
      "SELECT * FROM issue_comments WHERE issue_id = ? AND consumed_at IS NULL ORDER BY created_at ASC, rowid ASC",
    )
    .all(issueId) as any[];
  return rows.map(rowToIssueComment);
}

export function addIssueComment(
  ctx: DbContext,
  input: AddIssueCommentInput,
): IssueComment {
  const id = randomUUID();
  const createdAt = Date.now();
  const authorType = input.authorType ?? "user";
  const authorName = input.authorName ?? null;
  ctx
    .prepare(
      `INSERT INTO issue_comments
        (id, issue_id, author_type, author_name, content, consumed_at, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?)`,
    )
    .run(id, input.issueId, authorType, authorName, input.content, createdAt);
  return {
    id,
    issueId: input.issueId,
    authorType,
    authorName,
    content: input.content,
    createdAt,
  };
}

/** 标记评论已被继续执行消费 */
export function markIssueCommentsConsumed(
  ctx: DbContext,
  ids: readonly string[],
  consumedAt: number = Date.now(),
): void {
  if (ids.length === 0) return;
  const placeholders = ids.map(() => "?").join(", ");
  ctx
    .prepare(
      `UPDATE issue_comments SET consumed_at = ? WHERE id IN (${placeholders})`,
    )
    .run(consumedAt, ...ids);
}

export function deleteIssueComment(ctx: DbContext, commentId: string): void {
  ctx.prepare("DELETE FROM issue_comments WHERE id = ?").run(commentId);
}

export function deleteIssueComments(ctx: DbContext, issueId: string): void {
  ctx.prepare("DELETE FROM issue_comments WHERE issue_id = ?").run(issueId);
}

function rowToIssueComment(row: any): IssueComment {
  return {
    id: row.id,
    issueId: row.issue_id,
    authorType: "user",
    authorName: row.author_name ?? null,
    content: row.content,
    createdAt: row.created_at,
  };
}
