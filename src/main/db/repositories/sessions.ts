/**
 * 会话与消息操作（SQLite repository）
 *
 * 只包含该领域的 SQL 与行映射；连接与语句缓存通过显式传入的 DbContext 提供。
 */

import { randomUUID } from "crypto";
import type { DbContext } from "../context";
import { parseJsonSafe } from "../../../shared/json";
import type { Message, Session, SessionSource } from "../../../shared/types";
import { t } from "../../i18n";

// ============================================================================
// 会话操作
// ============================================================================

/**
 * 创建新会话。title 取首条用户消息前缀。
 * projectId 可为 null —— 会话可以先创建、稍后再绑定工作目录。
 */
export function createSession(ctx: DbContext,
  agentId: string,
  projectId: string | null,
  cwd: string,
  title?: string,
  configDir?: string | null,
  source: SessionSource = "chat",
  employeeId?: string | null,
  permissionMode?: string | null,
  model?: string | null,
  groupId?: string | null,
  effortLevel?: string | null,
): Session {
  const id = randomUUID();
  const now = Date.now();
  const resolvedTitle = title || t("shell.main.db.newSessionTitle");

  ctx.prepare(
    "INSERT INTO sessions (id, project_id, employee_id, agent_id, agent_session_id, title, cwd, config_dir, permission_mode, model, source, group_id, effort_level, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(
    id,
    projectId,
    employeeId ?? null,
    agentId,
    null,
    resolvedTitle,
    cwd,
    configDir ?? null,
    permissionMode ?? null,
    model ?? null,
    source,
    groupId ?? null,
    effortLevel ?? null,
    now,
    now,
  );

  return {
    id,
    projectId,
    employeeId: employeeId ?? null,
    source,
    groupId: groupId ?? null,
    agentId,
    agentSessionId: null,
    permissionMode: permissionMode ?? null,
    model: model ?? null,
    effortLevel: effortLevel ?? null,
    title: resolvedTitle,
    cwd,
    configDir: configDir ?? null,
    createdAt: now,
    updatedAt: now,
    messageCount: 0,
    pinnedAt: null,
    messages: [],
  };
}

/**
 * 绑定 / 切换 / 解绑会话的项目，并同步工作目录。
 *
 * resetAgentSession 为 true 时清空 CLI 会话引用：切换目录后旧引用
 * （如 Claude 的会话文件按 cwd 归档）无法可靠恢复，主动开启新上下文，
 * 本地已持久化的消息不受影响。
 */
export function setSessionProject(ctx: DbContext,
  sessionId: string,
  projectId: string | null,
  cwd: string,
  resetAgentSession: boolean,
): void {
  const now = Date.now();
  if (resetAgentSession) {
    ctx.prepare(
      "UPDATE sessions SET project_id = ?, cwd = ?, agent_session_id = NULL, updated_at = ? WHERE id = ?",
    ).run(projectId, cwd, now, sessionId);
    return;
  }
  ctx.prepare(
    "UPDATE sessions SET project_id = ?, cwd = ?, updated_at = ? WHERE id = ?",
  ).run(projectId, cwd, now, sessionId);
}

/**
 * 清空会话的 CLI 引用（CLI 侧会话已不存在 / 无法恢复时使用）。
 * 保留本地 messages，界面历史不丢；下一次运行会自动开启新上下文。
 */
export function clearAgentSessionId(ctx: DbContext, sessionId: string): void {
  ctx.prepare(
    "UPDATE sessions SET agent_session_id = NULL, updated_at = ? WHERE id = ?",
  ).run(Date.now(), sessionId);
}

/** 更新会话的 agent session 引用（用于多轮 --resume；引用形态由 provider 解释） */
export function updateAgentSessionId(ctx: DbContext, sessionId: string, agentSessionId: string): void {
  ctx.prepare(
    "UPDATE sessions SET agent_session_id = ?, updated_at = ? WHERE id = ?",
  ).run(agentSessionId, Date.now(), sessionId);
}

/**
 * 改写会话的权限模式。
 *
 * 只影响本会话后续运行，不碰 agent_session_id：权限是运行参数，不是上下文，
 * 换档位不应该重置 --resume，也不更新 updated_at，
 * 避免只是改权限就把会话顶到列表最前。
 */
export function setSessionPermissionMode(ctx: DbContext,
  sessionId: string,
  permissionMode: string,
): void {
  ctx.prepare("UPDATE sessions SET permission_mode = ? WHERE id = ?").run(
    permissionMode,
    sessionId,
  );
}

