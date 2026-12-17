/**
 * 国际化运行时（主进程与渲染进程共用）
 *
 * - 源语言：zh-CN，key 类型从 zh-CN 字典推导，其他语言漏 key 会编译报错
 * - 插值：{{name}} 占位符
 * - 语言注册表在 ./locales/registry.ts：新增语言只改那一个文件
 * - 本文件不依赖 Electron / React，可在任何进程直接调用
 */
import {
  DEFAULT_LOCALE,
  DICTIONARIES,
  LOCALE_META,
  LOCALE_OPTIONS,
  LOCALES,
  intlLocaleOf,
  type Locale,
} from "./locales/registry.ts";
import type { TranslationKey } from "./locales/zh-CN/index.ts";

export {
  DEFAULT_LOCALE,
  LOCALE_META,
  LOCALE_OPTIONS,
  LOCALES,
  intlLocaleOf,
  type Locale,
};

export type TranslationParams = Record<string, string | number>;
export type { TranslationKey };

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** 把任意输入规整为受支持的 locale；未知值回退到默认语言 */
export function normalizeLocale(value: unknown): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** 翻译指定语言的 key；缺少翻译时回退到源语言，再回退到 key 本身 */
export function translate(
  locale: Locale,
  key: TranslationKey,
  params?: TranslationParams,
): string {
  const template =
    DICTIONARIES[locale]?.[key] ?? DICTIONARIES[DEFAULT_LOCALE][key] ?? key;
  if (!params) return template;
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

/** 绑定语言的翻译函数：导出 / 报表等需要按指定语言批量翻译的场景使用 */
export type Translate = (key: TranslationKey, params?: TranslationParams) => string;

export function makeTranslator(locale: Locale): Translate {
  return (key, params) => translate(locale, key, params);
}
