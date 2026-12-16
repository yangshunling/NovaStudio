/**
 * 主进程国际化入口（纯状态，不依赖数据库 / Electron，便于单元测试打包）
 *
 * 启动时由 main/index.ts 从持久化设置初始化；渲染进程修改语言时
 * settings handler 调用 setMainLocale 同步更新缓存。
 */
import {
  DEFAULT_LOCALE,
  normalizeLocale,
  translate,
  type Locale,
  type TranslationKey,
  type TranslationParams,
} from "../shared/i18n/index.ts";

let current: Locale = DEFAULT_LOCALE;

export function getMainLocale(): Locale {
  return current;
}

export function setMainLocale(locale: Locale): void {
  current = normalizeLocale(locale);
}

/** 主进程原生文案翻译（菜单、对话框、系统通知、启动错误） */
export function t(key: TranslationKey, params?: TranslationParams): string {
  return translate(current, key, params);
}
