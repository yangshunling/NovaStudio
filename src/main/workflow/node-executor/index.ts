/**
 * 单节点执行 —— 执行尝试链路、轮次、重试结果与人工审核交互
 *
 * 从 runner 中拆出，只负责「一个节点怎么跑完」：
 * - executeNode：节点级状态机（attempt / 重试 / 跳过 / 取消）
 * - createAttemptChain / runRound / runChain：一次执行尝试内的会话复用与多轮修正
 * - reviewNodeOutput：执行后的人工审核等待与决定落库
 * - failedAttempt：失败结果文件与统一结果结构
 *
 * 不直接持有运行注册表、锁或审批门：这些由 runner 通过 NodeExecutorDeps 注入，
 * 避免 runner / node-executor 之间形成循环依赖。
 */

export {
  effectiveMaxRetries,
  effectiveMaxRevisions,
  nodeRunOf,
} from "./attempt-helpers";
export { executeNode } from "./execute-node";
export type { ActiveRun, NodeExecutorDeps } from "./types";
