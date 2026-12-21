/** 聊天发送占位登记（跨模块共享）。
 *
 * chat:send 在真正进入 AgentService.run 之前还有运行时准备；这段窗口
 * AgentService.isRunning 看不到，切工作区 / 清理必须通过这里一起判断，
 * 避免准备期间被改写 cwd 或重置会话引用。
 */

const preparingSessions = new Set<string>();
/** 准备中的会话 → 本轮可能用到的员工 id（含群聊待安排的成员） */
const preparingEmployeesBySession = new Map<string, Set<string>>();

export function markSessionPreparing(
  sessionId: string,
  employeeIds?: Iterable<string | null | undefined>,
): void {
  preparingSessions.add(sessionId);
  let employees = preparingEmployeesBySession.get(sessionId);
  if (!employees) {
    employees = new Set<string>();
    preparingEmployeesBySession.set(sessionId, employees);
  }
  if (employeeIds) {
    for (const id of employeeIds) {
      if (id) employees.add(id);
    }
  }
}

export function clearSessionPreparing(sessionId: string): void {
  preparingSessions.delete(sessionId);
  preparingEmployeesBySession.delete(sessionId);
}

export function isSessionPreparing(sessionId: string): boolean {
  return preparingSessions.has(sessionId);
}

/** 某员工是否正被准备中的聊天轮次使用，防止准备阶段被删除 */
export function isEmployeePreparing(employeeId: string): boolean {
  for (const employees of preparingEmployeesBySession.values()) {
    if (employees.has(employeeId)) return true;
  }
  return false;
}
