/**
 * 会话用量汇总
 *
 * 与聊天 store 分离，供事件批处理、历史回放与界面仪表共用。
 */

import type { AgentEvent, Message } from "@shared/types";

/** 一次 usage 事件（整轮汇总或单次调用的上下文快照） */
export type UsageEvent = Extract<AgentEvent, { type: "usage" }>;

/**
 * 单个会话的用量汇总。
 *
 * 两个口径分开记：
 * - contextUsed / contextMax：最近一次 API 调用的上下文占用，用于仪表；
 * - input/output/cache/cost：整轮 result 的累加，用于「会话累计」。
 * 不能把整轮汇总当上下文占用：一轮里可能发生多次工具循环。
 */
export interface SessionUsage {
  /** 最近一次 API 调用的上下文占用（输入 + 缓存创建 + 缓存读取） */
  contextUsed: number;
  /** 上下文窗口上限；CLI 未报告时使用默认值 */
  contextMax: number;
  /** contextMax 是否来自 CLI 的明确报告（否则为默认值，应由模型配置覆盖） */
  contextMaxReported: boolean;
  /** 最近一次 API 调用的输入侧明细，用于 hover 面板 */
  contextInputTokens: number;
  contextCacheCreationInputTokens: number;
  contextCacheReadInputTokens: number;
  contextOutputTokens: number;
  inputTokens: number;
  outputTokens: number;
  cacheCreationInputTokens: number;
  cacheReadInputTokens: number;
  costUsd: number;
  /** 已完成的问答轮数（按整轮 usage 计） */
  turns: number;
}

/** Claude Code 未报告 contextWindow 时的保守上限 */
const DEFAULT_CONTEXT_WINDOW = 200_000;

function emptyUsage(): SessionUsage {
  return {
    contextUsed: 0,
    contextMax: DEFAULT_CONTEXT_WINDOW,
    contextMaxReported: false,
    contextInputTokens: 0,
    contextCacheCreationInputTokens: 0,
    contextCacheReadInputTokens: 0,
    contextOutputTokens: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheCreationInputTokens: 0,
    cacheReadInputTokens: 0,
    costUsd: 0,
    turns: 0,
  };
}

export function applyUsage(
  previous: SessionUsage | undefined,
  event: UsageEvent,
): SessionUsage {
  const base = previous ?? emptyUsage();
  const context = event.inputTokens + event.cacheCreationInputTokens + event.cacheReadInputTokens;

  if (event.scope === "context") {
    return {
      ...base,
      contextUsed: context,
      contextInputTokens: event.inputTokens,
      contextCacheCreationInputTokens: event.cacheCreationInputTokens,
      contextCacheReadInputTokens: event.cacheReadInputTokens,
      contextOutputTokens: event.outputTokens,
    };
  }

  return {
    ...base,
    /*
     * 整轮汇总绝不能当上下文占用：一轮里可能发生多次工具循环，
     * result.usage 是这些调用的累加，会轻松超过窗口上限（表现为 122%）。
     * 上下文只由 scope: "context" 的快照更新；没有快照时保持 0，
     * 仪表隐藏，而不是显示一个错误数字。
     */
    contextMax: event.contextWindow && event.contextWindow > 0
      ? event.contextWindow
      : base.contextMax,
    contextMaxReported: event.contextWindow
      ? true
      : base.contextMaxReported,
    inputTokens: base.inputTokens + event.inputTokens,
    outputTokens: base.outputTokens + event.outputTokens,
    cacheCreationInputTokens:
      base.cacheCreationInputTokens + event.cacheCreationInputTokens,
    cacheReadInputTokens: base.cacheReadInputTokens + event.cacheReadInputTokens,
    costUsd: base.costUsd + (event.costUsd ?? 0),
    turns: base.turns + 1,
  };
}

/** 从历史消息里重建用量（冷启动 / 首次打开旧会话时） */
export function summarizeUsage(messages: Message[]): SessionUsage | undefined {
  let usage: SessionUsage | undefined;
  for (const message of messages) {
    for (const event of message.content) {
      if (event.type === "usage") usage = applyUsage(usage, event);
    }
  }
  return usage;
}
