/**
 * 装饰性彩色卡片表面
 *
 * 渐变底 + 顶部彩色高光线 + 右上角柔和光晕 + 右下角水印图标。
 *
 * 使用约束：
 * - ACCENT_TONES 只提供「装饰性」色系，不承载业务语义务；
 * - 业务作用域语义色（如记忆的全局蓝 / 项目青绿 / 员工琥珀）由各功能模块
 *   自行维护，不要通过改这里的 tone 来表达业务含义；
 * - 装饰只用于可点击的入口卡或页面的唯一主指标卡；静态数据卡使用
 *   中性表面（CARD_BASE），避免每张卡都抢占注意力、也避免误导可点击。
 */

import type { LucideIcon } from "lucide-react";

export type AccentToneKey = "accent" | "teal" | "amber" | "rose" | "moss" | "sky";

export interface AccentTone {
  icon: string;
  tile: string;
  text: string;
  ring: string;
  border: string;
  hoverBorder: string;
  glow: string;
  soft: string;
  topLine: string;
  badge: string;
}

/** 每个色系的一组静态 class（仅装饰用；Tailwind 需要字面量才能生成工具类） */
export const ACCENT_TONES: Record<AccentToneKey, AccentTone> = {
  accent: {
    icon: "bg-accent/15 text-accent",
    tile: "from-accent/30 to-accent/5 text-accent",
    text: "text-accent",
    ring: "ring-accent/30",
    border: "border-accent/25",
    hoverBorder: "hover:border-accent/50",
    glow: "bg-accent",
    soft: "bg-accent/10",
    topLine: "via-accent/60",
    badge: "border-accent/30 bg-accent/10 text-accent",
  },
  teal: {
    icon: "bg-hue-teal/10 text-hue-teal",
    tile: "from-hue-teal/30 to-hue-teal/5 text-hue-teal",
    text: "text-hue-teal",
    ring: "ring-hue-teal/30",
    border: "border-hue-teal/25",
    hoverBorder: "hover:border-hue-teal/50",
    glow: "bg-hue-teal",
    soft: "bg-hue-teal/10",
    topLine: "via-hue-teal/60",
    badge: "border-hue-teal/30 bg-hue-teal/10 text-hue-teal",
  },
  amber: {
    icon: "bg-hue-amber/10 text-hue-amber",
    tile: "from-hue-amber/30 to-hue-amber/5 text-hue-amber",
    text: "text-hue-amber",
    ring: "ring-hue-amber/30",
    border: "border-hue-amber/25",
    hoverBorder: "hover:border-hue-amber/50",
    glow: "bg-hue-amber",
    soft: "bg-hue-amber/10",
    topLine: "via-hue-amber/60",
    badge: "border-hue-amber/30 bg-hue-amber/10 text-hue-amber",
  },
  rose: {
    icon: "bg-hue-rose/10 text-hue-rose",
    tile: "from-hue-rose/30 to-hue-rose/5 text-hue-rose",
    text: "text-hue-rose",
    ring: "ring-hue-rose/30",
    border: "border-hue-rose/25",
    hoverBorder: "hover:border-hue-rose/50",
    glow: "bg-hue-rose",
    soft: "bg-hue-rose/10",
    topLine: "via-hue-rose/60",
    badge: "border-hue-rose/30 bg-hue-rose/10 text-hue-rose",
  },
  moss: {
    icon: "bg-hue-moss/10 text-hue-moss",
    tile: "from-hue-moss/30 to-hue-moss/5 text-hue-moss",
    text: "text-hue-moss",
    ring: "ring-hue-moss/30",
    border: "border-hue-moss/25",
    hoverBorder: "hover:border-hue-moss/50",
    glow: "bg-hue-moss",
    soft: "bg-hue-moss/10",
    topLine: "via-hue-moss/60",
    badge: "border-hue-moss/30 bg-hue-moss/10 text-hue-moss",
  },
  sky: {
    icon: "bg-hue-sky/10 text-hue-sky",
    tile: "from-hue-sky/30 to-hue-sky/5 text-hue-sky",
    text: "text-hue-sky",
    ring: "ring-hue-sky/30",
    border: "border-hue-sky/25",
    hoverBorder: "hover:border-hue-sky/50",
    glow: "bg-hue-sky",
    soft: "bg-hue-sky/10",
    topLine: "via-hue-sky/60",
    badge: "border-hue-sky/30 bg-hue-sky/10 text-hue-sky",
  },
};

/** 渐变卡片外壳：调用方自行追加 p-* / flex 等布局类 */
export const ACCENT_CARD_BASE =
  "group relative overflow-hidden rounded-xl border border-border bg-gradient-to-b from-surface-2 to-surface/80 shadow-sm";

/**
 * 卡片装饰层：顶部高光线、右上角光晕、右下角水印。
 *
 * 渲染在内容之前；内容需自行加 `relative` 才不会被装饰层盖住。
 * 父级带 `group` 时 hover 会轻微提亮光晕与水印。
 */
export function AccentCardDecor({
  tone,
  icon: Icon,
}: {
  tone: AccentTone;
  icon: LucideIcon;
}) {
  return (
    <>
      <span
        aria-hidden
        className={`pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent to-transparent ${tone.topLine}`}
      />
      <span
        aria-hidden
        className={`pointer-events-none absolute -right-12 -top-14 h-36 w-36 rounded-full opacity-40 blur-3xl transition-opacity duration-[var(--c-motion-slow)] group-hover:opacity-70 ${tone.glow}`}
      />
      <Icon
        aria-hidden
        className={`pointer-events-none absolute -bottom-5 -right-3 h-24 w-24 opacity-[0.06] transition-opacity duration-[var(--c-motion-slow)] group-hover:opacity-[0.1] ${tone.text}`}
      />
    </>
  );
}

/** 图标块：与记忆卡片一致的斜向渐变 + 内描边 */
export function AccentIconTile({
  tone,
  icon: Icon,
  className = "h-9 w-9 rounded-xl",
  iconClassName = "h-4 w-4",
}: {
  tone: AccentTone;
  icon: LucideIcon;
  className?: string;
  iconClassName?: string;
}) {
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center bg-gradient-to-br shadow-sm ring-1 ring-inset ${tone.tile} ${tone.ring} ${className}`}
    >
      <Icon className={iconClassName} />
    </span>
  );
}
