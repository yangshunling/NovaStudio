/**
 * 皮肤注册表
 *
 * 自动收集 skins/<id>/index.ts 导出的 SkinVariant。
 * 新增一套皮肤 = 新增一个目录（index.ts + tokens.css），
 * 本文件、组件、代码高亮、设置面板、启动引导均无需改动。
 *
 * 顺序由 manifest.order 决定，与目录名顺序无关。
 */

import type { SkinVariant } from "@shared/contracts/skin";
import { DEFAULT_SKIN_ID, RETIRED_SKIN_IDS } from "@shared/skin-default";
import type { TranslationKey } from "@shared/i18n";

/** Vite 静态收集：每个皮肤目录导出自己的 variant */
const modules = import.meta.glob<{ variant: SkinVariant }>("./*/index.ts", {
  eager: true,
});

export const skins: readonly SkinVariant[] = Object.values(modules)
  .map((m) => m.variant)
  .sort((a, b) => a.order - b.order);

if (skins.length === 0) {
  throw new Error("未加载到任何皮肤，请检查 src/renderer/skins/<id>/index.ts");
}

/*
 * 退役 id 永久保留：首帧脚本会把它们映射到默认皮肤，若被新皮肤复用，
 * 老用户的缓存会被解释成另一套皮肤。这里在启动时直接拦下，避免静默错配。
 */
const retired = skins.filter((skin) => RETIRED_SKIN_IDS.includes(skin.id));
if (retired.length > 0) {
  throw new Error(
    `皮肤 id 已退役、禁止复用：${retired.map((skin) => skin.id).join(", ")}`,
  );
}

/**
 * 默认皮肤：来自 shared 常量，而不是「目录顺序碰巧排第一」。
 * 缺失时仍回退 skins[0]，避免新增皮肤时因一次笔误导致白屏。
 */
export const defaultSkinId: string = skins.some((s) => s.id === DEFAULT_SKIN_ID)
  ? DEFAULT_SKIN_ID
  : skins[0].id;

if (import.meta.env.DEV && skins[0].id !== DEFAULT_SKIN_ID) {
  throw new Error(
    `默认皮肤不一致：registry 排首位的是 ${skins[0].id}，` +
      `shared/skin-default 声明的是 ${DEFAULT_SKIN_ID}`,
  );
}

/**
 * 皮肤展示名 / 描述的翻译 key。
 *
 * 皮肤的 displayName / description 保留为源语言兜底；界面优先用这里的 key
 * 走 t() 渲染，切换语言时随组件重渲染。
 */
const SKIN_TEXT_KEYS: Partial<
  Record<string, { name: TranslationKey; description: TranslationKey }>
> = {
  "nova-obsidian": {
    name: "shell.skin.obsidian.name",
    description: "shell.skin.obsidian.description",
  },
  "nova-obsidian-dark": {
    name: "shell.skin.obsidian-dark.name",
    description: "shell.skin.obsidian-dark.description",
  },
  "nova-daylight-crystal": {
    name: "shell.skin.daylight-crystal.name",
    description: "shell.skin.daylight-crystal.description",
  },
  "nova-warm-alabaster": {
    name: "shell.skin.warm-alabaster.name",
    description: "shell.skin.warm-alabaster.description",
  },
};

/**
 * 翻译 key 约定：`shell.skin.<材质词>.name` / `.description`（材质词 = id 去掉 `nova-` 前缀）。
 * 先用显式映射兜底，再按约定动态推导，新增皮肤只需按约定补语言文件。
 */
export function skinTextKeys(
  id: string,
): { name: TranslationKey; description: TranslationKey } | undefined {
  if (SKIN_TEXT_KEYS[id]) return SKIN_TEXT_KEYS[id];
  const short = id.replace(/^nova-/, "");
  if (!short) return undefined;
  return {
    name: `shell.skin.${short}.name` as TranslationKey,
    description: `shell.skin.${short}.description` as TranslationKey,
  };
}

/** 按 id 取皮肤；未知 id 回退默认皮肤（避免历史设置里的旧 id 导致白屏） */
export function getSkin(id: string): SkinVariant {
  return skins.find((s) => s.id === id) ?? skins[0];
}

/** 判断是否是已注册的皮肤 id */
export function hasSkin(id: string): boolean {
  return skins.some((s) => s.id === id);
}
