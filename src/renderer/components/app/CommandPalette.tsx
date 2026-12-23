/**
 * 全局命令面板（Ctrl/Cmd + K）
 *
 * 提供跨页面的快速跳转与高频动作入口，减少在侧栏 14 个入口里逐个找：
 * - 输入过滤页面 / 动作（cmdk 模糊匹配）；
 * - ↑↓ 选择，Enter 执行，Esc 关闭；
 * - 点击也执行。
 *
 * 键盘导航、过滤、高亮滚动由 cmdk Command 负责，外层使用统一的 Modal。
 */

import { useEffect, useMemo, useState } from "react";
import { Command } from "cmdk";
import {
  AlarmClock,
  Bot,
  Brain,
  ChartNoAxesCombined,
  FolderKanban,
  Library,
  ListTodo,
  MessageSquare,
  MessagesSquare,
  MessageSquareText,
  Network,
  Plug,
  Plus,
  Settings,
  Sparkles,
  Users,
  Waypoints,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { useChatStore } from "../../stores/chat";
import { useFileViewerStore } from "../../stores/fileViewer";
import { startNewSession } from "../../hooks/useStartNewSession";
import { requestComposerFocus } from "../../lib/chat-events";
import { useT } from "../../i18n";
import type { TranslationKey } from "@shared/i18n";
import { Modal } from "../ui/Modal";
import { SearchField } from "../ui/SearchInput";

interface CommandItem {
  id: string;
  label: string;
  hint: string;
  Icon: LucideIcon;
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const t = useT();
  const setViewMode = useChatStore((s) => s.setViewMode);
  const setShowSettings = useChatStore((s) => s.setShowSettings);

  const items = useMemo<CommandItem[]>(() => {
    const go = (mode: Parameters<typeof setViewMode>[0]) => () => {
      onClose();
      void (async () => {
        await setViewMode(mode);
        // 跳到会话 / 群聊页后焦点直接落到输入框，省去再点一次
        if (mode !== "chat" && mode !== "groups") return;
        if (useChatStore.getState().viewMode !== mode) return;
        // 文件 / 终端标签会盖住输入框，跳回会话时一并切回「对话」标签
        useFileViewerStore.getState().activateTab(null);
        requestComposerFocus();
      })();
    };
    const nav: Array<
      [
        TranslationKey,
        TranslationKey,
        LucideIcon,
        Parameters<typeof setViewMode>[0],
      ]
    > = [
      [
        "shell.commandPalette.nav.chat.label",
        "shell.commandPalette.nav.chat.hint",
        MessageSquare,
        "chat",
      ],
      [
        "shell.commandPalette.nav.groups.label",
        "shell.commandPalette.nav.groups.hint",
        MessagesSquare,
        "groups",
      ],
      [
        "shell.commandPalette.nav.organization.label",
        "shell.commandPalette.nav.organization.hint",
        Network,
        "organization",
      ],
      [
        "shell.commandPalette.nav.workspaces.label",
        "shell.commandPalette.nav.workspaces.hint",
        FolderKanban,
        "workspaces",
      ],
      [
        "shell.commandPalette.nav.todos.label",
        "shell.commandPalette.nav.todos.hint",
        ListTodo,
        "todos",
      ],
      [
        "shell.commandPalette.nav.workflow.label",
        "shell.commandPalette.nav.workflow.hint",
        Waypoints,
        "workflow",
      ],
      [
        "shell.commandPalette.nav.triggers.label",
        "shell.commandPalette.nav.triggers.hint",
        AlarmClock,
        "triggers",
      ],
      [
        "shell.commandPalette.nav.automation.label",
        "shell.commandPalette.nav.automation.hint",
        Workflow,
        "automation",
      ],
      [
        "shell.commandPalette.nav.mcp.label",
        "shell.commandPalette.nav.mcp.hint",
        Plug,
        "mcp",
      ],
      [
        "shell.commandPalette.nav.skills.label",
        "shell.commandPalette.nav.skills.hint",
        Sparkles,
        "skills",
      ],
      [
        "shell.commandPalette.nav.prompts.label",
        "shell.commandPalette.nav.prompts.hint",
        MessageSquareText,
        "prompts",
      ],
      [
        "shell.commandPalette.nav.knowledge.label",
        "shell.commandPalette.nav.knowledge.hint",
        Library,
        "knowledge",
      ],
      [
        "shell.commandPalette.nav.employees.label",
        "shell.commandPalette.nav.employees.hint",
        Users,
        "employees",
      ],
      [
        "shell.commandPalette.nav.memory.label",
        "shell.commandPalette.nav.memory.hint",
        Brain,
        "memory",
      ],
      [
        "shell.commandPalette.nav.usage.label",
        "shell.commandPalette.nav.usage.hint",
        ChartNoAxesCombined,
        "usage",
      ],
      [
        "shell.commandPalette.nav.agents.label",
        "shell.commandPalette.nav.agents.hint",
        Bot,
        "agents",
      ],
    ];
    return [
      {
        id: "action:new-session",
        label: t("shell.commandPalette.newSession.label"),
        hint: t("shell.commandPalette.newSession.hint"),
        Icon: Plus,
        run: () => {
          onClose();
          void (async () => {
            // 先过站内未保存确认再改动会话状态：取消时不应留下半截状态
            await setViewMode("chat");
            if (useChatStore.getState().viewMode !== "chat") return;
            await startNewSession(t);
          })();
        },
      },
      {
        id: "action:settings",
        label: t("shell.commandPalette.openSettings.label"),
        hint: t("shell.commandPalette.openSettings.hint"),
        Icon: Settings,
        run: () => {
          onClose();
          setShowSettings(true);
        },
      },
      ...nav.map(([labelKey, hintKey, Icon, mode]) => ({
        id: `nav:${mode}`,
        label: t(labelKey),
        hint: t(hintKey),
        Icon,
        run: go(mode),
      })),
    ];
  }, [onClose, setShowSettings, setViewMode, t]);

  // 打开时重置搜索词
  useEffect(() => {
    if (open) setQuery("");
  }, [open]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      widthClass="w-[var(--c-layout-dialog-md,520px)] max-w-[92vw]"
      ariaLabel={t("shell.commandPalette.ariaLabel")}
    >
      <Command
        label={t("shell.commandPalette.ariaLabel")}
        className="flex flex-col overflow-hidden"
      >
        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
          <SearchField widthClass="min-w-0 flex-1">
            <Command.Input
              autoFocus
              value={query}
              onValueChange={setQuery}
              aria-label={t("shell.commandPalette.searchLabel")}
              placeholder={t("shell.commandPalette.searchPlaceholder")}
              className="min-w-0 flex-1 bg-transparent ui-type-note outline-none placeholder:text-placeholder"
            />
          </SearchField>
          <kbd className="shrink-0 rounded border border-border bg-surface-2 px-1.5 py-0.5 ui-type-code-sm text-text-muted">
            Esc
          </kbd>
        </div>

        <Command.List
          label={t("shell.commandPalette.listLabel")}
          className="max-h-[var(--c-layout-dropdown-max-h,320px)] overflow-y-auto p-1.5"
        >
          <Command.Empty className="px-3 py-6 text-center ui-type-note text-text-muted">
            {t("shell.commandPalette.empty")}
          </Command.Empty>
          {items.map((item) => (
            <Command.Item
              key={item.id}
              value={item.label}
              keywords={[item.hint]}
              onSelect={() => item.run()}
              className="ui-hover-surface group/item flex w-full cursor-pointer select-none items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-text-secondary outline-none transition-colors data-[selected=true]:bg-selected data-[selected=true]:text-text"
            >
              <item.Icon className="h-4 w-4 shrink-0 text-text-muted group-data-[selected=true]/item:text-accent" />
              <span className="min-w-0 flex-1 truncate ui-type-item">
                {item.label}
              </span>
              <span className="min-w-0 shrink-0 truncate ui-type-sub text-text-muted">
                {item.hint}
              </span>
            </Command.Item>
          ))}
        </Command.List>
      </Command>
    </Modal>
  );
}
