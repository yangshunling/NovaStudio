/**
 * 可过渡的折叠容器（Radix Collapsible）
 *
 * 受控展开 / 收起；高度过渡由 Radix 量出的 --radix-collapsible-content-height
 * 驱动（见 styles/index.css 的 .ui-collapsible），退场动画播完后由 Radix
 * Presence 自动卸载内容，不再手写挂载保持与内容缓存。
 */
import * as CollapsiblePrimitive from "@radix-ui/react-collapsible";
import type { ReactNode } from "react";

export function Collapsible({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
  return (
    <CollapsiblePrimitive.Root open={open} data-slot="collapsible">
      <CollapsiblePrimitive.Content className="ui-collapsible">
        {children}
      </CollapsiblePrimitive.Content>
    </CollapsiblePrimitive.Root>
  );
}