/**
 * 改写会话级模型；null 表示恢复「跟随 Agent 默认模型」。
 *
 * 与权限模式一样不影响 agent_session_id：换模型不重置 --resume，
 * 也不更新 updated_at，避免只是改模型就把会话顶到列表最前。
 */
export function setSessionModel(ctx: DbContext,
  sessionId: string,
  model: string | null,
): void {
  ctx.prepare("UPDATE sessions SET model = ? WHERE id = ?").run(model, sessionId);
}

/**
 * 改写会话级推理档位；null 表示恢复「跟随 Agent 默认档位」。
 *
 * 与模型 / 权限一样不影响 agent_session_id，也不更新 updated_at。
 */
export function setSessionEffortLevel(ctx: DbContext,
  sessionId: string,
  effortLevel: string | null,
): void {
  ctx.prepare("UPDATE sessions SET effort_level = ? WHERE id = ?").run(
    effortLevel,
    sessionId,
  );
}

/**
 * 记录会话实际使用的 CLI 配置目录（普通会话的 base home / 群聊成员 home）。
 *
 * 必须在启动进程前落库：历史回放 / --resume 都按这个目录定位会话 JSONL，
 * 晚一步就等于在旧目录里找一个不存在的会话。
 */
export function setSessionConfigDir(ctx: DbContext,
  sessionId: string,
  configDir: string | null,
): void {
  ctx.prepare("UPDATE sessions SET config_dir = ? WHERE id = ?").run(
    configDir,
    sessionId,
  );
}

/**
 * 清除会话的 CLI 引用（config_dir + agent_session_id）。
 *
 * 工作流 attempt 结束时 JSONL 已删除，本地 messages 仍然保留，
 * 因此可以安全地丢掉这两个定位字段，避免后续反复扫描 projects 目录。
 */
export function clearSessionCliRef(ctx: DbContext, sessionId: string): void {
  ctx.prepare(
    "UPDATE sessions SET agent_session_id = NULL, config_dir = NULL WHERE id = ?",
  ).run(sessionId);
}

/** 仍持有 CLI 引用的工作流会话（启动时清理异常退出遗留的 JSONL） */
export function listWorkflowSessionIdsWithCliRef(ctx: DbContext): string[] {
  const rows = ctx.prepare(
    "SELECT id FROM sessions WHERE source = 'workflow' AND agent_session_id IS NOT NULL",
  ).all() as Array<{ id: string }>;
  return rows.map((row) => row.id);
}

/** 更新会话标题 */
export function setSessionTitle(ctx: DbContext, sessionId: string, title: string): void {
  ctx.prepare("UPDATE sessions SET title = ?, updated_at = ? WHERE id = ?").run(
    title,
    Date.now(),
    sessionId,
  );
}

/**
 * 置顶 / 取消置顶会话。
 * 不改 updated_at：置顶是浏览偏好，不应把会话重新算进「今天」或改变排序时间。
 */
export function setSessionPinned(ctx: DbContext, sessionId: string, pinned: boolean): void {
  ctx.prepare("UPDATE sessions SET pinned_at = ? WHERE id = ?").run(
    pinned ? Date.now() : null,
    sessionId,
  );
}

/**
 * 追加一条消息到 messages 表（content_json 存储 AgentEvent[] 的 JSON 序列化）。
 * 一次 run 产生一条 user 消息 + 一条 assistant 消息；多次 run（对话场景）自然追加。
 */
export function saveSessionMessage(ctx: DbContext, sessionId: string, msg: Message): void {
  ctx.prepare(
    "INSERT INTO messages (id, session_id, role, employee_id, content_json, meta_json, timestamp, preview_text) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(
    msg.id,
    sessionId,
    msg.role,
    msg.employeeId ?? null,
    JSON.stringify(msg.content),
    msg.meta ? JSON.stringify(msg.meta) : null,
    msg.timestamp,
    previewFromContent(msg.content),
  );
}

