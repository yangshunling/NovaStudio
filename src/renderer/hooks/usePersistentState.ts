/**
 * 本地持久化的界面状态
 *
 * 收敛 sidebar 折叠、会话分组折叠这类「读一次 + 每次变更写回」的偏好：
 * 存储不可用、内容损坏时都退回初始值，不影响界面。
 *
 *   const [collapsed, setCollapsed] = usePersistentState("nova-sidebar", false, {
 *     parse: (raw) => raw === "1",
 *     serialize: (value) => (value ? "1" : "0"),
 *   });
 *
 * 默认按 JSON 编解码；需要字符串 / 数字等自定义编码时传 parse / serialize。
 * 存储介质默认 localStorage，测试或特殊场景可传 storage。
 */

import { useCallback, useRef, useState } from "react";

interface PersistentStateOptions<T> {
  /** 默认 localStorage；显式传 null 表示只用内存态 */
  storage?: Storage | null;
  parse?: (raw: string) => T;
  serialize?: (value: T) => string;
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function usePersistentState<T>(
  key: string,
  initial: T | (() => T),
  options: PersistentStateOptions<T> = {},
): [T, (next: T | ((prev: T) => T)) => void] {
  const storageRef = useRef<Storage | null>(
    options.storage === undefined ? defaultStorage() : options.storage,
  );
  const parseRef = useRef(options.parse ?? defaultParse);
  const serializeRef = useRef(options.serialize ?? defaultSerialize);

  const [value, setValue] = useState<T>(() => {
    const fallback =
      typeof initial === "function" ? (initial as () => T)() : initial;
    const storage = storageRef.current;
    if (!storage) return fallback;
    try {
      const raw = storage.getItem(key);
      return raw === null ? fallback : parseRef.current(raw);
    } catch {
      // 内容损坏 / 存储不可用：退回初始值
      return fallback;
    }
  });

  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const resolved =
          typeof next === "function" ? (next as (p: T) => T)(prev) : next;
        try {
          storageRef.current?.setItem(key, serializeRef.current(resolved));
        } catch {
          // 写入失败时仅本次会话生效
        }
        return resolved;
      });
    },
    [key],
  );

  return [value, set];
}

function defaultParse<T>(raw: string): T {
  return JSON.parse(raw) as T;
}

function defaultSerialize<T>(value: T): string {
  return JSON.stringify(value);
}
