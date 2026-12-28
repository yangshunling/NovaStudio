/**
 * 推理档位（Claude Code 的 effort）：Agent 配置页与聊天工具栏共用的一份定义。
 *
 * value 使用 Claude Code 的 settings.json / `--effort` 命名：
 * low / medium / high / xhigh / max。空字符串表示未设置，
 * 由 CLI 按所选模型的推荐档位决定。
 */

import {
  translate,
  type Locale,
  type TranslationKey,
} from "./i18n/index.ts";

export const EFFORT_LEVELS = [
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
] as const;

export type EffortLevel = (typeof EFFORT_LEVELS)[number];

/** 是否是 CLI 能识别的档位值 */
export function isEffortLevel(value: string): value is EffortLevel {
  return (EFFORT_LEVELS as readonly string[]).includes(value);
}

export interface EffortOption {
  /** 空字符串表示跟随默认（不设置 effortLevel / 不传 --effort） */
  value: string;
  label: string;
  description: string;
}

const EFFORT_KEYS: Record<string, { label: TranslationKey; description: TranslationKey }> = {
  "": {
    label: "chat.effort.default.label",
    description: "chat.effort.default.description",
  },
  low: {
    label: "chat.effort.low.label",
    description: "chat.effort.low.description",
  },
  medium: {
    label: "chat.effort.medium.label",
    description: "chat.effort.medium.description",
  },
  high: {
    label: "chat.effort.high.label",
    description: "chat.effort.high.description",
  },
  xhigh: {
    label: "chat.effort.xhigh.label",
    description: "chat.effort.xhigh.description",
  },
  max: {
    label: "chat.effort.max.label",
    description: "chat.effort.max.description",
  },
};

/** 按指定语言生成推理档位候选列表（第一项为默认 / 跟随模型） */
export function getEffortOptions(
  locale: Locale = "zh-CN",
): readonly EffortOption[] {
  return ["", ...EFFORT_LEVELS].map((value) => {
    const keys = EFFORT_KEYS[value];
    return {
      value,
      label: translate(locale, keys.label),
      description: translate(locale, keys.description),
    };
  });
}
