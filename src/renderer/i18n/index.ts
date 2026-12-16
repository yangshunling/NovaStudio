/**
 * 渲染进程国际化入口
 *
 * - 语言状态存放在 useAppSettingsStore，切换后所有使用 useT() 的组件自动重渲染
 * - 事件回调 / store 等非组件上下文使用 t()（读取当前快照）
 */
import { useCallback } from "react";
import {
  translate,
  type TranslationKey,
  type TranslationParams,
} from "@shared/i18n";
import { useAppSettingsStore } from "../hooks/useAppSettings";

export type TFunction = (
  key: TranslationKey,
  params?: TranslationParams,
) => string;

/** 非组件上下文（store / 事件处理）使用 */
export function t(key: TranslationKey, params?: TranslationParams): string {
  return translate(useAppSettingsStore.getState().language, key, params);
}

/** 组件内使用；语言切换时返回新的 t 并触发重渲染 */
export function useT(): TFunction {
  const locale = useAppSettingsStore((s) => s.language);
  return useCallback(
    (key, params) => translate(locale, key, params),
    [locale],
  );
}
