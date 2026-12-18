import type { Emit } from "../../../shared/contracts/ipc";
import type { Message } from "../../../shared/types";
import type { RunSession } from "../types";
import type { AgentServiceOptions, PendingPermission } from "./types";

/**
 * 服务内部共享上下文：一次 createAgentService 调用对应的全部可变状态。
 */
export interface AgentServiceContext {
  emit: Emit;
  options: AgentServiceOptions;
  ctx: AgentServiceOptions["ctx"];
  /** 并发运行表：sessionId → 运行句柄。仅在 run() 的 finally 中移除 */
  running: Map<string, RunSession>;
  /**
   * 准备阶段占位：sessionId → 取消标记。
   *
   * run() 在检查并发与登记 running 之间还有多处 await（历史导入、
   * 图片落盘）。若这段窗口不算「会话忙」，并发调用会双双通过检查，
   * abort() / shutdown() / waitForIdle() 也找不到可中断的对象。
   * 进入 run() 时同步占位，交给 running 之前再移除。
   */
  preparing: Map<string, { canceled: boolean }>;
  /**
   * 待回答的工具授权询问。
   *
   * 键用 `sessionId + requestId` 复合，避免不同会话的 uuid 碰撞；
   * 请求不落库，进程退出 / 会话删除后即失效。
   */
  pendingPermissions: Map<string, PendingPermission>;
  /**
   * 运行快照：sessionId → 本轮实际使用的员工 id（null 表示通用助手）。
   *
   * 会话绑定可能在运行中被改成「下一轮回答者」，这里单独记录本轮的真实归属，
   * 删除员工 / 诊断时才有可靠依据。与 running 同生共死。
   */
  runningEmployees: Map<string, string | null>;
  /** 历史缓存：provider + 配置目录 + 会话引用 → { 版本, 消息 } */
  historyCache: Map<string, { version: string; messages: Message[] }>;
}

export function createAgentServiceContext(
  emit: Emit,
  options: AgentServiceOptions,
): AgentServiceContext {
  return {
    emit,
    options,
    ctx: options.ctx,
    running: new Map(),
    preparing: new Map(),
    pendingPermissions: new Map(),
    runningEmployees: new Map(),
    historyCache: new Map(),
  };
}