/** 行 → 领域消息；单条损坏跳过，不影响其余历史 */
function parseMessageRows(rows: any[]): Message[] {
  const messages: Message[] = [];
  for (const row of rows) {
    // 单条消息损坏不应让整个会话打不开：跳过它，其余历史照常回放
    const content = parseJsonSafe<Message["content"] | null>(
      row.content_json,
      null,
    );
    if (!Array.isArray(content)) continue;

    messages.push({
      id: row.id,
      role: row.role,
      content,
      timestamp: row.timestamp,
      /*
       * NULL 视为「没有记录」而不是「当时就没用员工」：
       * 补列前的历史消息都是 NULL，交给渲染层回退到会话当前绑定，
       * 否则升级后老会话的回复会全部退回 Claude 头像。
       */
      employeeId: row.employee_id ?? undefined,
      ...(row.meta_json
        ? { meta: parseJsonSafe<Message["meta"] | undefined>(row.meta_json, undefined) }
        : {}),
    });
  }
  return messages;
}

/**
 * 大消息延后一拍再序列化 / 落库。
 *
 * assistant 内容最大可达数 MB，`JSON.stringify` 是同步的；放到当前 IPC 批次
 * 结束后执行，避免回复收尾时和渲染层的事件处理挤在同一帧。
 */
export async function saveSessionMessageAsync(ctx: DbContext,
  sessionId: string,
  msg: Message,
): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
  saveSessionMessage(ctx, sessionId, msg);
}

/** 读取会话的全部持久化消息（按时间正序）。无数据时返回 null，表示回退到 provider 回放。 */
export function readSessionMessages(ctx: DbContext, sessionId: string): Message[] | null {
  const rows = ctx.prepare(
    "SELECT * FROM messages WHERE session_id = ? ORDER BY timestamp ASC, rowid ASC",
  ).all(sessionId) as any[];
  if (rows.length === 0) return null;
  const messages = parseMessageRows(rows);
  return messages.length > 0 ? messages : null;
}

/** 读取会话最后一条用户消息（关键词门禁等只看尾部的场景，避免解析全部历史） */
export function readLastUserMessage(
  ctx: DbContext,
  sessionId: string,
): Message | null {
  const row = ctx
    .prepare(
      "SELECT * FROM messages WHERE session_id = ? AND role = 'user' ORDER BY timestamp DESC, rowid DESC LIMIT 1",
    )
    .get(sessionId);
  if (!row) return null;
  const [message] = parseMessageRows([row]);
  return message ?? null;
}

/**
 * 读取会话最近若干轮对话（锚定倒数第 userTurns 条 user 消息，读到末尾）。
 *
 * 记忆归档等只看最后两轮的场景不必读取并解析整段历史；返回按时间正序的
 * 消息列表，调用方可直接复用 collectTurns。
 */
export function readRecentSessionMessages(
  ctx: DbContext,
  sessionId: string,
  userTurns = 2,
): Message[] | null {
  const turns = Math.max(1, Math.round(userTurns));
  const anchors = ctx
    .prepare(
      "SELECT timestamp, rowid FROM messages WHERE session_id = ? AND role = 'user' ORDER BY timestamp DESC, rowid DESC LIMIT ?",
    )
    .all(sessionId, turns) as Array<{ timestamp: number; rowid: number }>;
  if (anchors.length === 0) return null;
  // 倒数第 turns 条 user 消息（不足时就是最早那条）
  const anchor = anchors[anchors.length - 1];
  const rows = ctx
    .prepare(
      `SELECT * FROM messages
       WHERE session_id = ?
         AND (timestamp > ? OR (timestamp = ? AND rowid >= ?))
       ORDER BY timestamp ASC, rowid ASC`,
    )
    .all(sessionId, anchor.timestamp, anchor.timestamp, anchor.rowid) as any[];
  if (rows.length === 0) return null;
  const messages = parseMessageRows(rows);
  return messages.length > 0 ? messages : null;
}

interface SessionMessagePage {
  messages: Message[];
  hasMore: boolean;
}

/**
 * 分页读取最近 / 更早的消息。
 *
 * 先用 rowid 定位锚点再取前 N 条，避免同一毫秒内的消息在页边界被跳过。
 * 返回 null 表示本地没有任何消息（调用方可回退到 provider 历史）。
 */
