/**
 * 领域模型层 — 主进程与渲染进程共用的数据模型
 *
 * 分层约定：
 * - 本文件：领域模型的统一 re-export 门面，具体定义按领域拆到 ./types/ 下
 *   （agent-events / session / workspace / automation / employee / assets /
 *    workflow / triggers / workflow-run / settings / todos / prompts / misc）
 * - contracts/agent.ts：Agent 元数据契约（manifest / capabilities / status）
 * - contracts/skin.ts：皮肤契约
 * - contracts/ipc.ts：IPC 通道契约（通道名 + 参数 + 返回值）
 *
 * 具体 Agent 的实现协议（provider / run session / 历史读取）不在 shared 层，
 * 见 src/main/agents/types.ts。
 */

export * from "./types/agent-events";
export * from "./types/session";
export * from "./types/group";
export * from "./types/org";
export * from "./types/workspace";
export * from "./types/automation";
export * from "./types/assets";
export * from "./types/employee";
export * from "./types/workflow";
export * from "./types/triggers";
export * from "./types/workflow-run";
export * from "./types/settings";
export * from "./types/todos";
export * from "./types/prompts";
export * from "./types/memory";
export * from "./types/misc";
