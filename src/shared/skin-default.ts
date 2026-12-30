/**
 * 默认皮肤的单一真值来源
 *
 * 三处必须一致，否则首次启动会出现「首帧一套皮肤、应用启动后另一套」的白闪：
 * 1. renderer 皮肤注册表（getSkin 的默认值）
 * 2. index.html 的首帧引导脚本（构建期由 electron.vite.config 注入）
 * 3. 主进程建窗时的 initialWindowBackground
 *
 * 运行时守卫见 scripts/verify-skin-tokens.mjs。
 */

export const DEFAULT_SKIN_ID = "nova-obsidian";

/**
 * 旧皮肤 id → 现 id 的迁移表。
 *
 * 只处理历史值：老设置与 localStorage 缓存里的 id，在读取时先查这张表。
 * index.html 的首帧脚本里有一份等价硬编码（静态文件不能 import），
 * 新增迁移时两处同步。
 *
 * 已下线的皮肤（青金 / 素瓷 / 亚麻 / 暖炭）统一映射回默认皮肤，
 * 老用户升级后自动恢复到默认皮肤，不会停留在不存在的 id 上。
 */
export const SKIN_ID_ALIASES: Record<string, string> = {
  "classic-night": DEFAULT_SKIN_ID,
  "nova-nocturne": DEFAULT_SKIN_ID,
  "classic-day": DEFAULT_SKIN_ID,
  "nova-paper": DEFAULT_SKIN_ID,
  "nova-lapis": DEFAULT_SKIN_ID,
  "nova-porcelain": DEFAULT_SKIN_ID,
  "nova-linen": DEFAULT_SKIN_ID,
  "nova-warm-charcoal": DEFAULT_SKIN_ID,
};

/**
 * 已退役的皮肤 id —— 永久保留，禁止复用。
 *
 * 只要一个 id 进入过用户设置或缓存，就不能再分配给新皮肤，否则旧值会被
 * 错误解释。迁移目标见 SKIN_ID_ALIASES；注册表启动时会拦截复用。
 */
export const RETIRED_SKIN_IDS: readonly string[] = Object.keys(SKIN_ID_ALIASES);

export const DEFAULT_SKIN_APPEARANCE = "dark" as const;

export const DEFAULT_WINDOW_BACKGROUND = "#0b0e14";
export const LIGHT_WINDOW_BACKGROUND = "#edeff4";
