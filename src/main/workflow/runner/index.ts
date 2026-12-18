/**
 * 工作流运行引擎（P0）
 *
 * 模型：工作流是编排器，每个节点是一次独立的数字员工执行。
 * - DAG 调度：节点在前置节点全部进入终态后启动，独立分支并行执行
 *   （并发上限 MAX_PARALLEL_NODES，汇合语义为 AND）
 * - 每节点独立会话；上下文只通过上游节点的输出摘要传递
 * - Claude 节点共用员工的常驻 CLAUDE_CONFIG_DIR（与聊天同一套环境），
 *   MCP 走该员工目录下的 mcp.json
 * - 会话 JSONL 只在同一 attempt 的多轮修正期间需要；attempt 结束后删除，
 *   运行详情统一从 messages 表回放
 *
 * 运行状态全部落库，事件同时推送渲染层；渲染层断线后可重新拉取回放。
 *
 * 本文件保留运行入口与公共 API（start / resume / cancel / approve / shutdown）；
 * 互斥与容量控制见 ./locker.ts，单节点执行链路见 ./node-executor.ts。
 */

export type { WorkflowRunner, WorkflowRunnerDeps } from "./types";
export { createWorkflowRunner } from "./create-runner";
export { RunCapacityError, WorkflowBusyError } from "../locker";
