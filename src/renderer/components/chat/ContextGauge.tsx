/**
 * 上下文占用仪表
 *
 * 输入区底部工具条里的横向小标尺：
 *
 *   上下文 ▓▓▓▓░░░░░░ 42%
 *
 * 比圆环更易读，也不和发送按钮抢视觉。读数口径：
 * - 标尺 = 最近一次 API 调用的上下文占用 / 模型窗口上限；
 * - 70% 起转琥珀、90% 起转错误色，标尺与数字同步；
 * - hover 展开本轮输入 / 缓存 / 输出、会话累计与费用。
 *
 * 颜色全部取自现有 accent / agent-amber / error，换肤自动跟随。
 */

import { useMemo, useState } from "react";
import { useAgentSettings } from "../../stores/agentSettings";
import { clamp } from "@shared/math";
import { parseContextWindow, resolveModelContext } from "@shared/model-context";
import { modelCatalogKey, useModelCatalogStore } from "../../stores/modelCatalog";
import type { SessionUsage } from "../../stores/chat";
import { useT } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";

/** 紧凑计数：12400 → 12.4k，1500000 → 1.5m */
function compact(value: number): string {
  const format = (scaled: number, unit: string): string =>
    `${scaled.toFixed(scaled >= 100 ? 0 : 1).replace(/\.0$/, "")}${unit}`;
  if (value >= 1_000_000) return format(value / 1_000_000, "m");
  if (value >= 1_000) return format(value / 1_000, "k");
  return String(value);
}

/** 完整计数：用于「已用 / 上限」这种需要精确值的读数 */
function full(value: number, locale: string): string {
  return value.toLocaleString(locale);
}

