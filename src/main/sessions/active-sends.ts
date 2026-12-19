/**
 * 聊天发送占位登记（跨模块共享）。
 *
 * chat:send 在真正进入 AgentService.run 之前还有运行时准备；这段窗口
 * AgentService.isRunning 看不到，切工作区 / 清理必须通过这里一起判断，
 * 避免准备期间被改写 cwd 或重置会话引用。
 */

const preparingSessions = new Set<string>();

export function markSessionPreparing(sessionId: string): void {
  preparingSessions.add(sessionId);
}

export function clearSessionPreparing(sessionId: string): void {
  preparingSessions.delete(sessionId);
}

export function isSessionPreparing(sessionId: string): boolean {
  return preparingSessions.has(sessionId);
}
