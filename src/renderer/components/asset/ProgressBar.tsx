/**
 * 统一进度条
 *
 * 轨道 / 填充 / 圆角全部由 --c-progress-* token 提供，
 * 过渡时长跟随 --c-motion-base（皮肤统一决定），减少动效时关闭过渡。
 *
 *   <ProgressBar value={progress} />
 *   <ProgressBar value={percent} heightClass="h-1.5" ariaLabel="下载进度" />
 */

interface ProgressBarProps {
  /** 进度百分比 0–100 */
  value: number;
  /** 轨道高度类；默认跟随 --c-progress-height */
  heightClass?: string;
  className?: string;
  /** 无障碍名称（进度条没有可见标签时提供） */
  ariaLabel?: string;
}

export function ProgressBar({
  value,
  heightClass = "h-[var(--c-progress-height)]",
  className = "",
  ariaLabel,
}: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      aria-label={ariaLabel}
      className={`w-full overflow-hidden rounded-[var(--c-progress-radius)] bg-[var(--c-progress-track)] ${heightClass} ${className}`.trim()}
    >
      <div
        className="h-full rounded-[var(--c-progress-radius)] bg-[var(--c-progress-fill)] shadow-[var(--c-progress-glow)] transition-[width] duration-[var(--c-motion-base)] ease-[var(--c-ease-standard)] motion-reduce:transition-none"
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
