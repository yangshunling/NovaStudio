/**
 * 浮层统一外观（下拉 / 右键菜单 / 弹出面板 / 悬停卡）
 *
 * 会话列表右键菜单（MenuPanel）那套是基准：玻璃底 + 细描边 + 浮起投影 +
 * 大圆角，再由 Radix 的 data-state 驱动统一入场动效。全站的弹层都只引用
 * 这里的外壳 class，宽度、内边距与内部排版由各组件自己决定。
 *
 * - FLOATING_SURFACE_CLASS：完整外壳，直接用在 Radix Content 上（自带默认层级）
 * - FLOATING_PANEL_CLASS：只含材质与形状，用于外层已挂 ui-dropdown 动效的内层面板
 * - FLOATING_ITEM_CLASS：浮层内菜单项 / 选项行的统一基座
 */

/** 材质外壳：玻璃背景 + 描边高光 + 浮起阴影 + 统一大圆角 */
export const FLOATING_PANEL_CLASS =
  "ui-glass-strong ui-ring ui-depth rounded-2xl outline-none";

/** 标准浮层外壳：材质 + 统一入场动效 + 默认层级 z-60（可用 cn 覆盖层级） */
export const FLOATING_SURFACE_CLASS = `ui-dropdown z-[60] ${FLOATING_PANEL_CLASS}`;

/** 菜单项 / 选项行基座：高亮、选中、危险等状态色由各组件追加 */
export const FLOATING_ITEM_CLASS =
  "flex w-full cursor-pointer select-none items-center gap-2 rounded-md px-2.5 py-2 text-left ui-type-note outline-none transition-colors";
