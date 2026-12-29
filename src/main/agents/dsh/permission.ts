/**
 * Nova 权限模式（Claude 命名）→ dsh 权限预设
 *
 * dsh 的预设定义在 @deepseek-ai/dsh-base：
 *   read-only（沙箱只读） / workspace-write（工作区读写） / danger-full-access（全权）
 * headless 没有在线的授权应答通道，需要人工批准的调用由 --approval-policy never 直接拒绝。
 */

const PRESET_BY_MODE: Record<string, string> = {
  bypassPermissions: "danger-full-access",
  default: "workspace-write",
  manual: "workspace-write",
  auto: "workspace-write",
  acceptEdits: "workspace-write",
  // 只读规划 / 全拒绝档位都收在只读沙箱里
  plan: "read-only",
  dontAsk: "read-only",
};

/** 映射成 --permission-mode 的预设名；未知模式返回 undefined（不传，沿用会话已存策略） */
export function toDshPermissionMode(
  mode: string | null | undefined,
): string | undefined {
  if (!mode) return undefined;
  return PRESET_BY_MODE[mode];
}
