/**
 * 运行时 id 校验
 *
 * 员工 / 会话 id 会被直接拼进运行时目录名，必须是安全字符集，
 * 避免 `../` 或分隔符把文件写到运行时根目录之外。
 */

import { t } from "../i18n";

const SAFE_ID = /^[A-Za-z0-9_-]+$/;

/** 校验 id；label 用于错误文案，如「员工」「会话」 */
export function assertId(id: string, label: string): void {
  if (!SAFE_ID.test(id)) {
    throw new Error(t("shell.main.ids.invalid", { label, id }));
  }
}
