/**
 * 页面状态区：空 / 无结果 / 错误 / 加载
 *
 * 四种状态共用同一套版式：
 *
 *   图标底座（ui-tile 小方块，图标取页面身份色）
 *   标题（默认态 heading，紧凑态 label）
 *   说明（默认态 body，紧凑态 note；都限制行宽，避免长句铺满整行）
 *   操作（可选）
 *
 * 设计约束：
 * - 图标必须落在底座里，不再裸露一枚 24px 图标：空态需要视觉锚点，
 *   但也不做成整块卡片 —— 状态区不该比页面内容更显眼；
 * - 底座与资产卡片的 icon tile 同源（ui-tile + 分区色），四套皮肤一致；
 * - 错误态只让图标与底座取错误色，正文保持中性色，避免整段红字像报错横幅；
 * - 加载态与空态保持同样的版式与留白，loading → empty 切换时不跳动。
 */

import type { ReactNode } from "react";
import { AlertTriangle, RotateCw, Search } from "lucide-react";
import { Button } from "./Button";
import { Spinner } from "./Spinner";
import { PAGE_HUE_VAR, type PageHue } from "./Page";
import { useT } from "../../i18n";

type EmptyStateSize = "default" | "compact";

type StateTone = "neutral" | "error" | "loading";

/**
 * 状态图标底座。
 *
 * 与 cardIconTile 同一套材质语言：ui-tile 的上下高光 + 中性表面 + 细描边。
 * 只有图标本身取分区色 / 错误色，底座始终是中性面，状态区才安静。
 */
function StateTile({
  size,
  tone,
  hue,
  children,
}: {
  size: EmptyStateSize;
  tone: StateTone;
  hue?: PageHue;
  children: ReactNode;
}) {
  const compact = size === "compact";
  const color =
    tone === "error"
      ? "var(--c-error)"
      : tone === "loading"
        ? "var(--c-accent)"
        : hue
          ? PAGE_HUE_VAR[hue]
          : "var(--c-accent)";
  const baseBg = tone === "error" ? "var(--c-error-bg)" : "var(--c-surface-2)";
  const style = {
    background: `linear-gradient(135deg, color-mix(in srgb, ${color} 22%, ${baseBg}) 0%, ${baseBg} 72%)`,
    borderColor:
      tone === "error"
        ? "color-mix(in srgb, var(--c-error) 32%, var(--c-border))"
        : "var(--c-border)",
    color,
  };

  return (
    <span aria-hidden className="relative inline-flex shrink-0">
      {/* 柔和色彩光晕：给状态图标一点「浮起来」的层次，而不是孤零零一个方块 */}
      <span
        className="pointer-events-none absolute -inset-2 rounded-full opacity-60 blur-lg"
        style={{
          background: `color-mix(in srgb, ${color} 26%, transparent)`,
        }}
      />
      <span
        className={`ui-tile relative grid place-items-center border ${
          compact ? "h-8 w-8 rounded-md" : "h-9 w-9 rounded-lg"
        }`}
        style={style}
      >
        {children}
      </span>
    </span>
  );
}

