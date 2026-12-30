/**
 * 权限模式选择器 — 输入框旁的紧凑下拉（Radix DropdownMenu）
 *
 * 权限是「本次任务怎么跑」的运行参数，放在提问处随手切换最顺手。
 * 定位、键盘、Esc、外部点击关闭、焦点归还全部由 Radix DropdownMenu 负责。
 *
 * 语义：
 *   - 已开会话：写会话记录，下一轮运行生效（不影响正在跑的进程）；
 *   - 新会话：只记在草稿里，首条消息创建会话时一并落库；
 *   - Agent 配置里的默认值只决定新会话的初始档位。
 */

import { DropdownMenu } from "radix-ui";
import { useMemo } from "react";
import {
  ShieldAlert,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import {
  DEFAULT_PERMISSION_MODE,
  getPermissionModeOptions,
} from "@shared/permission";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
import { useT } from "../../i18n";
import { useChatStore } from "../../stores/chat";
import { toast } from "../../stores/toast";
import { confirmDialog } from "../../stores/confirm";
import { errorMessage } from "@shared/error";
import {
  SELECTOR_ITEM_CLASS,
  SELECTOR_MENU_CLASS,
  SelectorChevron,
  SelectorMenuHeader,
} from "../ui/SelectorMenu";
import { ToolbarChip } from "../ui/ToolbarChip";
import { cn } from "../../lib/cn";
import { requestComposerFocus } from "../../lib/chat-events";

/** 高风险的档位用警示色，其余保持中性，避免工具栏过于花哨 */
function modeIcon(value: string): LucideIcon {
  return value === "bypassPermissions" ? ShieldAlert : ShieldCheck;
}

function modeTone(value: string): string {
  return value === "bypassPermissions" ? "text-error" : "text-text-muted";
}

export function PermissionSelector() {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const permissionModeOptions = useMemo(
    () => getPermissionModeOptions(locale),
    [locale],
  );
  const currentSessionId = useChatStore((s) => s.currentSessionId);
  const sessions = useChatStore((s) => s.sessions);
  const draftMode = useChatStore((s) => s.selectedPermissionMode);
  const setPermissionMode = useChatStore((s) => s.setPermissionMode);
  const streaming = useChatStore((s) =>
    s.currentSessionId ? !!s.streamingBySession[s.currentSessionId] : false,
  );

  const session = currentSessionId
    ? sessions.find((item) => item.id === currentSessionId)
    : undefined;
  const value = currentSessionId
    ? (session?.permissionMode ?? DEFAULT_PERMISSION_MODE)
    : draftMode;

  /** 配置文件里可能是未来档位 / 自定义值：补进候选项，避免下拉显示为空 */
  const options = permissionModeOptions.some((item) => item.value === value)
    ? permissionModeOptions
    : [
        {
          value,
          label: t("chat.permission.customLabel"),
          description: t("chat.permission.customDescription"),
        },
        ...permissionModeOptions,
      ];
  const selected = options.find((item) => item.value === value);
  const Icon = modeIcon(value);

  const activate = async (next: string) => {
    if (next !== value) {
      // 跳过全部检查属于高风险档位：切换前明确确认一次，避免误选
      if (next === "bypassPermissions") {
        const confirmed = await confirmDialog({
          title: t("chat.permission.bypassConfirmTitle"),
          message: t("chat.permission.bypassConfirmMessage"),
          confirmLabel: t("chat.permission.bypassConfirmLabel"),
          tone: "danger",
        });
        if (!confirmed) {
          requestComposerFocus();
          return;
        }
      }
      try {
        await setPermissionMode(next);
      } catch (err) {
        toast.error(errorMessage(err));
      }
    }
    // 选完权限回到输入框：菜单关闭时焦点不应停在触发器上
    requestComposerFocus();
  };

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <ToolbarChip
          title={
            streaming
              ? t("chat.permission.runningSwitchHint")
              : t("chat.permission.currentTitle", {
                  label: selected?.label ?? value,
                  description: selected?.description ?? "",
                })
          }
          leading={
            <Icon
              className={`h-icon-sm w-icon-sm shrink-0 ${
                value === "bypassPermissions" ? "text-error" : "text-text-muted"
              }`}
            />
          }
          label={selected?.label ?? value}
          labelClassName={
            value === "bypassPermissions" ? "text-error" : "text-text"
          }
          trailing={<SelectorChevron />}
        />
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side="top"
          align="start"
          sideOffset={8}
          collisionPadding={8}
          className={cn(SELECTOR_MENU_CLASS, "w-dropdown")}
        >
          <DropdownMenu.Label asChild>
            <SelectorMenuHeader
              title={
                streaming
                  ? t("chat.selector.runningSwitchHint")
                  : currentSessionId
                    ? t("chat.permission.sessionModeHeader")
                    : t("chat.permission.newSessionModeHeader")
              }
              hint={t("chat.selector.navHint")}
            />
          </DropdownMenu.Label>

          <DropdownMenu.RadioGroup
            value={value}
            onValueChange={(next) => void activate(next)}
          >
            {options.map((option) => {
              const active = option.value === value;
              const OptionIcon = modeIcon(option.value);
              return (
                <DropdownMenu.RadioItem
                  key={option.value}
                  value={option.value}
                  title={option.description}
                  className={cn(
                    SELECTOR_ITEM_CLASS,
                    "data-[highlighted]:bg-surface-hover data-[highlighted]:text-text data-[state=checked]:bg-selected data-[state=checked]:text-text",
                  )}
                >
                  <OptionIcon
                    className={`h-3.5 w-3.5 shrink-0 ${modeTone(option.value)}`}
                  />
                  <span
                    className={`w-[7.6rem] shrink-0 truncate ui-type-note font-medium ${
                      active
                        ? option.value === "bypassPermissions"
                          ? "text-error"
                          : "text-accent"
                        : option.value === "bypassPermissions"
                          ? "text-error"
                          : ""
                    }`}
                  >
                    {option.label}
                  </span>
                  <span className="min-w-0 flex-1 truncate ui-type-sub text-text-muted">
                    {option.description}
                  </span>
                </DropdownMenu.RadioItem>
              );
            })}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
