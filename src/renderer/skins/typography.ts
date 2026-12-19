/**
 * 字体 token —— 与 skins/contract.ts 同一层的唯一真相来源
 *
 * 设置页的字体下拉现在以系统已安装字体为主（见主进程 system/fonts.ts），
 * 这里的预设只承担两件事：
 *   1. 提供「系统默认」与「等宽」等无法用单个字族名表达的内置选项；
 *   2. 系统字体枚举失败时作为兜底候选，并兼容老版本保存的预设 id。
 *
 * **字体栈本身写在 skins/_base.css**，组件与本文件都不重复字体串。
 * 因此调整某个预设只需要改 _base.css 的 token 值，所有引用处自动生效。
 *
 * 新增一个内置选项的步骤：
 *   1. _base.css 增加 --c-font-preset-<id> 及字体栈；
 *   2. contract.ts 的 OPTIONAL_TOKENS 登记同名 token；
 *   3. 本文件加一行 id / label / token。
 */

import type { TranslationKey } from "@shared/i18n";

interface FontPreset {
  id: string;
  /** 兜底展示名（也是旧版本 / 测试的源语言默认值） */
  label: string;
  /** 界面展示用的翻译 key */
  labelKey: TranslationKey;
  /**
   * 该选项对应的 CSS 变量。
   * 系统默认直接用基础 token，切换时清掉内联覆盖即可。
   */
  token: string;
}

export const FONT_PRESETS: readonly FontPreset[] = [
  {
    id: "system",
    label: "系统默认",
    labelKey: "shell.fontPreset.system",
    token: "--c-font-preset-system",
  },
  {
    id: "yahei",
    label: "微软雅黑",
    labelKey: "shell.fontPreset.yahei",
    token: "--c-font-preset-yahei",
  },
  {
    id: "mono",
    label: "等宽",
    labelKey: "shell.fontPreset.mono",
    token: "--c-font-preset-mono",
  },
  {
    id: "source-han",
    label: "思源黑体",
    labelKey: "shell.fontPreset.sourceHan",
    token: "--c-font-preset-source-han",
  },
  {
    id: "simsun",
    label: "宋体",
    labelKey: "shell.fontPreset.simsun",
    token: "--c-font-preset-simsun",
  },
  {
    id: "kaiti",
    label: "楷体",
    labelKey: "shell.fontPreset.kaiti",
    token: "--c-font-preset-kaiti",
  },
];

/** 字体名进入 CSS 字符串前转义反斜杠、双引号与换行 */
function escapeFontFamily(name: string): string {
  return name
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/[\r\n]+/g, " ");
}

/** 是否系统默认字体（空串或旧版 "system" 预设） */
export function isSystemFontFamily(value: string): boolean {
  return !value || value === "system";
}

/**
 * 任意字体设置值 → 可直接放进 style 的 fontFamily。
 *
 * - 内置预设 id：引用预设 token（老版本保存的值继续生效）；
 * - 系统字体族名：加引号后拼上系统默认栈兜底，字体被卸载也不会落空；
 * - 空串 / "system"：系统默认栈。
 */
export function fontFamilyCss(value: string): string {
  const preset = FONT_PRESETS.find((item) => item.id === value);
  if (preset) return `var(${preset.token})`;
  if (!value) return "var(--c-font-preset-system)";
  return `"${escapeFontFamily(value)}", var(--c-font-preset-system)`;
}
