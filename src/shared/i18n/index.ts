/**
 * 国际化运行时（主进程与渲染进程共用）
 *
 * - 源语言：zh-CN，key 类型从 zh-CN 字典推导，其他语言漏 key 会编译报错
 * - 插值：{{name}} 占位符
 * - 语言元信息在 ./locales/meta.ts；运行时正文只静态打包 zh-CN，其余语言
 *   通过 ensureLocaleLoaded 按需动态加载，避免七套字典全部进入入口包
 * - 本文件不依赖 Electron / React，可在任何进程直接调用
 */
import {
  DEFAULT_LOCALE,
  LOCALE_OPTIONS,
  LOCALES,
  intlLocaleOf,
  isLocale,
  normalizeLocale,
  type Locale,
} from "./locales/meta.ts";
import { zhCN } from "./locales/zh-CN/index.ts";
import type { TranslationKey } from "./locales/zh-CN/index.ts";

export {
  DEFAULT_LOCALE,
  LOCALE_OPTIONS,
  LOCALES,
  intlLocaleOf,
  isLocale,
  normalizeLocale,
  type Locale,
};

export type TranslationParams = Record<string, string | number>;
export type { TranslationKey };

/** 已加载到内存的词典；未加载的语言回退到源语言 */
const loadedDictionaries: Partial<
  Record<Locale, Record<TranslationKey, string>>
> = {
  "zh-CN": zhCN,
};

/** 非源语言的动态加载器：每个语言单独切 chunk，切换语言时才下载 */
const localeLoaders: Record<
  Exclude<Locale, "zh-CN">,
  () => Promise<Record<TranslationKey, string>>
> = {
  "zh-TW": async () => (await import("./locales/zh-TW/index.ts")).zhTW,
  en: async () => (await import("./locales/en/index.ts")).en,
  ko: async () => (await import("./locales/ko/index.ts")).ko,
  ja: async () => (await import("./locales/ja/index.ts")).ja,
  es: async () => (await import("./locales/es/index.ts")).es,
  ru: async () => (await import("./locales/ru/index.ts")).ru,
};

const pendingLoads = new Map<Locale, Promise<void>>();

/** 注册已加载的词典（测试 / 自定义语言包可直接调用） */
export function registerLocaleDictionary(
  locale: Locale,
  dictionary: Record<TranslationKey, string>,
): void {
  loadedDictionaries[locale] = dictionary;
}

export function isLocaleLoaded(locale: Locale): boolean {
  return loadedDictionaries[locale] !== undefined;
}

/**
 * 确保指定语言的词典已加载。源语言始终可用；其余语言首次调用时动态
 * import 对应 chunk 并缓存。加载失败会抛错，调用方可回退到源语言。
 */
export function ensureLocaleLoaded(locale: Locale): Promise<void> {
  if (loadedDictionaries[locale]) return Promise.resolve();
  const loader = localeLoaders[locale as Exclude<Locale, "zh-CN">];
  if (!loader) return Promise.resolve();
  const pending = pendingLoads.get(locale);
  if (pending) return pending;

  const task = loader()
    .then((dictionary) => {
      registerLocaleDictionary(locale, dictionary);
    })
    .finally(() => {
      pendingLoads.delete(locale);
    });
  pendingLoads.set(locale, task);
  return task;
}

/** 翻译指定语言的 key；词典未加载或缺少翻译时回退到源语言，再回退到 key 本身 */
export function translate(
  locale: Locale,
  key: TranslationKey,
  params?: TranslationParams,
): string {
  const dictionary = loadedDictionaries[locale];
  const template =
    dictionary?.[key] ?? loadedDictionaries[DEFAULT_LOCALE]?.[key] ?? key;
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
