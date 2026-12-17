/**
 * 文件树渲染（两套入口共用）
 *
 * - variant="console"：工作区页「文件」标签页的树（ws-tree-* 样式，含未保存标记）
 * - variant="panel"：右侧工作区面板的树（ui-tree-row 样式，含删除占位 / 目录状态色）
 *
 * 两套入口的状态管理见 useFileTree；这里只负责行渲染、键盘导航与右键菜单。
 */

import { useMemo, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import { AtSign, ChevronRight, FolderOpen, Trash2 } from "lucide-react";
import type { FileEntry, GitStatusKind } from "@shared/types";
import { useContextMenu } from "../../../hooks/useContextMenu";
import { MENU_WIDTH, MenuItem, MenuPanel, MenuSeparator } from "../../ui/Menu";
import { FileTypeIcon } from "../../ui/FileTypeIcon";
import { FolderTypeIcon } from "../../ui/FolderTypeIcon";
import { Spinner } from "../../ui/Spinner";
import { useT } from "../../../i18n";
import { GIT_STATUS_META as CONSOLE_GIT_STATUS_META } from "../gitUi";
import {
  overlayDeletedEntries,
  type DirectoryStatus,
} from "./useFileTree";

type FileTreeVariant = "console" | "panel";

interface TreeStatusMeta {
  label: string;
  textClass: string;
  /** 面板模式行尾状态字母的配色（部分状态带浅底） */
  badge: string;
}

/** 右侧工作区面板树行的紧凑状态字母 */
const TREE_STATUS_META: Record<GitStatusKind, TreeStatusMeta> = {
  untracked: { label: "U", textClass: "text-git-added", badge: "text-git-added" },
  added: { label: "A", textClass: "text-git-added", badge: "text-git-added" },
  modified: { label: "M", textClass: "text-git-modified", badge: "text-git-modified" },
  deleted: { label: "D", textClass: "text-git-deleted", badge: "text-git-deleted" },
  renamed: { label: "R", textClass: "text-git-renamed", badge: "text-git-renamed" },
  copied: { label: "C", textClass: "text-git-copied", badge: "text-git-copied" },
  conflicted: { label: "!", textClass: "text-git-conflicted", badge: "text-git-conflicted" },
  changed: {
    label: "M",
    textClass: "text-text-secondary",
    badge: "bg-surface-hover text-text-muted",
  },
};

const CONSOLE_MENU_HEIGHT = 136;
const PANEL_MENU_HEIGHT = 168;
/** 没有「引用到输入框」时收拢高度，避免菜单浮在半空 */
const PANEL_MENU_HEIGHT_NO_REF = PANEL_MENU_HEIGHT - 36;

interface FileTreeProps {
  entries: FileEntry[];
  depth?: number;
  variant: FileTreeVariant;
  childrenByPath: Record<string, FileEntry[]>;
  expanded: Set<string>;
  loadingPaths: Set<string>;
  dirErrors: Record<string, string>;
  statusByPath: Map<string, GitStatusKind>;
  directoryStatusByPath: Map<string, DirectoryStatus>;
  /** 面板模式：叠加被 Git 标记删除、但已不在目录列表中的文件占位 */
  deletedPaths?: readonly string[];
  activePath: string | null;
  /** 工作区页文件树：未保存标记 */
  isDirty?: (relativePath: string) => boolean;
  /** 是否提供右键「引用到输入框」；没有输入框的页面传 false */
  allowReference?: boolean;
  onToggle: (entry: FileEntry) => void;
  onRetry: (entry: FileEntry) => void;
  onOpen: (entry: FileEntry) => void;
  onReference: (entry: FileEntry) => void;
  onReveal: (entry: FileEntry) => void;
  onDelete: (entry: FileEntry) => void;
}

export function FileTree({
  entries,
  depth = 0,
  ...shared
}: FileTreeProps) {
  const t = useT();
  return (
    <div
      role={depth === 0 ? "tree" : "group"}
      aria-label={depth === 0 ? t("workspaces.files.treeAria") : undefined}
      className="space-y-0.5"
    >
      {entries.map((entry) => (
        <FileTreeRow key={entry.relativePath} entry={entry} depth={depth} {...shared} />
      ))}
    </div>
  );
}

function FileTreeRow({
  entry,
  depth,
  variant,
  childrenByPath,
  expanded: expandedPaths,
  loadingPaths,
  dirErrors,
  statusByPath,
  directoryStatusByPath,
  deletedPaths,
  activePath,
  isDirty,
  allowReference = true,
  onToggle,
  onRetry,
  onOpen,
  onReference,
  onReveal,
  onDelete,
}: {
  entry: FileEntry;
  depth: number;
} & Omit<FileTreeProps, "entries" | "depth">) {
  const t = useT();
  const isConsole = variant === "console";
  const menuHeight = isConsole
    ? CONSOLE_MENU_HEIGHT
    : allowReference
      ? PANEL_MENU_HEIGHT
      : PANEL_MENU_HEIGHT_NO_REF;

  const {
    menu,
    closing: menuClosing,
    open,
    close: closeMenu,
    ref: menuRef,
  } = useContextMenu<null>(MENU_WIDTH, menuHeight);

  const openMenuAt = (x: number, y: number) => {
    open(null, x, y, menuHeight);
  };
  const handleContextMenu = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    openMenuAt(event.clientX, event.clientY);
  };
  const handleMenuKey = (event: ReactKeyboardEvent) => {
    if (
      event.key !== "ContextMenu" &&
      !(event.shiftKey && event.key === "F10")
    ) {
      return;
    }
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    openMenuAt(rect.right - MENU_WIDTH, rect.bottom + 4);
  };
  /** 树键盘导航：方向键上下移动、左右折叠展开、Home / End 到首尾 */
  const handleTreeKey = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    handleMenuKey(event);
    if (event.defaultPrevented) return;
    const key = event.key;
    const row = event.currentTarget;
    const tree = row.closest('[role="tree"]');
    if (key === "ArrowDown" || key === "ArrowUp" || key === "Home" || key === "End") {
      if (!tree) return;
      const items = Array.from(
        tree.querySelectorAll<HTMLButtonElement>('[role="treeitem"]'),
      );
      const index = items.indexOf(row);
      if (index < 0) return;
      event.preventDefault();
      const next =
        key === "Home"
          ? 0
          : key === "End"
            ? items.length - 1
            : Math.min(
                items.length - 1,
                Math.max(0, index + (key === "ArrowDown" ? 1 : -1)),
              );
      items[next]?.focus();
      return;
    }
    if (key === "ArrowRight" && entry.isDirectory && !expandedPaths.has(entry.relativePath)) {
      event.preventDefault();
      onToggle(entry);
    } else if (key === "ArrowLeft" && entry.isDirectory && expandedPaths.has(entry.relativePath)) {
      event.preventDefault();
      onToggle(entry);
    }
  };

  const expanded = expandedPaths.has(entry.relativePath);
  const loading = loadingPaths.has(entry.relativePath);
  const children = useMemo(
    () =>
      overlayDeletedEntries(
        childrenByPath[entry.relativePath] ?? [],
        entry.relativePath,
        deletedPaths ?? [],
      ),
    [childrenByPath, deletedPaths, entry.relativePath],
  );
  const status = statusByPath.get(entry.relativePath);
  const directoryStatus = entry.isDirectory
    ? directoryStatusByPath.get(entry.relativePath)
    : undefined;
  const active = !entry.isDirectory && activePath === entry.relativePath;
  const dirty = !entry.isDirectory && isDirty ? isDirty(entry.relativePath) : false;
  const dirError = entry.isDirectory ? dirErrors[entry.relativePath] : undefined;

  const menuPanel = menu && (
    <MenuPanel x={menu.x} y={menu.y} menuRef={menuRef} closing={menuClosing}>
      {(isConsole || allowReference) && (
        <MenuItem
          icon={AtSign}
          label={t("workspaces.files.referenceToInput")}
          onClick={() => {
            closeMenu();
            onReference(entry);
          }}
        />
      )}
      <MenuItem
        icon={FolderOpen}
        label={t("workspaces.files.revealInFolder")}
        disabled={status === "deleted"}
        onClick={() => {
          closeMenu();
          onReveal(entry);
        }}
      />
      <MenuSeparator />
      <MenuItem
        icon={Trash2}
        label={
          entry.isDirectory
            ? t("workspaces.files.deleteFolder")
            : t("workspaces.files.deleteFile")
        }
        danger
        disabled={status === "deleted"}
        onClick={() => {
          closeMenu();
          onDelete(entry);
        }}
      />
    </MenuPanel>
  );

  const errorRow = dirError && (
    <div
      className="flex items-center gap-1.5 py-1 pr-1.5 ui-type-sub text-error"
      style={{ paddingLeft: (isConsole ? 24 : 30) + depth * (isConsole ? 14 : 12) }}
    >
      <span className="min-w-0 flex-1 truncate" title={dirError}>
        {t("workspaces.files.readFailed", { error: dirError })}
      </span>
      <button
        type="button"
        onClick={() => onRetry(entry)}
        className="shrink-0 underline underline-offset-2"
      >
        {t("common.retry")}
      </button>
    </div>
  );

  const childTree = entry.isDirectory && expanded && (
    <FileTree
      variant={variant}
      entries={children}
      depth={depth + 1}
      childrenByPath={childrenByPath}
      expanded={expandedPaths}
      loadingPaths={loadingPaths}
      dirErrors={dirErrors}
      statusByPath={statusByPath}
      directoryStatusByPath={directoryStatusByPath}
      deletedPaths={deletedPaths}
      activePath={activePath}
      isDirty={isDirty}
      allowReference={allowReference}
      onToggle={onToggle}
      onRetry={onRetry}
      onOpen={onOpen}
      onReference={onReference}
      onReveal={onReveal}
      onDelete={onDelete}
    />
  );

  if (isConsole) {
    if (entry.isDirectory) {
      return (
        <div>
          <button
            type="button"
            role="treeitem"
            aria-expanded={expanded}
            onClick={() => onToggle(entry)}
            onContextMenu={handleContextMenu}
            onKeyDown={handleTreeKey}
            title={entry.relativePath}
            className="ws-tree-row"
            style={{ paddingLeft: 8 + depth * 14 }}
          >
            <ChevronRight
              className={`h-3.5 w-3.5 shrink-0 text-text-muted transition-transform ${
                expanded ? "rotate-90" : ""
              }`}
            />
            <FolderTypeIcon open={expanded} />
            <span className="ws-tree-name">{entry.name}</span>
            {directoryStatus && directoryStatus.count > 0 && (
              <span
                title={t("workspaces.files.dirChangeCount", {
                  count: directoryStatus.count,
                })}
                className="ws-counter"
                data-tone="warning"
              >
                {directoryStatus.count}
              </span>
            )}
            {loading && (
              <Spinner className="h-3.5 w-3.5 shrink-0 text-text-muted" />
            )}
          </button>
          {errorRow}
          {childTree}
          {menuPanel}
        </div>
      );
    }

    const statusMeta = status ? CONSOLE_GIT_STATUS_META[status] : null;
    return (
      <>
        <button
          type="button"
          role="treeitem"
          aria-current={active ? "true" : undefined}
          disabled={status === "deleted"}
          onClick={() => onOpen(entry)}
          onContextMenu={handleContextMenu}
          onKeyDown={handleTreeKey}
          title={entry.relativePath}
          className={`ws-tree-row ${active ? "ui-row-active text-text" : ""}`}
          style={{ paddingLeft: 30 + depth * 14 }}
        >
          <FileTypeIcon name={entry.name} toneClassName={statusMeta?.textClass} />
          <span className="ws-tree-name">{entry.name}</span>
          {dirty && (
            <span
              aria-label={t("workspaces.files.unsaved")}
              title={t("workspaces.files.unsavedTitle")}
              className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
            />
          )}
          {statusMeta && (
            <span
              title={t(statusMeta.textKey)}
              className="ws-status"
              data-status={status ?? "changed"}
            >
              {statusMeta.label}
            </span>
          )}
        </button>
        {menuPanel}
      </>
    );
  }

  /*
   * 树行与变更行共用同一套几何：
   * 6px 起始内边距 + 14px 展开槽 + 16px 图标，目录与文件图标始终对齐；
   * 每层缩进 12px，窄栏里深层目录也不会把文件名挤没。
   */
  const rowClass =
    "ui-cv-row ui-tree-row relative flex h-control-sm w-full items-center gap-1.5 rounded-md pr-1.5 text-left ui-type-body transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent/40";

  return (
    <div>
      {entry.isDirectory ? (
        <button
          type="button"
          role="treeitem"
          aria-expanded={expanded}
          onClick={() => onToggle(entry)}
          onContextMenu={handleContextMenu}
          onKeyDown={handleTreeKey}
          title={entry.relativePath}
          className={`${rowClass} ${
            expanded ? "text-text" : "text-text-secondary"
          } hover:bg-surface-hover hover:text-text`}
          style={{ paddingLeft: 6 + depth * 12 }}
        >
          <ChevronRight
            className={`h-3.5 w-3.5 shrink-0 text-text-muted transition-transform duration-150 ${
              expanded ? "rotate-90" : ""
            }`}
          />
          <FolderTypeIcon open={expanded} />
          <span className="min-w-0 flex-1 truncate">{entry.name}</span>
          {directoryStatus && (
            <span
              title={t("workspaces.files.dirChangeCount", {
                count: directoryStatus.count,
              })}
              className={`shrink-0 ui-type-sub tabular-nums leading-4 ${
                TREE_STATUS_META[directoryStatus.status].textClass
              }`}
            >
              {directoryStatus.count}
            </span>
          )}
          {loading && <Spinner className="h-3.5 w-3.5 shrink-0 text-text-muted" />}
        </button>
      ) : (
        <button
          type="button"
          role="treeitem"
          aria-current={active ? "true" : undefined}
          disabled={status === "deleted"}
          onClick={() => onOpen(entry)}
          onContextMenu={handleContextMenu}
          onKeyDown={handleTreeKey}
          title={entry.relativePath}
          className={`${rowClass} ${
            active
              ? "ui-row-active text-text"
              : status === "deleted"
                ? "cursor-not-allowed text-text-muted"
                : "text-text-secondary hover:bg-surface-hover hover:text-text"
          }`}
          style={{ paddingLeft: 6 + depth * 12 }}
        >
          {active && (
            <span
              aria-hidden
              className="ui-row-rail absolute left-0 top-1/2 h-4 w-indicator -translate-y-1/2 rounded-full"
            />
          )}
          {/* 与目录的展开箭头同宽：文件图标和文件夹图标落在同一条竖线上 */}
          <span aria-hidden className="w-3.5 shrink-0" />
          <FileTypeIcon name={entry.name} />
          <span
            className={`min-w-0 flex-1 truncate ${
              status === "deleted" ? "line-through" : ""
            }`}
          >
            {entry.name}
          </span>
          {status && (
            <span
              title={status}
              className={`w-4 shrink-0 text-center ui-type-sub font-medium leading-4 ${
                TREE_STATUS_META[status].badge
              }`}
            >
              {TREE_STATUS_META[status].label}
            </span>
          )}
        </button>
      )}

      {errorRow}
      {menuPanel}
      {childTree}
    </div>
  );
}
