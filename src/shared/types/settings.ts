// ============================================================================
// 设置
// ============================================================================

import { DEFAULT_LOCALE, type Locale } from "../i18n";

export interface AppSettings {
  /** 默认 Agent 的 manifest id；空字符串表示"未指定，取第一个已安装的" */
  defaultAgent: string;
  defaultCwd: string;
  /** 皮肤 id，取值来自皮肤注册表（不做联合类型硬编码，新增皮肤无需改本文件） */
  theme: string;
  /** 界面基准字号（px） */
  fontSize: number;
  /** 聊天记录区域的独立字号（px）；与全局字号解耦，便于单独调大 */
  chatFontSize: number;
  /**
   * 界面字体：系统已安装字族名（如 "Microsoft YaHei UI"），
   * 或老版本保存的内置预设 id（见 renderer/skins/typography）；
   * 空字符串表示系统默认。
   */
  fontFamily: string;
  /** 自动化看板同时执行的任务数上限 */
  automationConcurrency: number;
  /** 自动化看板扫描待执行任务的间隔（秒） */
  automationPollIntervalSec: number;
  /** 单次运行超时（分钟）：超过后中断并记为失败 */
  agentTimeoutMinutes: number;
  /** 会话需要人工授权 / 任务执行成功时发送操作系统级通知 */
  desktopNotifications: boolean;
  /** 界面与导出内容语言；默认 zh-CN，可在设置中切换为 en */
  language: Locale;
}

export const DEFAULT_SETTINGS: AppSettings = {
  defaultAgent: "",
  defaultCwd: "",
  theme: "",
  fontSize: 12,
  chatFontSize: 12,
  fontFamily: "",
  automationConcurrency: 3,
  automationPollIntervalSec: 30,
  agentTimeoutMinutes: 30,
  desktopNotifications: true,
  language: DEFAULT_LOCALE,
};
