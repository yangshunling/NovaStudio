/**
 * 支持语言的注册表（新增语言只改这一处）
 *
 * 每个 locale 对应 `./<id>/index.ts` 的词典聚合导出；语言选择器、设置校验、
 * 日期/数字格式映射都从这里读取，不再在各处硬编码 `"zh-CN" / "en"`。
 */
import { zhCN, type TranslationKey } from "./zh-CN/index.ts";
import { en } from "./en/index.ts";
import { zhTW } from "./zh-TW/index.ts";
import { ko } from "./ko/index.ts";
import { ja } from "./ja/index.ts";
import { es } from "./es/index.ts";
import { ru } from "./ru/index.ts";

/**
 * 新增一种语言：
 * 1. 复制 `locales/en/` 为 `locales/<id>/` 并翻译；
 * 2. 本文件 import 该语言的聚合字典（如 `import { ja } from "./ja/index.ts"`）；
 * 3. 在 LOCALE_META 与 DICTIONARIES 各加一行（漏写会被类型检查拦住）。
 */
export const LOCALE_META = [
  { id: "zh-CN", label: "简体中文" },
  { id: "zh-TW", label: "繁體中文" },
  { id: "en", label: "English", intl: "en-US" },
  { id: "ko", label: "한국어", intl: "ko-KR" },
  { id: "ja", label: "日本語", intl: "ja-JP" },
  { id: "es", label: "Español", intl: "es-ES" },
  { id: "ru", label: "Русский", intl: "ru-RU" },
] as const;

export type Locale = (typeof LOCALE_META)[number]["id"];

/** 支持的 locale 列表 */
export const LOCALES: readonly Locale[] = LOCALE_META.map((item) => item.id);

/** 默认语言（源语言） */
export const DEFAULT_LOCALE: Locale = "zh-CN";

/** 语言选择器选项（label 是各语言本名，不随界面语言变化） */
export const LOCALE_OPTIONS: ReadonlyArray<{ value: Locale; label: string }> =
  LOCALE_META.map((item) => ({ value: item.id, label: item.label }));

/** 所有 locale 的词典；Record 约束保证 LOCALE_META 和这里始终同步 */
export const DICTIONARIES: Record<Locale, Record<TranslationKey, string>> = {
  "zh-CN": zhCN,
  "zh-TW": zhTW,
  en,
  ko,
  ja,
  es,
  ru,
};

/** locale id → Intl 地区代码，例如 en → en-US */
export function intlLocaleOf(locale: Locale): string {
  const meta: { id: string; intl?: string } | undefined = (
    LOCALE_META as ReadonlyArray<{ id: string; intl?: string }>
  ).find((item) => item.id === locale);
  return meta?.intl ?? locale;
}