/** 尚未收到任何回复时的空用量：仪表仍显示 0%，而不是整块消失 */
const EMPTY_USAGE: SessionUsage = {
  contextUsed: 0,
  contextMax: 200_000,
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

export function ContextGauge({
  usage,
  agentId,
  model,
}: {
  usage: SessionUsage | null;
  agentId: string;
  /** 会话级模型覆盖；有值时按它解析上下文窗口，而不是 Agent 默认模型 */
  model?: string | null;
}) {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const data = usage ?? EMPTY_USAGE;
  /*
   * CLI 的 modelUsage.contextWindow 不是每个版本 / 网关都有。
   * 没有时从本机模型配置的上下文后缀（如 1M）补齐，
   * 否则 1M 模型会被按默认 200k 计算，直接算出 122%。
   */
  const settings = useAgentSettings(agentId);
  /** 点击 / 键盘展开的明细（hover 也能看；键盘用户不依赖 hover） */
  const [open, setOpen] = useState(false);
  /**
   * 模型列表（/v1/models）里带的 context_window（例如 MiniMax 196000）。
   * ModelSelector 打开列表时写入；选中具体模型后用它补全上限。
   */
  const catalogMax = useModelCatalogStore((s) => {
    const target = model ?? settings?.defaultModel.name ?? "";
    if (!target) return null;
    return s.contextByModel[modelCatalogKey(agentId, target)] ?? null;
  });
  const configuredMax = useMemo(() => {
    /*
     * 会话指定了模型时，窗口上限跟着会话走：
     * 同一 Agent 下 1M 模型和 200K 模型不能共用一份缓存。
     *
     * `/v1/models` 返回的模型 ID 不带 `[1M]` 后缀，而 Agent 配置里
     * 同一个模型可能配了上下文后缀（如 `deepseek-flash[1M]`）。
     * 先看 ID 自带后缀 / 配置同名条目，再退回模型列表报告的 context_window，
     * 否则「跟随默认」与「选中具体模型」会算出 1M / 200K 两个上限。
     */
    if (model) {
      const entries = settings
        ? [settings.defaultModel, ...Object.values(settings.modelAliases)]
        : [];
      const context = resolveModelContext(model, entries);
      return (context ? parseContextWindow(context) : null) ?? catalogMax;
    }
    if (!settings) return catalogMax;
    return parseContextWindow(settings.defaultModel.context) ?? catalogMax;
  }, [model, settings, catalogMax]);

  // CLI 明确报告过窗口大小就以它为准；否则用模型配置覆盖默认值
  const contextMax = data.contextMaxReported
    ? data.contextMax
    : (configuredMax ?? data.contextMax);
  const ratio = contextMax > 0 ? data.contextUsed / contextMax : 0;
  const clamped = clamp(ratio, 0, 1);
  // 已用但不足 1% 时显示 1%，避免「有占用却写 0%」的观感；尚未用则如实显示 0%
  const percent =
    data.contextUsed > 0 ? Math.max(1, Math.round(ratio * 100)) : 0;
  const tone =
    ratio >= 0.9
      ? "text-error"
      : ratio >= 0.7
        ? "text-agent-amber"
        : "text-accent";
  const fill =
    ratio >= 0.9
      ? "bg-error"
      : ratio >= 0.7
        ? "bg-agent-amber"
        : "bg-accent";

  /*
   * 圆环进度：体积小但比横条更醒目，作为工具栏里的常驻状态读数。
   * 半径留出线宽，避免描边被 viewBox 裁掉。
   */
  const ringSize = 18;
  const ringStroke = 2.8;
  const ringRadius = (ringSize - ringStroke) / 2;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - clamped);
  const strokeTone =
    ratio >= 0.9
      ? "stroke-error"
      : ratio >= 0.7
        ? "stroke-agent-amber"
        : "stroke-accent";

  const latestCache =
    data.contextCacheCreationInputTokens + data.contextCacheReadInputTokens;
  const hasSnapshot = data.contextInputTokens + latestCache > 0;
  const cumulative =
    data.inputTokens +
    data.outputTokens +
    data.cacheCreationInputTokens +
    data.cacheReadInputTokens;

  return (
    <div
      className="group relative flex h-8 shrink-0 cursor-default items-center gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      role="meter"
      tabIndex={0}
      aria-valuemin={0}
      aria-valuemax={contextMax}
      aria-valuenow={data.contextUsed}
      aria-valuetext={t("chat.context.ariaValue", {
        percent,
        used: full(data.contextUsed, locale),
        max: full(contextMax, locale),
      })}
      aria-expanded={open}
      aria-label={t("chat.context.ariaLabel")}
      title={t("chat.context.title", {
        used: full(data.contextUsed, locale),
        max: full(contextMax, locale),
        percent,
      })}
      onClick={() => setOpen((value) => !value)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          setOpen((value) => !value);
        } else if (event.key === "Escape") {
          setOpen(false);
        }
      }}
    >
      <svg
        width={ringSize}
        height={ringSize}
        viewBox={`0 0 ${ringSize} ${ringSize}`}
        className="-rotate-90 shrink-0"
        aria-hidden="true"
      >
        <circle
          cx={ringSize / 2}
          cy={ringSize / 2}
          r={ringRadius}
          fill="none"
          strokeWidth={ringStroke}
          className="stroke-border"
        />
        <circle
          cx={ringSize / 2}
          cy={ringSize / 2}
          r={ringRadius}
          fill="none"
          strokeWidth={ringStroke}
          strokeLinecap="round"
          strokeDasharray={`${ringCircumference} ${ringCircumference}`}
          strokeDashoffset={ringOffset}
          className={`${strokeTone} transition-[stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none`}
        />
      </svg>

      <span className={`ui-type-code-sm tabular-nums ${tone}`}>
        {percent}%
      </span>
      {ratio >= 0.9 && (
        <span className="hidden ui-type-sub text-error sm:inline">
          {t("chat.context.startNewSession")}
        </span>
      )}

      {/* 明细：不占布局，向上展开；hover / 聚焦 / 点击均可查看 */}
      <div
        className={`pointer-events-none absolute bottom-full right-0 z-50 mb-2 w-72 rounded-lg border border-border/70 bg-surface p-3 shadow-[var(--c-shadow)] transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 ${
          open ? "opacity-100" : "opacity-0"
        }`}
      >
        <div className="flex items-baseline justify-between gap-2">
          <span className="ui-type-sub text-text-muted">
            {t("chat.context.window")}
          </span>
          <span className={`ui-type-code-sm tabular-nums ${tone}`}>
            {percent}%
          </span>
        </div>

        <div className="mt-1 ui-type-code tabular-nums text-text">
          {full(data.contextUsed, locale)}
          <span className="text-text-muted">
            {" / "}
            {full(contextMax, locale)}
          </span>
        </div>

        <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-hover">
          <div
            className={`h-full rounded-full ${fill}`}
            style={{ width: `${clamped * 100}%` }}
          />
        </div>

        <div className="mt-3 space-y-1 ui-type-sub text-text-muted">
          {hasSnapshot && (
            <div className="flex items-baseline justify-between gap-2">
              <span className="shrink-0">{t("chat.context.turn")}</span>
              <span className="whitespace-nowrap font-mono tabular-nums text-text-secondary">
                {t("chat.context.inputValue", {
                  tokens: compact(data.contextInputTokens),
                })}
                {latestCache > 0 && (
                  <>
                    {" · "}
                    {t("chat.context.cacheValue", {
                      tokens: compact(latestCache),
                    })}
                  </>
                )}
              </span>
            </div>
          )}
          <div className="flex items-baseline justify-between gap-2">
            <span className="shrink-0">{t("chat.context.sessionTotal")}</span>
            <span className="whitespace-nowrap font-mono tabular-nums text-text-secondary">
              {t("chat.context.sessionTotalValue", {
                tokens: compact(cumulative),
                turns: data.turns,
              })}
            </span>
          </div>
          {data.costUsd > 0 && (
            <div className="flex items-baseline justify-between gap-2">
              <span className="shrink-0">{t("chat.context.cost")}</span>
              <span className="whitespace-nowrap font-mono tabular-nums text-text-secondary">
                ${data.costUsd.toFixed(4)}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
