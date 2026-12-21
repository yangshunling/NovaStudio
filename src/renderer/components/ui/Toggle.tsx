/**
 * 通用开关（Radix Switch）
 *
 * 数字员工绑定、触发器启用等场景共用，放在设计系统层，
 * 避免 `employees/ui.tsx` 这类业务文件被其它页面反向依赖。
 * 键盘、aria-checked、点击切换都由 Radix Switch 负责。
 */

import * as Switch from "@radix-ui/react-switch";
import { cn } from "../../lib/cn";
import { useT } from "../../i18n";
import { Tooltip } from "./Tooltip";

export function Toggle({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  const t = useT();
  return (
    <Tooltip content={checked ? t("shell.toggle.enabled") : t("shell.toggle.disabled")}>
      <Switch.Root
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
        aria-label={label}
        data-slot="toggle"
        className={cn(
          "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border px-0.5",
          "outline-none transition-[background-color,border-color,box-shadow,scale] duration-[var(--c-motion-base)] ease-[var(--c-ease-standard)] active:scale-[0.96]",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          "disabled:cursor-not-allowed disabled:opacity-55",
          // 不用 data-[state]：外层 Tooltip.Trigger 会把自身的 data-state 合并到
          // Switch.Root 上，覆盖掉 checked/unchecked 状态属性
          checked
            ? "border-accent bg-accent shadow-[var(--c-shadow-sm)]"
            : "border-border-strong bg-surface-3 shadow-[var(--c-inset-shadow)]",
        )}
      >
        {/* 用 flex 布局定位滑块，避免 absolute 的静态位置受按钮 text-align 影响 */}
        <Switch.Thumb
          className={cn(
            "block h-3.5 w-3.5 rounded-full shadow-[var(--c-shadow-sm)]",
            "transition-[translate,background-color] duration-[var(--c-motion-base)] ease-[var(--c-ease-spring)]",
            checked
              ? "translate-x-4 bg-accent-foreground"
              : "translate-x-0 bg-text-secondary",
          )}
        />
      </Switch.Root>
    </Tooltip>
  );
}
