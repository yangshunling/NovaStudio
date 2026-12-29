/**
 * DeepSeek Harness 本机配置路径
 *
 * 解析规则与 @deepseek-ai/dsh-home-paths 一致：
 * $DSH_HOME（非空白）优先，否则 ~/.dsh；支持 ~ 前缀展开。
 */

import { homedir } from "os";
import { join } from "path";

function expandTilde(value: string): string {
  if (value === "~") return homedir();
  if (value.startsWith("~/") || value.startsWith("~\\")) {
    return join(homedir(), value.slice(2));
  }
  return value;
}

/** dsh 数据根目录：$DSH_HOME 或 ~/.dsh */
export function dshHome(): string {
  const fromEnv = process.env.DSH_HOME?.trim();
  return fromEnv ? expandTilde(fromEnv) : join(homedir(), ".dsh");
}

/** 会话日志根目录：$DSH_HOME/sessions */
export function dshSessionsRoot(): string {
  return join(dshHome(), "sessions");
}

/** headless profile 的用户 patch 文件（作为 --patch 叠加层之前的用户配置层生效） */
export function dshHeadlessPatchPath(): string {
  return join(dshHome(), "profiles", "headless", "cordis.patch.yml");
}

/**
 * 桌面客户端 profile 的用户 patch 文件。
 *
 * DeepSeek Harness 图形界面「Models」页保存的 llm-pi-ai providers（自定义 API
 * 地址与模型目录）和默认模型（agent-default-model）都落在这里；Nova 驱动
 * dsh 用的是独立的 headless profile，不会自动带上它，需要主动读取并注入。
 */
export function dshDesktopPatchPath(): string {
  return join(dshHome(), "profiles", "desktop", "cordis.patch.yml");
}