export function readSessionMessagesPage(ctx: DbContext,
  sessionId: string,
  input: {
    limit: number;
    beforeTimestamp?: number;
    beforeMessageId?: string;
  },
): SessionMessagePage | null {
  const limit = Math.max(1, Math.min(500, Math.round(input.limit)));
  let rows: any[];
  if (input.beforeMessageId) {
    // 锚点必须限定在当前会话内：跨会话的消息 id 不能参与本会话的分页定位
    const anchor = ctx.prepare(
      "SELECT timestamp, rowid FROM messages WHERE id = ? AND session_id = ?",
    ).get(
      input.beforeMessageId,
      sessionId,
    ) as { timestamp: number; rowid: number } | undefined;
    if (anchor) {
      rows = ctx.prepare(
        `SELECT * FROM messages
         WHERE session_id = ? AND (timestamp < ? OR (timestamp = ? AND rowid < ?))
         ORDER BY timestamp DESC, rowid DESC LIMIT ?`,
      ).all(sessionId, anchor.timestamp, anchor.timestamp, anchor.rowid, limit + 1) as any[];
    } else if (input.beforeTimestamp !== undefined) {
      rows = ctx.prepare(
        `SELECT * FROM messages
         WHERE session_id = ? AND timestamp < ?
         ORDER BY timestamp DESC, rowid DESC LIMIT ?`,
      ).all(sessionId, input.beforeTimestamp, limit + 1) as any[];
    } else {
      // 游标失效（消息被删 / 跨会话）：返回空页，避免回落到最新页造成重复加载
      return { messages: [], hasMore: false };
    }
  } else if (input.beforeTimestamp !== undefined) {
    rows = ctx.prepare(
      `SELECT * FROM messages
       WHERE session_id = ? AND timestamp < ?
       ORDER BY timestamp DESC, rowid DESC LIMIT ?`,
    ).all(sessionId, input.beforeTimestamp, limit + 1) as any[];
  } else {
    rows = ctx.prepare(
      `SELECT * FROM messages
       WHERE session_id = ?
       ORDER BY timestamp DESC, rowid DESC LIMIT ?`,
    ).all(sessionId, limit + 1) as any[];
  }

  if (rows.length === 0) return null;
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit).reverse();
  return { messages: parseMessageRows(page), hasMore };
}

/** 会话是否已有本地消息（用于判断运行前是否需要从 CLI 侧补全历史） */
export function hasSessionMessages(ctx: DbContext, sessionId: string): boolean {
  return Boolean(
    ctx.prepare("SELECT 1 FROM messages WHERE session_id = ? LIMIT 1").get(
      sessionId,
    ),
  );
}

/**
 * 删除会话中某条消息之后的所有消息（按落库顺序 timestamp/rowid）。
 * 用于「重试失败轮次」：渲染层已把内存截断到该用户消息，数据库需要同步
 * 清掉旧的失败回复及后续内容，否则刷新后旧回复会重新出现。
 * 返回被删除的行数。
 */
export function deleteMessagesAfter(
  ctx: DbContext,
  sessionId: string,
  messageId: string,
): number {
  const anchor = ctx
    .prepare(
      "SELECT rowid AS row_id, timestamp FROM messages WHERE session_id = ? AND id = ? LIMIT 1",
    )
    .get(sessionId, messageId) as
    | { row_id: number; timestamp: number }
    | undefined;
  if (!anchor) return 0;
  const result = ctx
    .prepare(
      `DELETE FROM messages
       WHERE session_id = ?
         AND (timestamp > ? OR (timestamp = ? AND rowid > ?))`,
    )
    .run(sessionId, anchor.timestamp, anchor.timestamp, anchor.row_id);
  return result.changes;
}

