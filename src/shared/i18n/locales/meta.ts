/**
 * 语言元信息（不包含任何词典数据）
 *
 * 运行时入口只依赖本文件 + 当前语言的词典；完整词典由 registry.ts 在测试
 * 里汇总校验，或通过 ensureLocaleLoaded 按需动态加载。
 *
 * 新增语言：
 * 1. 复制 `locales/en/` 为 `locales/<id>/` 并翻译；
 * 2. 在 LOCALE_META 里加一行；
 * 3. 在 shared/i18n/index.ts 的动态加载表里加一项；
 * 4. 在 locales/registry.ts 的 DICTIONARIES 里加一行（类型会拦住漏写）。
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

export function isLocale(value: unknown): value is Locale {
  return (
    typeof value === "string" && (LOCALES as readonly string[]).includes(value)
  );
}

/** 把任意输入规整为受支持的 locale；未知值回退到默认语言 */
export function normalizeLocale(value: unknown): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** locale id → Intl 地区代码，例如 en → en-US */
export function intlLocaleOf(locale: Locale): string {
  const meta: { id: string; intl?: string } | undefined = (
    LOCALE_META as ReadonlyArray<{ id: string; intl?: string }>
  ).find((item) => item.id === locale);
  return meta?.intl ?? locale;
}