interface EmptyStateProps {
  /** 图标节点；传 LucideIcon 元素即可，尺寸由底座统一 */
  icon?: ReactNode;
  title: string;
  /** 补充说明，可含换行 */
  description?: ReactNode;
  /** 主操作按钮 */
  action?: ReactNode;
  /** 说明与操作之间的自定义内容（如三步引导） */
  children?: ReactNode;
  size?: EmptyStateSize;
  /** 分区色：空态图标跟着页面身份走 */
  hue?: PageHue;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  children,
  size = "default",
  hue,
  className = "",
}: EmptyStateProps) {
  const compact = size === "compact";

  // 紧凑态：卡片内 / 侧栏里的局部空态，只比默认态小一档
  if (compact) {
    return (
      <div
        className={`flex flex-col items-center justify-center px-4 py-8 text-center ${className}`.trim()}
      >
        {icon && (
          <StateTile size="compact" tone="neutral" hue={hue}>
            <span className="[&>svg]:h-4 [&>svg]:w-4">{icon}</span>
          </StateTile>
        )}
        <h2 className="mt-3 text-balance ui-type-label text-text-secondary">
          {title}
        </h2>
        {description && (
          <p className="mt-1 max-w-[17rem] text-balance ui-type-note text-text-muted">
            {description}
          </p>
        )}
        {children && <div className="mt-3 w-full">{children}</div>}
        {action && <div className="mt-3">{action}</div>}
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col items-center justify-center px-6 py-14 text-center ${className}`.trim()}
    >
      {icon && (
        <StateTile size="default" tone="neutral" hue={hue}>
          <span className="[&>svg]:h-5 [&>svg]:w-5">{icon}</span>
        </StateTile>
      )}
      <h2 className="mt-4 text-balance ui-type-heading text-text">{title}</h2>
      {description && (
        <p className="mt-2 max-w-[28rem] text-balance ui-type-body text-text-secondary">
          {description}
        </p>
      )}
      {children && <div className="mt-4 w-full">{children}</div>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

/**
 * 筛选无结果空态：列表页搜索框下方的统一提示。
 *
 * 传 onClear 时显示「清除搜索」；没有查询词（例如来源筛选为空）时不传。
 */
export function FilterEmpty({
  title,
  onClear,
  icon,
  clearLabel,
}: {
  title: string;
  onClear?: () => void;
  icon?: ReactNode;
  /** 操作按钮文案；按状态筛选时可用「查看全部」这类更贴切的措辞 */
  clearLabel?: string;
}) {
  const t = useT();
  return (
    <EmptyState
      size="compact"
      icon={icon ?? <Search />}
      title={title}
      action={
        onClear ? (
          <Button variant="ghost" size="xs" onClick={onClear}>
            {clearLabel ?? t("empty.clearSearch")}
          </Button>
        ) : undefined
      }
    />
  );
}

/**
 * 虚线框空态：对话框 / 面板 / 拖拽区里"还没有内容"的统一形态。
 *
 * 与 EmptyState compact 的区别只是多一个虚线容器，内容排版完全一致。
 */
export function EmptyBlock({
  icon,
  title,
  description,
  action,
  className = "",
}: EmptyStateProps) {
  return (
    <div
      className={`rounded-xl border border-dashed border-border-strong bg-surface-2/40 ${className}`.trim()}
    >
      <EmptyState
        size="compact"
        icon={icon}
        title={title}
        description={description}
        action={action}
      />
    </div>
  );
}

/**
 * 加载态：转圈 + 文案。
 *
 * 与 EmptyState 同版式、同留白，loading → empty 切换时不跳动。
 */
export function LoadingState({
  text,
  size = "default",
  className = "",
}: {
  text?: string;
  size?: EmptyStateSize;
  className?: string;
}) {
  const t = useT();
  const label = text ?? t("empty.loading");
  const compact = size === "compact";
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center text-center ${
        compact ? "px-4 py-8" : "px-6 py-14"
      } ${className}`.trim()}
    >
      <StateTile size={size} tone="loading">
        <Spinner className={compact ? "h-4 w-4" : "h-5 w-5"} />
      </StateTile>
      <p
        className={`mt-3 ${compact ? "ui-type-note" : "ui-type-body"} text-text-muted`}
      >
        {label}
      </p>
    </div>
  );
}

/**
 * 错误态：错误信息 + 重试按钮。
 *
 * 页面级加载失败统一用它，避免每个页面自己拼「红字 + 重新加载」。
 * 错误色只落在图标底座上；正文保持中性色，长错误信息更适合阅读。
 */
export function ErrorState({
  message,
  title,
  description,
  onRetry,
  retryLabel,
  size = "default",
  className = "",
}: {
  message: string;
  /** 标题；默认「加载失败」，局部失败时可换成更贴切的措辞 */
  title?: string;
  /** 错误信息下方的补充说明（修复建议等） */
  description?: ReactNode;
  onRetry?: () => void;
  /** 重试按钮文案；默认「重新加载」 */
  retryLabel?: string;
  size?: EmptyStateSize;
  className?: string;
}) {
  const t = useT();
  const compact = size === "compact";
  return (
    <div
      role="alert"
      className={`flex flex-col items-center justify-center text-center ${
        compact ? "px-4 py-8" : "px-6 py-14"
      } ${className}`.trim()}
    >
      <StateTile size={size} tone="error">
        <span
          className={compact ? "[&>svg]:h-4 [&>svg]:w-4" : "[&>svg]:h-5 [&>svg]:w-5"}
        >
          <AlertTriangle />
        </span>
      </StateTile>
      <h2
        className={`${compact ? "mt-3" : "mt-4"} text-balance ${
          compact ? "ui-type-label text-text-secondary" : "ui-type-heading text-text"
        }`}
      >
        {title ?? t("empty.loadFailed")}
      </h2>
      <p
        className={`mt-1.5 max-w-[28rem] text-balance ${
          compact ? "ui-type-note" : "ui-type-body"
        } text-text-muted`}
      >
        {message}
      </p>
      {description && (
        <p className="mt-1 max-w-[28rem] text-balance ui-type-note text-text-muted">
          {description}
        </p>
      )}
      {onRetry && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-4"
          icon={<RotateCw className="h-3.5 w-3.5" />}
          onClick={onRetry}
        >
          {retryLabel ?? t("empty.reload")}
        </Button>
      )}
    </div>
  );
}
