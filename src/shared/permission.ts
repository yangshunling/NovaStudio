/**
 * 权限模式：Agent 配置页与会话工具栏共用的一份定义。
 *
 * value 使用 Claude Code 的 settings 命名（`default`），终端参数名由
 * provider 自行映射（CLI 的 `--permission-mode` 对应 `manual`）。
 * description 会同时显示在下拉菜单与会话工具栏的提示里，保持单行可读。
 */

import {
  translate,
  type Locale,
  type TranslationKey,
} from "./i18n/index.ts";

interface PermissionModeOption {
  value: string;
  label: string;
  description: string;
}

/**
 * 未显式配置时的默认权限。
 *
 * 聊天会话在 default / auto / acceptEdits 下会弹窗询问；但工作流与自动化
 * 是无人值守运行（固定 bypass），默认保持放开可避免开箱即用时工具被静默拒绝。
 */
export const DEFAULT_PERMISSION_MODE = "bypassPermissions";

/**
 * 无人值守运行（工作流 / 自动化）固定使用的权限模式。
 *
 * 这些运行没有界面回答询问；显式指定 bypass 是为了避免跟随 Agent 默认值
 * 调低后，工具被静默拒绝、任务表面成功但产物残缺。
 */
export const HEADLESS_PERMISSION_MODE = "bypassPermissions";

const PERMISSION_DESCRIPTION_KEYS: Record<string, TranslationKey> = {
  default: "chat.permission.default.description",
  auto: "chat.permission.auto.description",
  acceptEdits: "chat.permission.acceptEdits.description",
  plan: "chat.permission.plan.description",
  dontAsk: "chat.permission.dontAsk.description",
  bypassPermissions: "chat.permission.bypassPermissions.description",
};

/** 权限模式的本地化名称；未知模式回退原始枚举值 */
const PERMISSION_LABEL_KEYS: Record<string, TranslationKey> = {
  default: "chat.permission.default.label",
  auto: "chat.permission.auto.label",
  acceptEdits: "chat.permission.acceptEdits.label",
  plan: "chat.permission.plan.label",
  dontAsk: "chat.permission.dontAsk.label",
  bypassPermissions: "chat.permission.bypassPermissions.label",
};

function permissionModeLabel(value: string, locale: Locale): string {
  const key = PERMISSION_LABEL_KEYS[value];
  return key ? translate(locale, key) : value;
}

/** 权限模式说明文案；未知模式返回空串 */
function permissionModeDescription(
  value: string,
  locale: Locale = "zh-CN",
): string {
  const key = PERMISSION_DESCRIPTION_KEYS[value];
  return key ? translate(locale, key) : "";
}

/** 权限模式值的展示顺序（与旧版选项列表保持一致） */
const PERMISSION_MODE_VALUES = [
  "default",
  "auto",
  "acceptEdits",
  "plan",
  "dontAsk",
  "bypassPermissions",
] as const;

/** 按指定语言生成权限模式候选列表 */
export function getPermissionModeOptions(
  locale: Locale = "zh-CN",
): readonly PermissionModeOption[] {
  return PERMISSION_MODE_VALUES.map((value) => ({
    value,
    label: permissionModeLabel(value, locale),
    description: permissionModeDescription(value, locale),
  }));
}
