/**
 * 宿主 → CLI 的控制请求编码（stream-json stdin）
 *
 * 与 permission.ts 的 control_response 方向相反：
 * 这里写的是宿主主动发给 CLI 的 control_request。
 * - stop_task：结束指定后台子代理任务（task_id 即 agentId）
 * - interrupt：中断当前回合；CLI 会顺带停止仍在运行的后台子代理
 *
 * 用户点「停止」时不能只杀主进程：后台子代理可能作为独立任务存活，
 * 必须先经控制通道让 CLI 自己停掉它们，超时后才强杀进程树。
 */

import { randomUUID } from "crypto";

/** 生成一条 control_request 行（单行 NDJSON，含结尾换行） */
function controlRequest(
  requestId: string,
  request: Record<string, unknown>,
): string {
  return `${JSON.stringify({
    type: "control_request",
    request_id: requestId,
    request,
  })}\n`;
}

/** stop_task：结束一个后台子代理任务 */
export function encodeStopTaskRequest(
  taskId: string,
  requestId: string = randomUUID(),
): string {
  return controlRequest(requestId, { subtype: "stop_task", task_id: taskId });
}

/** interrupt：中断当前回合（含其子代理） */
export function encodeInterruptRequest(
  requestId: string = randomUUID(),
): string {
  return controlRequest(requestId, { subtype: "interrupt" });
}

/**
 * 中断一次运行前要写入 stdin 的控制行：
 * 先逐个停止已知的后台子代理任务，再发 interrupt 结束当前回合。
 */
export function buildAbortControlLines(taskIds: readonly string[]): string[] {
  const lines: string[] = [];
  for (const taskId of taskIds) {
    if (taskId) lines.push(encodeStopTaskRequest(taskId));
  }
  lines.push(encodeInterruptRequest());
  return lines;
}
