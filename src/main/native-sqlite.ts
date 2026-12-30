/**
 * better-sqlite3 安全加载
 *
 * 原生模块携带平台二进制，不能像普通 ESM 依赖那样静态 import：一旦客户机
 * 缺少运行库、ABI 不匹配或被安全软件隔离，主进程会在 `app.whenReady()` 的
 * catch 之前直接崩溃，连启动失败弹窗都出不来。
 *
 * 这里用动态 import + try/catch 捕获加载失败，把错误留给调用方
 * （`initDatabase` 在 bootstrap 内，会走统一的启动失败弹窗）。
 */

import type Database from "better-sqlite3";
import { errorMessage } from "../shared/error";

type BetterSqlite3Ctor = typeof Database;

let ctor: BetterSqlite3Ctor | null = null;
let loadError: unknown = null;

try {
  const imported = (await import("better-sqlite3")) as unknown as {
    default?: BetterSqlite3Ctor;
  } & BetterSqlite3Ctor;
  const candidate = imported.default ?? imported;
  if (typeof candidate !== "function") {
    throw new Error("better-sqlite3 模块导出无效");
  }
  ctor = candidate;
} catch (err) {
  loadError = err;
}

export function loadBetterSqlite3(): BetterSqlite3Ctor {
  if (!ctor) {
    throw new Error(
      `加载 better-sqlite3 失败：${errorMessage(loadError)}`,
    );
  }
  return ctor;
}
