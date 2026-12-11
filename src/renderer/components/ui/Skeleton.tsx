/**
 * 骨架屏
 *
 * 页面首次加载时用「内容形状」占位，而不是一个居中转圈：
 * - 转圈要求用户等「一个未知的东西」，骨架屏让布局先落地，数据到达时只换内容；
 * - 冷启动时列表 / 卡片不会在加载完成的瞬间整体跳动。
 *
 * 只用于「首屏还没有任何数据」的加载态（`loading && list.length === 0`）。
 * 已有数据时的刷新不要用骨架屏，否则会把用户正在看的内容换成灰块。
 *
 * 颜色与节奏全部来自 token，四套皮肤下观感一致：
 *   .ui-skeleton 负责灰块底色与呼吸动画（见 styles/index.css）。
 */

import type { CSSProperties, ReactNode } from "react";

/** 单个灰块；宽高与圆角由调用方用工具类给出 */
export function Skeleton({
  className = "",
  style,
}: {
  className?: string;
  style?: CSSProperties;
}) {
  return <div aria-hidden style={style} className={`ui-skeleton ${className}`.trim()} />;
}

/** 多行文本占位：最后一行短一截，读起来像一段真实文字 */
export function SkeletonText({
  lines = 2,
  className = "",
}: {
  lines?: number;
  className?: string;
}) {
  return (
    <div aria-hidden className={`space-y-1.5 ${className}`.trim()}>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton
          key={index}
          className="h-2 rounded-full"
          style={{ width: index === lines - 1 ? "62%" : "100%" }}
        />
      ))}
    </div>
  );
}

/**
 * 列表占位：与 ListItem 同高同排布（图标 + 标题 + 副标题）。
 *
 * 宽度按行错开，避免一列灰块看起来像表格线。
 */
export function SkeletonList({
  rows = 6,
  label = "正在加载",
  className = "",
}: {
  rows?: number;
  label?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className={`space-y-0.5 ${className}`.trim()}
    >
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center gap-2.5 px-2.5 py-2">
          <Skeleton className="h-6 w-6 shrink-0 rounded-md" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton
              className="h-2.5 rounded-full"
              style={{ width: `${64 + ((index * 13) % 28)}%` }}
            />
            <Skeleton
              className="h-2 rounded-full"
              style={{ width: `${38 + ((index * 17) % 24)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

/** 页头占位：图标底座 + 标题，保持与真实页头同高，切换时不跳动 */
export function SkeletonHeader() {
  return (
    <div
      aria-hidden
      className="flex h-[var(--c-layout-header)] shrink-0 items-center gap-2.5 border-b border-border px-card"
    >
      <Skeleton className="h-6 w-6 rounded-md" />
      <Skeleton className="h-3 w-32 rounded-full" />
    </div>
  );
}

/**
 * 卡片网格占位：列宽 / 间距 / 最小高度与资产卡片（CARD_SHELL）一致。
 *
 * 用于 MCP、SKILL 这类「一屏若干张等宽卡片」的页面。
 */
export function SkeletonCardGrid({
  count = 8,
  label = "正在加载",
  className = "",
  children,
}: {
  count?: number;
  label?: string;
  className?: string;
  /** 卡片内的结构差异较大时，用自定义占位替换默认内容 */
  children?: ReactNode;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className={`ui-skeleton-delay grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 ${className}`.trim()}
    >
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className="ui-card-material flex min-h-32 flex-col overflow-hidden rounded-xl border border-border p-card"
        >
          {children ?? (
            <>
              <div className="flex items-start gap-3">
                <Skeleton className="h-8 w-8 shrink-0 rounded-md" />
                <div className="min-w-0 flex-1 space-y-2 pt-1">
                  <Skeleton
                    className="h-2.5 rounded-full"
                    style={{ width: `${52 + ((index * 11) % 26)}%` }}
                  />
                  <Skeleton
                    className="h-2 rounded-full"
                    style={{ width: `${30 + ((index * 7) % 18)}%` }}
                  />
                </div>
              </div>
              <div className="mt-4 space-y-1.5">
                <Skeleton className="h-2 w-full rounded-full" />
                <Skeleton className="h-2 w-4/5 rounded-full" />
              </div>
              <div className="mt-auto flex items-center gap-2 pt-3">
                <Skeleton className="h-2 w-12 rounded-full" />
                <Skeleton className="h-2 w-8 rounded-full" />
              </div>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
