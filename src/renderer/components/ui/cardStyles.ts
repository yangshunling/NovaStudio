/**
 * 资产卡片统一外观
 *
 * 员工 / 工作区 / 工作流 / 技能 / MCP / 触发器六类卡片结构不同，
 * 但外壳、标题层级、悬浮反馈与底栏间距必须保持一致。
 * 这里只收敛 class，卡片内部布局仍由各页面决定。
 */

/**
 * 卡片外壳：统一最小高度、描边与焦点环。
 *
 * 与待办 / 触发器卡片保持同一语言：中性表面 + 细描边。
 * 资产卡片 hover 时加深描边、轻微上浮 2px 并叠加一档浅阴影，
 * 明确表达「整张卡片可点击」；列表卡片（待办/触发器）保持静态 hover。
 */
/*
 * min-w-0 是必需的：卡片是 CSS Grid 的直接子项，而 grid 的 `1fr` 轨道最小宽度
 * 取 `auto`，一条不可换行的长命令 / 长路径会把整列撑宽、顶出可视区。
 * 把卡片自身的最小宽度归零，内部再用 truncate 截断，长文本才会显示省略号。
 */
export const CARD_SHELL =
  "group relative flex h-full min-h-32 min-w-0 flex-col items-stretch overflow-hidden rounded-xl border border-border p-card text-left [background:var(--c-card-gradient,var(--c-surface-2))] shadow-[var(--c-raised-shadow,var(--c-shadow-sm))] transition-[translate,border-color,box-shadow] duration-[var(--c-motion-base)] ease-enter active:scale-[0.99] hover:-translate-y-0.5 hover:border-border-strong hover:shadow-[var(--c-hover-shadow,var(--c-raised-shadow))]";

/**
 * 图标容器的色槽位。
 *
 * 资产卡片的图标统一取品牌强调色（页面身份跟随皮肤）；
 * 其余槽位保留给需要在同一页内区分类型的场景，色相只落在图标上，不染卡片底色。
 */
const CARD_ICON_TONES = {
  accent: "text-accent",
  moss: "text-hue-moss",
  violet: "text-agent-violet",
  sky: "text-hue-sky",
  teal: "text-hue-teal",
  amber: "text-hue-amber",
  rose: "text-hue-rose",
} as const;

type CardIconTone = keyof typeof CARD_ICON_TONES;

/** 卡片左上角的图标容器，统一 16px 单色（分区色） */
export function cardIconTile(tone: CardIconTone = "accent"): string {
  return `ui-tile grid h-8 w-8 shrink-0 place-items-center ${CARD_ICON_TONES[tone]}`;
}

/** 卡片标题 */
export const CARD_TITLE = "ui-type-title truncate text-text";

/** 卡片说明：两行截断，颜色统一为 muted */
export const CARD_DESCRIPTION =
  "line-clamp-2 ui-type-body text-text-muted";

/**
 * 卡片底栏：六类资产卡片（员工 / 技能 / MCP / 工作流 / 工作区 / 触发器）
 * 都必须是同一个底栏结构 —— 统一不带分隔线，只用留白拉开层次，元信息在左、操作在右。
 */

/** 只有元信息、没有操作的底栏 */
export const CARD_META =
  "mt-auto flex flex-wrap items-center gap-1.5 pt-3 ui-type-note text-text-muted";

/** 元信息 + 操作按钮的底栏 */
export const CARD_FOOTER =
  "mt-auto flex flex-wrap items-center justify-between gap-2 pt-3 ui-type-note text-text-muted";

/** 资产卡片网格：四列自适应 + 入场递进（员工 / MCP / 技能 / 工作流共用） */
export const CARD_GRID_CLASS =
  "ui-stagger grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4";
