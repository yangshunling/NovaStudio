/**
 * 删除确认按钮（Radix Popover）
 *
 * 统一处理删除二次确认：点击垃圾桶 → 弹出确认条（2.5s 超时自动复位）→ 点击删除执行。
 * 外部点击 / Esc 关闭、定位与焦点由 Radix Popover 负责。
 */

import { Popover as PopoverPrimitive } from "radix-ui";
import { useState, useEffect } from "react";
import { Trash2 } from "lucide-react";
import { IconButton } from "./IconButton";
import { FLOATING_SURFACE_CLASS } from "./floatingStyles";
import { Button } from "./Button";
import { cn } from "../../lib/cn";
import { useT } from "../../i18n";

interface ConfirmDeleteButtonProps {
  onConfirm: () => void;
  /** 超时自动复位时间（毫秒），默认 2500 */
  timeoutMs?: number;
  title?: string;
  className?: string;
  iconSize?: number;
  /** 与 IconButton 的尺寸档位一致，默认 md */
  size?: "2xs" | "xs" | "sm" | "md" | "icon";
}

export function ConfirmDeleteButton({
  onConfirm,
  timeoutMs = 2500,
  title,
  className = "",
  iconSize = 16,
  size = "md",
}: ConfirmDeleteButtonProps) {
  const t = useT();
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), timeoutMs);
    return () => clearTimeout(timer);
  }, [confirming, timeoutMs]);

  return (
    <PopoverPrimitive.Root open={confirming} onOpenChange={setConfirming}>
      <PopoverPrimitive.Trigger asChild>
        <IconButton
          size={size}
          icon={<Trash2 size={iconSize} />}
          label={title ?? t("common.delete")}
          tone="danger"
          onClick={(e) => e.stopPropagation()}
          className={cn(
            "rounded-lg border border-transparent transition-[color,background-color,border-color,translate] hover:border-error/25",
            className,
          )}
        />
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side="top"
          align="end"
          sideOffset={6}
          collisionPadding={8}
          className={cn(
            FLOATING_SURFACE_CLASS,
            "z-[70] flex items-center gap-2 p-1 pl-2.5",
          )}
        >
          <span className="whitespace-nowrap ui-type-sub text-text-secondary">
            {t("shell.action.confirmDelete")}
          </span>
          <Button
            variant="danger"
            size="xs"
            icon={<Trash2 className="h-3.5 w-3.5" />}
            onClick={(e) => {
              e.stopPropagation();
              setConfirming(false);
              onConfirm();
            }}
          >
            {t("common.delete")}
          </Button>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
