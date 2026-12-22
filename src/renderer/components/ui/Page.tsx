/**
 * 页面骨架 — 所有侧栏页面的统一外壳
 *
 * 收敛 8 个 View 里逐字重复的 main + ui-page 三层壳：
 *
 *   <Page>
 *     <PageHeader title="MCP" count={n} countSuffix="个服务" actions={...} />
 *     <PageToolbar>...筛选条...</PageToolbar>
 *     <PageBody>...主体...</PageBody>
 *   </Page>
 *
 * - 全站使用同一套字号量表，页面不再局部覆盖 --c-font-size
 * - PageHeader 标题栏统一 h-[--c-layout-header]、glass、底分隔线
 * - 标题右侧统一放搜索/刷新/新建；count 作为紧凑徽标
 */

import type { ReactNode } from "react";

interface PageProps {
  children: ReactNode;
  className?: string;
}

export function Page({ children, className = "" }: PageProps) {
  return (
    <main
      className={`relative flex flex-1 flex-col overflow-hidden ${className}`.trim()}
    >
      <div className="ui-page ui-page-enter relative z-10 flex flex-1 flex-col overflow-hidden rounded-xl">
        {children}
      </div>
    </main>
  );
}

/** 页面分区色：只给页头图标，不染标题与工具条 */
export type PageHue = "blue" | "teal" | "amber" | "rose" | "moss" | "sky";

export const PAGE_HUE_VAR: Record<PageHue, string> = {
  blue: "var(--c-accent)",
  teal: "var(--c-hue-teal)",
  amber: "var(--c-hue-amber)",
  rose: "var(--c-hue-rose)",
  moss: "var(--c-hue-moss)",
  sky: "var(--c-hue-sky)",
};

interface PageHeaderProps {
  /** 标题文字 */
  title: ReactNode;
  /** 分区色：给页头图标一点身份，其余保持中性 */
  hue?: PageHue;
  /** 标题旁的计数徽标（如 3），与 countSuffix 组合显示 */
  count?: number;
  /** 计数徽标的后缀（如 "个服务"），仅 count 有值时显示 */
  countSuffix?: string;
  /** 自定义徽标节点，优先于 count（用于「本机配置」这类固定文案） */
  badge?: ReactNode;
  /** 标题左侧图标（页面级 / 双栏右侧面板） */
  icon?: ReactNode;
  /** 图标之前的自定义节点（如停靠面板的关闭按钮），不加图标底座 */
  leading?: ReactNode;
  /** 标题下方副标题（工作区路径等），统一等宽小字 */
  subtitle?: ReactNode;
  /** 标题栏右侧操作区（搜索/刷新/新建） */
  actions?: ReactNode;
  /** 标题栏额外类名 */
  className?: string;
  /** 标题文字的字号角色覆盖（如群聊标题需要更醒目的大字号） */
  titleClassName?: string;
  /**
   * 停靠面板的紧凑页头：高度收到 44px，去掉分区色底边。
   * 页面级页头仍使用 56px，分区的 2px 底边只属于页面。
   */
  compact?: boolean;
}

export function PageHeader({
  title,
  hue,
  count,
  countSuffix,
  badge,
  icon,
  leading,
  subtitle,
  actions,
  className = "",
  compact = false,
  titleClassName,
}: PageHeaderProps) {
  const hueColor = hue ? PAGE_HUE_VAR[hue] : undefined;
  const iconStyle = hueColor
    ? {
        color: hueColor,
        backgroundColor: `color-mix(in srgb, ${hueColor} 24%, transparent)`,
      }
    : undefined;

  return (
    <header
      className={`ui-glass ui-header-bar relative z-10 flex shrink-0 items-center justify-between gap-3 border-b border-border ${
        compact
          ? "ui-header-bar-compact"
          : "h-[var(--c-layout-header)] px-page"
      } ${className}`.trim()}
      style={
        hueColor && !compact
          ? {
              borderBottomWidth: "2px",
              borderBottomColor: `color-mix(in srgb, ${hueColor} 72%, transparent)`,
            }
          : undefined
      }
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        {leading}
        {icon && (
          <span className="ui-header-icon shrink-0" style={iconStyle}>
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`${
                compact
                  ? "ui-type-item font-medium"
                  : (titleClassName ?? "ui-type-title")
              } truncate text-text`}
            >
              {title}
            </span>
            {badge ??
              (count !== undefined && (
                <span className="ui-type-sub shrink-0 tabular-nums text-text-muted">
                  {count}
                  {countSuffix}
                </span>
              ))}
          </div>
          {subtitle && (
            <div
              className="ui-type-code-sm truncate text-text-muted"
            >
              {subtitle}
            </div>
          )}
        </div>
      </div>
      {actions && (
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      )}
    </header>
  );
}

/** 二级页头：工作流编辑器 / 运行历史 / 运行详情等全屏子页面共用的玻璃头栏 */
export function SubHeader({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={`ui-glass relative z-10 flex h-[var(--c-layout-header)] shrink-0 items-center gap-3 border-b border-border px-4 ${className}`.trim()}
    >
      {children}
    </header>
  );
}

/** 顶栏下方的次级工具条（筛选 chips / 说明），统一底分隔线 */
export function PageToolbar({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border px-page py-row ${className}`.trim()}
    >
      {children}
    </div>
  );
}

/** 可滚动的页面主体
 *
 * scroll={false} 用于「表单要占满可视高度」的页面（如提示词编辑器）：
 * 取消滚动，改为 flex 纵向布局，让子元素用 flex-1 撑满剩余高度。
 */
export function PageBody({
  children,
  className = "",
  scroll = true,
  noPadding = false,
}: {
  children: ReactNode;
  className?: string;
  scroll?: boolean;
  /** 取消默认内边距（两栏等需要内容贴边铺满的版式） */
  noPadding?: boolean;
}) {
  return (
    <div
      className={`min-h-0 flex-1 ${noPadding ? "" : "p-page"} ${
        scroll ? "overflow-y-auto" : "flex flex-col overflow-hidden"
      } ${className}`.trim()}
    >
      {children}
    </div>
  );
}