/**
 * 刷新按钮
 *
 * 各页面的「重新扫描 / 刷新列表」入口统一走这里：
 * 图标、加载时的旋转、可读名称与点击行为只写一份。
 *
 *   <RefreshButton loading={loading} onClick={reload} />
 *   <RefreshButton size="xs" tone="muted" label="刷新 Git 状态" onClick={onRefresh} />
 */

import { RefreshCw } from "lucide-react";
import { IconButton } from "./IconButton";
import { Spinner } from "./Spinner";
import { useT } from "../../i18n";

interface RefreshButtonProps {
  /** 加载中：图标旋转；按钮本身保持可点，重复请求由调用方合并 */
  loading?: boolean;
  onClick: () => void;
  /** 可读名称（aria-label + 悬浮提示），默认「刷新」 */
  label?: string;
  size?: "xs" | "sm" | "md" | "icon";
  tone?: "default" | "muted" | "accent" | "danger";
  /** 图标尺寸类；默认 h-4 w-4，紧凑工具条可传 h-3.5 w-3.5 */
  iconClassName?: string;
  disabled?: boolean;
  className?: string;
}

export function RefreshButton({
  loading = false,
  onClick,
  label,
  size = "md",
  tone = "default",
  iconClassName = "h-4 w-4",
  disabled,
  className,
}: RefreshButtonProps) {
  const t = useT();
  return (
    <IconButton
      icon={
        loading ? (
          <Spinner className={iconClassName} />
        ) : (
          <RefreshCw className={iconClassName} />
        )
      }
      label={label ?? t("shell.action.refresh")}
      size={size}
      tone={tone}
      onClick={onClick}
      disabled={disabled}
      className={className}
    />
  );
}