/** 批量导入历史消息（一次事务，避免逐条写入放大 IO） */
export function importSessionMessages(ctx: DbContext,
  sessionId: string,
  messages: Message[],
): void {
  if (messages.length === 0) return;
  const insert = ctx.prepare(
    "INSERT OR IGNORE INTO messages (id, session_id, role, employee_id, content_json, meta_json, timestamp, preview_text) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  );
  ctx.transaction(() => {
    for (const message of messages) {
      insert.run(
        message.id || randomUUID(),
        sessionId,
        message.role,
        message.employeeId ?? null,
        JSON.stringify(message.content),
        message.meta ? JSON.stringify(message.meta) : null,
        message.timestamp,
        previewFromContent(message.content),
      );
    }
  });
}

/** 本地 messages 是否已经覆盖该会话的完整历史 */
export function isSessionHistoryComplete(ctx: DbContext, sessionId: string): boolean {
  const row = ctx.prepare(
    "SELECT history_complete FROM sessions WHERE id = ?",
  ).get(sessionId) as { history_complete?: number } | undefined;
  return row?.history_complete === 1;
}

/** 标记会话的本地消息已经覆盖完整历史 */
export function markSessionHistoryComplete(ctx: DbContext, sessionId: string): void {
  ctx.prepare(
    "UPDATE sessions SET history_complete = 1 WHERE id = ?",
  ).run(sessionId);
}

/**
 * 按 messages 表实际行数重算会话消息数（只统计 user / assistant，
 * system 分隔提示不计入）。消息落库后调用，避免调用方各自加减 delta 漂移。
 */
export function recountSessionMessages(ctx: DbContext, sessionId: string): void {
  const now = Date.now();
  ctx.prepare(
    `UPDATE sessions
     SET message_count = (
           SELECT COUNT(*) FROM messages
           WHERE session_id = ? AND role IN ('user', 'assistant')
         ),
         updated_at = ?
     WHERE id = ?`,
  ).run(sessionId, now, sessionId);
}

/**
 * 刷新会话索引：更新时间戳，首条消息时一并写标题。
 * 消息计数统一由 recountSessionMessages 按实际落库行数维护。
 * 对话正文不入库（由对应 Agent 的 provider 回放）。
 */
export function touchSession(ctx: DbContext,
  sessionId: string,
  opts?: { title?: string },
): void {
  const now = Date.now();
  if (opts?.title) {
    ctx.prepare(
      "UPDATE sessions SET title = ?, updated_at = ? WHERE id = ?",
    ).run(opts.title, now, sessionId);
  } else {
    ctx.prepare(
      "UPDATE sessions SET updated_at = ? WHERE id = ?",
    ).run(now, sessionId);
  }
}

/** 数据库行 → Session 对象（列表与单查共用；正文不入库，messages 留空由调用方回放填充） */
function rowToSession(row: any): Session {
  return {
    id: row.id,
    projectId: row.project_id,
    employeeId: row.employee_id ?? null,
    source: (row.source ?? "chat") as Session["source"],
    groupId: row.group_id ?? null,
    agentId: row.agent_id,
    agentSessionId: row.agent_session_id,
    permissionMode: row.permission_mode ?? null,
    model: row.model ?? null,
    effortLevel: row.effort_level ?? null,
    title: row.title,
    cwd: row.cwd,
    configDir: row.config_dir ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    messageCount: row.message_count ?? 0,
    pinnedAt: row.pinned_at ?? null,
    messages: [],
  };
}

/**
 * 获取聊天会话列表（按更新时间倒序）。
 * 工作流 / 自动化会话只服务于各自的运行详情，不应出现在会话列表里。
 */
export function listSessions(ctx: DbContext): Session[] {
  const rows = ctx
    .prepare(
      // source 列是 NOT NULL DEFAULT 'chat'，不需要 COALESCE；
      // 包一层函数会让部分索引 idx_sessions_chat_updated 失效。
      "SELECT * FROM sessions WHERE source = 'chat' ORDER BY updated_at DESC",
    )
    .all() as any[];
  return rows.map(rowToSession);
}

/**
 * 获取会话元数据。正文不入库——由 agent-service 调 provider 回放后填充 messages 字段。
 */
export function getSession(ctx: DbContext, id: string): Session | null {
  const row = ctx.prepare("SELECT * FROM sessions WHERE id = ?").get(id) as any;
  return row ? rowToSession(row) : null;
}

/** 列出某项目下所有会话 id（含工作流会话；用于删除项目时的完整清理） */
export function listSessionIdsByProject(ctx: DbContext, projectId: string): string[] {
  const rows = ctx
    .prepare("SELECT id FROM sessions WHERE project_id = ?")
    .all(projectId) as Array<{ id: string }>;
  return rows.map((r) => r.id);
}

/**
 * 删除会话索引行（messages 经外键级联删除）。
 * CLI 侧会话文件的清理由 IPC handler 调适配器 deleteSessionFile 完成。
 */
export function deleteSession(ctx: DbContext, id: string): void {
  ctx.prepare("DELETE FROM sessions WHERE id = ?").run(id);
}

/**
 * 清空会话的全部持久化消息并重置 CLI 上下文引用。
 * 下一次发送会开启全新的 CLI 会话，不再续用旧对话。
 */
export function clearSessionHistory(ctx: DbContext, sessionId: string): void {
  ctx.transaction(() => {
    ctx.prepare("DELETE FROM messages WHERE session_id = ?").run(sessionId);
    ctx
      .prepare(
        "UPDATE sessions SET agent_session_id = NULL, message_count = 0, history_complete = 0, updated_at = ? WHERE id = ?",
      )
      .run(Date.now(), sessionId);
  });
}

/** 按群 id 取群对应的共享会话（一个群只对应一条会话） */
export function getSessionByGroupId(ctx: DbContext, groupId: string): Session | null {
  const row = ctx.prepare("SELECT * FROM sessions WHERE group_id = ?").get(groupId) as any;
  return row ? rowToSession(row) : null;
}

/** 正文摘要长度上限（字符） */
const PREVIEW_MAX_CHARS = 80;

/** 从消息事件数组提取最多 80 字正文摘要；没有正文返回 null */
function previewFromContent(content: Message["content"]): string | null {
  if (!Array.isArray(content)) return null;
  const text = content
    .filter((event): event is Extract<typeof event, { type: "text" }> => event.type === "text")
    .map((event) => event.content)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  return text.length > PREVIEW_MAX_CHARS
    ? `${text.slice(0, PREVIEW_MAX_CHARS)}…`
    : text;
}

/** 旧数据（preview_text 为 NULL）回退解析 content_json */
function previewFromRow(row: {
  preview_text?: string | null;
  content_json?: string | null;
}): string | null {
  if (typeof row.preview_text === "string" && row.preview_text) {
    return row.preview_text;
  }
  if (!row.content_json) return null;
  const content = parseJsonSafe<Message["content"] | null>(row.content_json, null);
  return Array.isArray(content) ? previewFromContent(content) : null;
}

/**
 * 取会话最后一条非 system 消息的正文摘要（群列表的「最后一条消息」）。
 * 无消息时返回 null。
 */
export function getLastMessagePreview(ctx: DbContext, sessionId: string): string | null {
  const rows = ctx
    .prepare(
      `SELECT preview_text,
              CASE WHEN preview_text IS NULL THEN content_json ELSE NULL END AS content_json
       FROM messages
       WHERE session_id = ? AND role != 'system'
       ORDER BY timestamp DESC, rowid DESC LIMIT 5`,
    )
    .all(sessionId) as Array<{ preview_text: string | null; content_json: string | null }>;
  for (const row of rows) {
    const preview = previewFromRow(row);
    if (preview) return preview;
  }
  return null;
}

/**
 * 批量取多个会话的最后一条消息摘要（群列表用）。
 * 用窗口函数在每个会话内只取最近 5 条，一次查询代替逐会话查询。
 * 新消息直接读 preview_text，不再把完整 content_json 传回来解析；
 * 旧数据该列为 NULL 时才回退读取 content_json。
 */
export function getLastMessagePreviews(
  ctx: DbContext,
  sessionIds: readonly string[],
): Map<string, string | null> {
  const result = new Map<string, string | null>();
  for (const id of sessionIds) result.set(id, null);
  if (sessionIds.length === 0) return result;
  const placeholders = sessionIds.map(() => "?").join(",");
  const rows = ctx
    .prepare(
      `SELECT session_id, preview_text, content_json FROM (
         SELECT session_id, preview_text,
                CASE WHEN preview_text IS NULL THEN content_json ELSE NULL END AS content_json,
                ROW_NUMBER() OVER (
                  PARTITION BY session_id ORDER BY timestamp DESC, rowid DESC
                ) AS rn
         FROM messages
         WHERE role != 'system' AND session_id IN (${placeholders})
       ) WHERE rn <= 5
       ORDER BY session_id ASC, rn ASC`,
    )
    .all(...sessionIds) as Array<{
    session_id: string;
    preview_text: string | null;
    content_json: string | null;
  }>;
  for (const row of rows) {
    if (result.get(row.session_id)) continue;
    const preview = previewFromRow(row);
    if (preview) result.set(row.session_id, preview);
  }
  return result;
}

/** 批量取所有群对应的会话（group_id → Session） */
export function listGroupSessions(ctx: DbContext): Map<string, Session> {
  const rows = ctx
    .prepare(
      "SELECT * FROM sessions WHERE group_id IS NOT NULL ORDER BY updated_at DESC",
    )
    .all() as any[];
  const result = new Map<string, Session>();
  for (const row of rows) {
    const session = rowToSession(row);
    // 同一群理论只有一条会话；若存在历史重复，取最近更新的一条
    if (session.groupId && !result.has(session.groupId)) {
      result.set(session.groupId, session);
    }
  }
  return result;
}

