/**
 * 全局命令面板（Ctrl/Cmd + K）
 *
 * 提供跨页面的快速跳转与高频动作入口，减少在侧栏 14 个入口里逐个找：
 * - 输入过滤页面 / 动作；
 * - ↑↓ 选择，Enter 执行，Esc 关闭；
 * - 点击也执行。
 *
 * 只依赖 chat store 的 setViewMode / newSession，不引入额外状态库。
 */

import { useEffect, useMemo, useRef, useState } from "react";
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
  MessageSquarePlus,
  MessageSquareText,
  Plug,
  Settings,
  Sparkles,
  Users,
  Waypoints,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { useChatStore } from "../../stores/chat";
import { startNewSession } from "../../hooks/useStartNewSession";
import { useT } from "../../i18n";
import type { TranslationKey } from "@shared/i18n";
import { Modal } from "../ui/Modal";
import { SearchInput } from "../ui/SearchInput";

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
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const t = useT();
  const setViewMode = useChatStore((s) => s.setViewMode);
  const setShowSettings = useChatStore((s) => s.setShowSettings);

  const items = useMemo<CommandItem[]>(() => {
    const go = (mode: Parameters<typeof setViewMode>[0]) => () => {
      void setViewMode(mode);
      onClose();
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
        "shell.commandPalette.nav.agents.label",
        "shell.commandPalette.nav.agents.hint",
        Bot,
        "agents",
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
    ];
    return [
      {
        id: "action:new-session",
        label: t("shell.commandPalette.newSession.label"),
        hint: t("shell.commandPalette.newSession.hint"),
        Icon: MessageSquarePlus,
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

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(keyword) ||
        item.hint.toLowerCase().includes(keyword),
    );
  }, [items, query]);

  // 打开时重置搜索并聚焦输入框
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIdx(0);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  // 高亮项始终滚动到可见区域
  useEffect(() => {
    if (!open) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-command-index="${activeIdx}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIdx, open]);

  const execute = (index: number) => {
    const item = filtered[index];
    if (!item) return;
    item.run();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      widthClass="w-[var(--c-layout-dialog-md,520px)] max-w-[92vw]"
      ariaLabel={t("shell.commandPalette.ariaLabel")}
    >
      <div className="flex flex-col overflow-hidden">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
          <SearchInput
            ref={inputRef}
            widthClass="min-w-0 flex-1"
            value={query}
            onChange={setQuery}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActiveIdx((idx) =>
                  Math.min(idx + 1, Math.max(0, filtered.length - 1)),
                );
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActiveIdx((idx) => Math.max(0, idx - 1));
              } else if (event.key === "Enter") {
                event.preventDefault();
                execute(activeIdx);
              }
            }}
            ariaLabel={t("shell.commandPalette.searchLabel")}
            placeholder={t("shell.commandPalette.searchPlaceholder")}
          />
          <kbd className="shrink-0 rounded border border-border bg-surface-2 px-1.5 py-0.5 ui-type-code-sm text-text-muted">
            Esc
          </kbd>
        </div>

        <div
          ref={listRef}
          role="listbox"
          aria-label={t("shell.commandPalette.listLabel")}
          className="max-h-[var(--c-layout-dropdown-max-h,320px)] overflow-y-auto p-1.5"
        >
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center ui-type-note text-text-muted">
              {t("shell.commandPalette.empty")}
            </p>
          ) : (
            filtered.map((item, index) => {
              const active = index === activeIdx;
              return (
                <button
                  key={item.id}
                  data-command-index={index}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => setActiveIdx(index)}
                  onClick={() => execute(index)}
                                   className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                    active
                      ? "ui-list-active text-text"
                      : "text-text-secondary hover:bg-surface-hover hover:text-text"
                  }`}
                >
                  <item.Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? "text-accent" : "text-text-muted"
                    }`}
                  />
                  <span className="min-w-0 flex-1 truncate ui-type-item">
                    {item.label}
                  </span>
                  <span className="min-w-0 shrink-0 truncate ui-type-sub text-text-muted">
                    {item.hint}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
}
