/**
 * 删除确认按钮（Radix Popover）
 *
 * 统一处理删除二次确认：点击垃圾桶 → 弹出确认勾（2.5s 超时自动复位）→ 点击执行。
 * 外部点击 / Esc 关闭、定位与焦点由 Radix Popover 负责。
 */

import * as PopoverPrimitive from "@radix-ui/react-popover";
import { useState, useEffect } from "react";
import { Trash2, Check } from "lucide-react";
import { IconButton } from "./IconButton";
import { useT } from "../../i18n";

interface ConfirmDeleteButtonProps {
  onConfirm: () => void;
  /** 超时自动复位时间（毫秒），默认 2500 */
  timeoutMs?: number;
  title?: string;
  className?: string;
  iconSize?: number;
}

export function ConfirmDeleteButton({
  onConfirm,
  timeoutMs = 2500,
  title,
  className = "",
  iconSize = 16,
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
          icon={<Trash2 size={iconSize} />}
          label={title ?? t("common.delete")}
          tone="danger"
          onClick={(e) => e.stopPropagation()}
          className={className}
        />
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side="top"
          align="end"
          sideOffset={6}
          collisionPadding={8}
          className="ui-dropdown ui-glass-strong ui-ring z-[70] flex items-center gap-1 rounded-lg p-1 shadow-[var(--c-shadow)] outline-none"
        >
          <IconButton
            icon={<Check size={iconSize} />}
            label={t("shell.action.confirmDelete")}
            className="text-error hover:bg-error-bg"
            onClick={(e) => {
              e.stopPropagation();
              setConfirming(false);
              onConfirm();
            }}
          />
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
