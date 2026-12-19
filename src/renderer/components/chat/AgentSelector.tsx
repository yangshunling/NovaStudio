/**
 * 智能体选择器 — 输入框旁的紧凑下拉（Radix DropdownMenu）
 *
 * 为什么放在输入框旁：Agent 的选择属于「这次提问用谁来答」，
 * 放在提问处才符合直觉（参考 Claude Code 输入框内的模型选择）。
 *
 * 关键约束：**只在会话开始前可选**。会话一旦开始，本次会话由哪个 Agent
 * 执行就定死了，触发器进入锁定态且不可点击 —— 换 Agent 只能新开一个会话。
 *
 * 定位翻转、键盘导航、Esc / 外部点击关闭、焦点归还全部由 Radix DropdownMenu
 * 负责；展示数据全部来自 AgentInfo（manifest + 检测状态），不硬编码具体 Agent。
 */

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Bot, Check, Lock, AlertCircle } from "lucide-react";
import { SELECTOR_MENU_CLASS, SelectorChevron } from "../ui/SelectorMenu";
import { ToolbarChip } from "../ui/ToolbarChip";
import { cn } from "../../lib/cn";
import { requestComposerFocus } from "../../lib/chat-events";
import { agentTone } from "../../lib/utils";
import type { AgentInfo } from "@shared/contracts/agent";
import { useT } from "../../i18n";

export function AgentSelector({
  agents,
  agentId,
  locked,
  onSelect,
}: {
  agents: AgentInfo[];
  /** 当前生效的 Agent id（会话进行中时为该会话实际的 Agent） */
  agentId: string;
  /** 会话已开始：锁定不可修改 */
  locked: boolean;
  onSelect: (id: string) => void;
}) {
  const t = useT();
  const selected = agents.find((a) => a.id === agentId);
  /** 标识色由 manifest 的 tone 决定，选择器只负责套用 */
  const selectedTone = agentTone(agents, agentId);

  /** 副标题：版本 / 就绪 / 未检测 */
  const subtitle = (agent: AgentInfo): string =>
    agent.status.version
      ? `v${agent.status.version}`
      : agent.status.installed
        ? t("chat.agentSelector.ready")
        : t("chat.agentSelector.notDetected");

  const label =
    agents.length === 0
      ? t("chat.agentSelector.detecting")
      : (selected?.displayName ?? t("chat.agentSelector.selectAgent"));

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <ToolbarChip
          disabled={locked}
          title={
            locked
              ? t("chat.agentSelector.lockedTitle")
              : t("chat.agentSelector.chooseTitle")
          }
          className={locked ? "cursor-default opacity-70" : undefined}
          leading={<Bot className={`h-icon-sm w-icon-sm shrink-0 ${selectedTone.fg}`} />}
          label={label}
          trailing={
            locked ? (
              <Lock className="h-icon-xs w-icon-xs shrink-0 text-text-muted" />
            ) : (
              <SelectorChevron />
            )
          }
        />
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side="top"
          align="end"
          sideOffset={8}
          collisionPadding={8}
          className={cn(SELECTOR_MENU_CLASS, "w-64")}
        >
          <DropdownMenu.Label className="px-2.5 pb-1.5 pt-1 ui-type-sub text-text-muted">
            {t("chat.agentSelector.menuHint")}
          </DropdownMenu.Label>
          {agents.length === 0 && (
            <div className="px-3 py-3 ui-type-note text-text-muted">
              {t("chat.agentSelector.empty")}
            </div>
          )}
          <DropdownMenu.RadioGroup
            value={agentId}
            onValueChange={(id) => {
              onSelect(id);
              // 选完 Agent 回到输入框，不用再点一次
              requestComposerFocus();
            }}
          >
            {agents.map((agent) => {
              const active = agent.id === agentId;
              const tone = agentTone(agents, agent.id);
              return (
                <DropdownMenu.RadioItem
                  key={agent.id}
                  value={agent.id}
                  disabled={!agent.status.installed}
                  title={
                    agent.status.installed
                      ? t("chat.agentSelector.chooseTitle")
                      : t("chat.agentSelector.notInstalled")
                  }
                  className={`relative flex w-full cursor-pointer select-none items-center gap-2 rounded-md px-2.5 py-2 text-left outline-none transition-colors data-[disabled]:cursor-not-allowed data-[disabled]:opacity-55 data-[highlighted]:bg-surface-hover ${
                    active ? "bg-surface-active" : ""
                  }`}
                >
                  <span
                    className={`flex size-avatar shrink-0 items-center justify-center rounded-md ${tone.soft} ${tone.fg}`}
                  >
                    <Bot className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate ui-type-body font-medium text-text">
                      {agent.displayName}
                    </span>
                    <span className="flex items-center gap-1.5 ui-type-sub text-text-muted">
                      {agent.status.installed ? (
                        subtitle(agent)
                      ) : (
                        <span className="inline-flex items-center gap-1 text-error">
                          <AlertCircle className="h-3 w-3" />
                          {t("chat.agentSelector.notInstalled")}
                        </span>
                      )}
                    </span>
                  </span>
                  {active && <Check className="h-4 w-4 shrink-0 text-accent" />}
                </DropdownMenu.RadioItem>
              );
            })}
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <div className="px-2.5 pt-0.5 ui-type-sub text-text-muted">
            {t("chat.agentSelector.configHint")}
          </div>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
