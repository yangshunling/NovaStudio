/**
 * 全量词典注册表（测试 / 校验用）
 *
 * 这里静态引入所有语言词典，只应在测试、脚本等需要遍历全部文案的场景导入；
 * 主进程与渲染进程运行时请使用 shared/i18n/index.ts 的按需加载，避免把
 * 全部语言打进入口包。
 */
import { zhCN, type TranslationKey } from "./zh-CN/index.ts";
import { en } from "./en/index.ts";
import { zhTW } from "./zh-TW/index.ts";
import { ko } from "./ko/index.ts";
import { ja } from "./ja/index.ts";
import { es } from "./es/index.ts";
import { ru } from "./ru/index.ts";
import type { Locale } from "./meta.ts";

export {
  DEFAULT_LOCALE,
  LOCALE_META,
  LOCALE_OPTIONS,
  LOCALES,
  intlLocaleOf,
  isLocale,
  normalizeLocale,
  type Locale,
} from "./meta.ts";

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
