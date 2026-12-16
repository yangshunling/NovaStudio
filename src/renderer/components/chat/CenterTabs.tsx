/**
 * 中间区域标签栏：对话 + 已打开文件 + 终端
 *
 * activeTabId 为 null 时显示对话；非 null 时可以是文件标签或终端标签的 id。
 * 终端由 stores/terminal.ts 管理，关闭时直接销毁对应 PTY。
 *
 * 标签管理按浏览器习惯：
 * - 右键：关闭 / 关闭其他 / 关闭左侧 / 关闭右侧 / 全部关闭
 * - 中键：直接关闭当前标签
 */

import { useState, useSyncExternalStore, type MouseEvent as ReactMouseEvent } from "react";
import {
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Pencil,
  Plus,
  SquareTerminal,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { useFileViewerStore } from "../../stores/fileViewer";
import { useTerminalStore } from "../../stores/terminal";
import { FileTypeIcon } from "../ui/FileTypeIcon";
import { Tooltip } from "../ui/Tooltip";
import { MENU_WIDTH, MenuItem, MenuPanel, MenuSeparator } from "../ui/Menu";
import { useContextMenu } from "../../hooks/useContextMenu";
import { useT } from "../../i18n";
import { confirmDialog } from "../../stores/confirm";
import {
  confirmDiscardFileChanges,
  getFileDirtyVersion,
  isFileTabDirty,
  subscribeFileDirty,
} from "../../lib/file-dirty";

/** 右键菜单高度：3 项 + 2 条分隔线，留一点余量用于视口收拢 */
const TAB_MENU_HEIGHT = 224;

export function CenterTabs() {
  const t = useT();
  const tabs = useFileViewerStore((s) => s.tabs);
  const activeTabId = useFileViewerStore((s) => s.activeTabId);
  const activateTab = useFileViewerStore((s) => s.activateTab);
  const closeFileTabs = useFileViewerStore((s) => s.closeTabs);
  const terminals = useTerminalStore((s) => s.terminals);
  const closeTerminals = useTerminalStore((s) => s.closeMany);
  const renameTerminal = useTerminalStore((s) => s.rename);
  const openTerminal = useTerminalStore((s) => s.open);
  /** 订阅文件脏状态：标签上的未保存圆点随之更新 */
  useSyncExternalStore(subscribeFileDirty, getFileDirtyVersion);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  const startRename = (id: string, name: string) => {
    setRenamingId(id);
    setRenameValue(name);
  };
  const commitRename = () => {
    if (renamingId) renameTerminal(renamingId, renameValue);
    setRenamingId(null);
  };

  /** 新建终端：沿用当前 / 最近终端的目录，生成不重名的标签名 */
  const newTerminal = () => {
    const base =
      terminals.find((tab) => tab.id === activeTabId) ??
      terminals[terminals.length - 1];
    const used = new Set(terminals.map((tab) => tab.name));
    let index = terminals.length + 1;
    let name = t("chat.tabs.terminalName", { index });
    while (used.has(name)) {
      index += 1;
      name = t("chat.tabs.terminalName", { index });
    }
    const id = openTerminal({
      workspaceId: base?.workspaceId ?? null,
      cwd: base?.cwd ?? "",
      name,
      forceNew: true,
    });
    activateTab(id);
  };

  const {
    menu,
    closing: menuClosing,
    openAt: showMenu,
    close: closeMenu,
    ref: menuRef,
  } = useContextMenu<string>(MENU_WIDTH, TAB_MENU_HEIGHT);

  if (tabs.length === 0 && terminals.length === 0) return null;

  /** 标签栏的展示顺序：文件在前、终端在后；关闭左侧 / 右侧按这个顺序计算 */
  const allTabs = [
    ...tabs.map((tab) => ({ id: tab.id, kind: "file" as const })),
    ...terminals.map((tab) => ({ id: tab.id, kind: "terminal" as const })),
  ];

  /** 切换中心标签（对话 / 文件 / 终端）前确认：活动文件可能有未保存草稿 */
  const requestActivate = async (id: string | null) => {
    if (id === activeTabId) return;
    if (activeTabId && !(await confirmDiscardFileChanges([activeTabId]))) return;
    activateTab(id);
  };

  /**
   * 批量关闭并挑一个后继标签。
   *
   * 活动标签被关掉时，优先选它右侧最近的一个，其次左侧 —— 与浏览器一致；
   * forcedActive 用于「关闭其他」：保留下来的标签应当直接成为活动标签。
   */
  const closeIds = async (ids: Set<string>, forcedActive?: string | null) => {
    if (ids.size === 0) return;
    const fileIds = tabs.filter((tab) => ids.has(tab.id)).map((tab) => tab.id);
    const terminalIds = terminals
      .filter((tab) => ids.has(tab.id))
      .map((tab) => tab.id);
    if (fileIds.length === 0 && terminalIds.length === 0) return;

    // 文件标签里可能有编辑中未保存的草稿
    if (
      fileIds.length > 0 &&
      !(await confirmDiscardFileChanges(fileIds))
    ) {
      return;
    }

    // 终端由 PTY 承载，关闭仍在运行的终端会终止命令：必须二次确认；
    // 已经退出的终端直接关闭，不再用「正在运行」的文案打扰用户。
    if (terminalIds.length > 0) {
      const running = terminals.filter(
        (tab) => terminalIds.includes(tab.id) && (tab.exited ?? null) === null,
      );
      if (running.length > 0) {
        const ok = await confirmDialog({
          title:
            running.length === 1
              ? t("chat.tabs.closeTerminalTitleSingle")
              : t("chat.tabs.closeTerminalTitleMany", {
                  count: running.length,
                }),
          message: t("chat.tabs.closeTerminalMessage"),
          confirmLabel: t("chat.tabs.closeTerminalConfirm"),
          tone: "danger",
        });
        if (!ok) return;
      }
    }

    let nextActive = activeTabId;
    if (activeTabId && ids.has(activeTabId)) {
      const index = allTabs.findIndex((tab) => tab.id === activeTabId);
      const after = allTabs
        .slice(index + 1)
        .find((tab) => !ids.has(tab.id));
      const before = [...allTabs.slice(0, index)]
        .reverse()
        .find((tab) => !ids.has(tab.id));
      nextActive = after?.id ?? before?.id ?? null;
    }

    closeFileTabs(fileIds);
    closeTerminals(terminalIds);

    if (forcedActive !== undefined) activateTab(forcedActive);
    else if (nextActive !== activeTabId) activateTab(nextActive);
  };

  const closeOne = (id: string) => void closeIds(new Set([id]));

  const openMenu = (event: ReactMouseEvent, id: string) => {
    showMenu(id, event);
  };

  const tabHandlers = (id: string) => ({
    onContextMenu: (event: ReactMouseEvent) => openMenu(event, id),
    // 中键按下时阻止 Chromium 的自动滚动，抬起后再关闭标签
    onMouseDown: (event: ReactMouseEvent) => {
      if (event.button === 1) event.preventDefault();
    },
    onAuxClick: (event: ReactMouseEvent) => {
      if (event.button === 1) {
        event.preventDefault();
        closeOne(id);
      }
    },
  });

  const chipClass = (active: boolean) =>
    `flex h-7 shrink-0 items-center gap-1.5 rounded-sm px-2.5 ui-type-note transition-colors ${
      active
        ? "bg-surface-active text-text"
        : "text-text-secondary hover:bg-surface-hover hover:text-text"
    }`;

  const tabClass = (active: boolean) =>
    `group flex h-7 max-w-52 min-w-0 shrink-0 items-center rounded-sm transition-colors ${
      active
        ? "bg-surface-active text-text"
        : "text-text-secondary hover:bg-surface-hover hover:text-text"
    }`;

  const closeButtonClass =
    "mr-1 rounded-sm p-0.5 text-text-muted opacity-0 transition-opacity hover:bg-surface-hover hover:text-text group-hover:opacity-100 group-focus-within:opacity-100";

  const menuIndex = menu
    ? allTabs.findIndex((tab) => tab.id === menu.value)
    : -1;

  return (
    <div className="ui-glass relative z-20 flex h-10 shrink-0 items-center gap-1 border-b border-border px-2">
      <button
        type="button"
        onClick={() => void requestActivate(null)}
        className={chipClass(activeTabId === null)}
      >
        <MessageSquare className="h-3.5 w-3.5" />
        {t("chat.tabs.chat")}
      </button>

      <div className="mx-1 h-4 w-px shrink-0 bg-border" />

      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
        {tabs.map((tab) => {
          const active = activeTabId === tab.id;
          return (
            <div
              key={tab.id}
              className={tabClass(active)}
              {...tabHandlers(tab.id)}
            >
              <Tooltip content={tab.relativePath}>
                <button
                  type="button"
                  onClick={() => void requestActivate(tab.id)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 px-2 text-left"
                >
                  <FileTypeIcon name={tab.name} size={14} />
                  <span className="truncate ui-type-note">{tab.name}</span>
                  {isFileTabDirty(tab.id) && (
                    <span
                      aria-label={t("chat.tabs.unsaved")}
                      title={t("chat.tabs.unsavedTitle")}
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
                    />
                  )}
                </button>
              </Tooltip>
              <Tooltip content={t("chat.tabs.closeTabNamed", { name: tab.name })}>
                <button
                  type="button"
                  onClick={() => closeOne(tab.id)}
                  aria-label={t("chat.tabs.closeTabNamed", { name: tab.name })}
                  className={closeButtonClass}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </Tooltip>
            </div>
          );
        })}

        {terminals.map((tab) => {
          const active = activeTabId === tab.id;
          const exited = tab.exited ?? null;
          const renaming = renamingId === tab.id;
          return (
            <div
              key={tab.id}
              className={tabClass(active)}
              {...tabHandlers(tab.id)}
            >
              {renaming ? (
                <input
                  autoFocus
                  value={renameValue}
                  onChange={(event) => setRenameValue(event.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      commitRename();
                    } else if (event.key === "Escape") {
                      event.preventDefault();
                      setRenamingId(null);
                    }
                  }}
                  aria-label={t("chat.tabs.renameTerminal")}
                  className="h-5 w-28 min-w-0 rounded-sm border border-border bg-input-bg px-1.5 ui-type-note text-text outline-none focus:border-accent/60"
                />
              ) : (
                <Tooltip content={`${tab.name} · ${tab.cwd}`}>
                  <button
                    type="button"
                    onClick={() => void requestActivate(tab.id)}
                    onDoubleClick={() => startRename(tab.id, tab.name)}
                    className="flex min-w-0 flex-1 items-center gap-1.5 px-2 text-left"
                  >
                    <SquareTerminal className="h-3.5 w-3.5 shrink-0" />
                    <span
                      aria-label={
                        exited !== null
                          ? t("chat.tabs.exited")
                          : t("chat.tabs.running")
                      }
                      title={
                        exited !== null
                          ? t("chat.tabs.exitedTooltip", { code: exited })
                          : t("chat.tabs.runningTooltip")
                      }
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        exited !== null ? "bg-text-muted" : "bg-success"
                      }`}
                    />
                    <span className="truncate ui-type-note">{tab.name}</span>
                  </button>
                </Tooltip>
              )}
              {!renaming && (
                <Tooltip content={t("chat.tabs.closeTabNamed", { name: tab.name })}>
                  <button
                    type="button"
                    onClick={() => closeOne(tab.id)}
                    aria-label={t("chat.tabs.closeTabNamed", { name: tab.name })}
                    className={closeButtonClass}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </Tooltip>
              )}
            </div>
          );
        })}
        {terminals.length > 0 && (
          <Tooltip content={t("chat.tabs.newTerminal")}>
            <button
              type="button"
              onClick={newTerminal}
              aria-label={t("chat.tabs.newTerminal")}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </Tooltip>
        )}
      </div>

      {menu && menuIndex >= 0 && (
        <MenuPanel
          x={menu.x}
          y={menu.y}
          menuRef={menuRef}
          closing={menuClosing}
        >
          {allTabs[menuIndex]?.kind === "terminal" && (
            <>
              <MenuItem
                icon={Pencil}
                label={t("chat.tabs.renameTerminal")}
                onClick={() => {
                  const target = terminals.find((tab) => tab.id === menu.value);
                  if (target) startRename(target.id, target.name);
                  closeMenu();
                }}
              />
              <MenuSeparator />
            </>
          )}
          <MenuItem
            icon={X}
            label={t("chat.tabs.close")}
            onClick={() => {
              closeOne(menu.value);
              closeMenu();
            }}
          />
          <MenuItem
            icon={XCircle}
            label={t("chat.tabs.closeOthers")}
            disabled={allTabs.length <= 1}
            onClick={() => {
              const others = allTabs
                .filter((tab) => tab.id !== menu.value)
                .map((tab) => tab.id);
              void closeIds(new Set(others), menu.value);
              closeMenu();
            }}
          />
          <MenuSeparator />
          <MenuItem
            icon={ChevronLeft}
            label={t("chat.tabs.closeLeft")}
            disabled={menuIndex === 0}
            onClick={() => {
              void closeIds(
                new Set(allTabs.slice(0, menuIndex).map((tab) => tab.id)),
              );
              closeMenu();
            }}
          />
          <MenuItem
            icon={ChevronRight}
            label={t("chat.tabs.closeRight")}
            disabled={menuIndex === allTabs.length - 1}
            onClick={() => {
              void closeIds(
                new Set(allTabs.slice(menuIndex + 1).map((tab) => tab.id)),
              );
              closeMenu();
            }}
          />
          <MenuSeparator />
          <MenuItem
            icon={Trash2}
            label={t("chat.tabs.closeAll")}
            danger
            onClick={() => {
              void closeIds(new Set(allTabs.map((tab) => tab.id)));
              closeMenu();
            }}
          />
        </MenuPanel>
      )}
    </div>
  );
}
