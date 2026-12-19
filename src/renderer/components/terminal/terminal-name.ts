/**
 * 终端命名：沿用「终端 N」规则并避开已有重名。
 *
 * 会话列表右键「新建终端」与中心标签栏「+」共用，避免两处规则漂移。
 */
import type { TFunction } from "../../i18n";

export function nextTerminalName(
  terminals: readonly { name: string }[],
  t: TFunction,
): string {
  const used = new Set(terminals.map((tab) => tab.name));
  let index = terminals.length + 1;
  let name = t("chat.tabs.terminalName", { index });
  while (used.has(name)) {
    index += 1;
    name = t("chat.tabs.terminalName", { index });
  }
  return name;
}
