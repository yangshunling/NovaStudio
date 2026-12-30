/**
 * 会话发送占用登记（跨模块共享的唯一状态源）
 *
 * 一次 chat:send 从准备阶段到运行结束期间，都在这里登记：
 * - 占用：同一会话不能并发发送（准备阶段 service.run 的运行锁尚未生效）；
 * - 准备中涉及的员工：准备期间防止员工被删除；
 * - 取消请求：准备阶段用户点停止（尚无 RunSession 句柄可 abort）时记下，
 *   准备完成后据此刹车、运行中据此响应 shouldCancel。
 *
 * 切工作区 / 清理通过 isSessionPreparing / isEmployeePreparing 一起判断，
 * 避免准备期间被改写 cwd 或重置会话引用。
 */

interface ActiveSendEntry {
  /** 本轮可能用到的员工 id（含群聊待安排的成员） */
  employees: Set<string>;
  /** 用户已请求停止本轮（准备阶段登记，进入运行后作为 shouldCancel） */
  cancelRequested: boolean;
}

const activeSends = new Map<string, ActiveSendEntry>();

function ensureEntry(sessionId: string): ActiveSendEntry {
  let entry = activeSends.get(sessionId);
  if (!entry) {
    entry = { employees: new Set(), cancelRequested: false };
    activeSends.set(sessionId, entry);
  }
  return entry;
}

/** 尝试占用会话发送位；已被占用返回 false */
export function beginSessionSend(sessionId: string): boolean {
  if (activeSends.has(sessionId)) return false;
  activeSends.set(sessionId, { employees: new Set(), cancelRequested: false });
  return true;
}

/** 登记本轮准备阶段涉及的员工（可在同一发送内多次调用） */
export function markSessionPreparing(
  sessionId: string,
  employeeIds?: Iterable<string | null | undefined>,
): void {
  const entry = ensureEntry(sessionId);
  if (!employeeIds) return;
  for (const id of employeeIds) {
    if (id) entry.employees.add(id);
  }
}

/** 当前发送是否已被请求取消 */
export function isSessionCancelRequested(sessionId: string): boolean {
  return activeSends.get(sessionId)?.cancelRequested === true;
}

/** 登记取消请求；会话没有进行中的发送返回 false */
export function requestSessionCancel(sessionId: string): boolean {
  const entry = activeSends.get(sessionId);
  if (!entry) return false;
  entry.cancelRequested = true;
  return true;
}

/** 发送结束 / 失败：清除占用、准备员工与取消标记 */
export function clearSessionPreparing(sessionId: string): void {
  activeSends.delete(sessionId);
}

export function isSessionPreparing(sessionId: string): boolean {
  return activeSends.has(sessionId);
}

/** 某员工是否正被准备中的聊天轮次使用，防止准备阶段被删除 */
export function isEmployeePreparing(employeeId: string): boolean {
  for (const entry of activeSends.values()) {
    if (entry.employees.has(employeeId)) return true;
  }
  return false;
}
