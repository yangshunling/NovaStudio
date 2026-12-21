/**
 * 类名合并工具（shadcn/ui 约定）
 *
 * clsx 处理条件类名，tailwind-merge 解决 Tailwind 同属性冲突：
 * 组件默认样式在前、调用方 className 在后，冲突时以调用方为准。
 */

import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge 默认只认识 Tailwind 内置字号刻度。
 * 项目在 @theme 里定义了自定义字号 token（text-body / text-meta …），
 * 若不登记，它会把 `text-meta` 当成「文字颜色」类，与 `text-btn-*`、
 * `text-error` 等颜色类互相覆盖，导致按钮文字色丢失。
 *
 * 这里登记 @theme 中的全部 --text-* 字号，让合并器正确区分
 * 「字号组」与「颜色组」。新增字号 token 时同步这里。
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: [
        "micro",
        "caption",
        "meta",
        "body",
        "body-lg",
        "title",
        "heading",
        "display",
        "hero",
      ],
      // @theme 里的自定义圆角与间距/尺寸 token，同样需要登记，
      // 否则调用方传 rounded-full / h-8 之类覆盖时无法正确合并。
      radius: ["btn", "input"],
      spacing: [
        "inset",
        "row",
        "card",
        "stack",
        "section",
        "page",
        "sidebar",
        "avatar",
        "icon-btn",
        "control",
        "control-sm",
        "control-lg",
        "icon-sm",
        "icon-xs",
        "badge",
        "indicator",
        "dropdown",
        "dropdown-wide",
        "side-panel",
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
