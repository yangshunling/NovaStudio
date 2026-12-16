/**
 * 模型 ID 与上下文后缀
 *
 * Claude 的模型配置允许在模型 ID 后附加上下文窗口后缀，例如
 * `deepseek-flash[1M]`。`/v1/models` 返回的模型列表只有基础模型名，
 * 而 Agent 配置页里可以给同一个模型配上下文后缀，因此两边需要
 * 一套共享的拆解 / 匹配规则，避免「跟随默认是 1M、选具体模型变 200K」。
 */

import type { AgentModelEntry } from "./contracts/agent.ts";

/** 模型 ID → { 基础模型名, 上下文后缀 }；没有后缀时 context 为空串 */
export function splitModelContext(model: string): {
  name: string;
  context: string;
} {
  const trimmed = model.trim();
  const match = /^(.*)\[([^[\]]+)\]\s*$/.exec(trimmed);
  if (!match) return { name: trimmed, context: "" };
  return { name: match[1].trim(), context: match[2].trim() };
}

/** 模型配置里的上下文后缀：1M / 200K / 1m → 具体 token 数；无法识别返回 null */
export function parseContextWindow(context: string): number | null {
  const match = context.trim().match(/^(\d+(?:\.\d+)?)\s*([km])$/i);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * (match[2].toUpperCase() === "M" ? 1_000_000 : 1_000));
}

/**
 * 解析某个模型 ID 生效的上下文后缀。
 *
 * - ID 自带 `[1M]` 之类的后缀时直接使用；
 * - 否则按基础模型名在 Agent 配置的模型条目（默认模型 / 别名）里查找，
 *   例如模型列表返回 `deepseek-flash`，而默认模型配置的是
 *   `deepseek-flash[1M]`，选中列表项时沿用配置里的 `1M`。
 */
export function resolveModelContext(
  model: string,
  entries: readonly AgentModelEntry[],
): string {
  const { name, context } = splitModelContext(model);
  if (context) return context;
  const match = entries.find(
    (entry) => entry.name.trim() === name && entry.context.trim(),
  );
  return match?.context.trim() ?? "";
}

/**
 * 模型 ID 补齐配置里的 1M 上下文后缀，得到与 Agent 默认一致的完整 ID。
 *
 * CLI 只识别 `[1m]` 后缀（用于启用 1M 上下文）；把 200K 之类的后缀拼进
 * `--model` 会原样发给网关，导致模型名不认识。因此只在配置为 1M 时补齐。
 */
export function modelWithConfiguredContext(
  model: string,
  entries: readonly AgentModelEntry[],
): string {
  const { name, context } = splitModelContext(model);
  if (!name || context) return model;
  const resolved = resolveModelContext(model, entries);
  if (!resolved || parseContextWindow(resolved) !== 1_000_000) return model;
  return `${name}[1m]`;
}
