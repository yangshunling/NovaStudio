/**
 * 资产页共用小件
 *
 * Skill / MCP 两个资产页的标签、元信息与时间格式都收敛在这里，
 * 避免配色和字号在页面之间漂移。其他业务页卡片的统一表面也从这里取，
全站只有一套静态卡片外观。
 */

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Pill } from "../ui/Pill";
import { Tooltip } from "../ui/Tooltip";

/** 静态卡片外壳：与 usage / settings / todos 共用同一套表面与内边距 */
export const CARD_BASE =
  "min-w-0 rounded-xl border border-border bg-surface-2 p-card shadow-[var(--c-raised-shadow,var(--c-shadow-sm))]";

const TAG_TONE_CLASS = {
  neutral: "text-text-muted",
  error: "text-error",
  warning: "text-warning",
  success: "text-success",
} as const;

const TAG_VARIANT = {
  neutral: "neutral",
  error: "error",
  warning: "warning",
  success: "success",
} as const;

export function Tag({
  icon: Icon,
  children,
  tone = "neutral",
  title,
}: {
  icon?: LucideIcon;
  children: ReactNode;
  tone?: keyof typeof TAG_TONE_CLASS;
  title?: string;
}) {
  const pill = (
    <Pill
      variant={TAG_VARIANT[tone]}
      icon={Icon ? <Icon className="h-3 w-3" /> : undefined}
    >
      {children}
    </Pill>
  );
  if (!title) return pill;
  return (
    <Tooltip content={title}>
      <span tabIndex={0} aria-label={title} className="inline-flex">
        {pill}
      </span>
    </Tooltip>
  );
}

export function Meta({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0">
      <div className="ui-type-note text-text-muted">{label}</div>
      <div
        className={`mt-0.5 ui-type-body text-text-secondary ${
          mono ? "truncate ui-type-code" : "break-words"
        }`}
 aria-label={value}
      >
        {value}
      </div>
    </div>
  );
}

/** 资产页统一的时间格式：月-日 时:分（按当前界面语言） */
export function formatAssetTime(
  timestamp: number,
  locale: string = "zh-CN",
): string {
  return new Date(timestamp).toLocaleString(locale, {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}
