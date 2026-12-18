/**
 * Git 面板左侧的变更文件分组：冲突 / 已暂存 / 未暂存（含未跟踪）。
 */

import {
  memo,
  useCallback,
  useRef,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { GitFileStatus } from "@shared/git";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Minus,
  Plus,
  Undo2,
} from "lucide-react";
import { useT } from "../../../i18n";
import { displayStatus, GIT_STATUS_META } from "../gitUi";
import { NO_PICKS, parentPath, togglePath, togglePaths } from "./pathSets";
import type { GroupKey, SelectedFile, WorktreeSelection } from "./types";

type GroupKind = "staged" | "unstaged" | "conflict";

interface FileGroupsProps {
  changes: number;
  conflicted: GitFileStatus[];
  staged: GitFileStatus[];
  workingFiles: GitFileStatus[];
  selected: WorktreeSelection | null;
  busy: boolean;
  collapsedGroups: Set<GroupKey>;
  onToggleGroup: (key: GroupKey) => void;
  onSelect: Dispatch<SetStateAction<SelectedFile | null>>;
  stagePicks: Set<string>;
  setStagePicks: Dispatch<SetStateAction<Set<string>>>;
  unstagePicks: Set<string>;
  setUnstagePicks: Dispatch<SetStateAction<Set<string>>>;
  onStage: (paths: string[]) => void | Promise<void>;
  onUnstage: (paths: string[]) => void | Promise<void>;
  onDiscard: (files: GitFileStatus[]) => void | Promise<void>;
}

export function FileGroups({
  changes,
  conflicted,
  staged,
  workingFiles,
  selected,
  busy,
  collapsedGroups,
  onToggleGroup,
  onSelect,
  stagePicks,
  setStagePicks,
  unstagePicks,
  setUnstagePicks,
  onStage,
  onUnstage,
  onDiscard,
}: FileGroupsProps) {
  const t = useT();
  const isCollapsed = (key: GroupKey) => collapsedGroups.has(key);

  /*
   * 行组件由 memo 包裹：每次状态刷新后 files 都是新对象数组，但内容多数
   * 没变。回调经 ref 转发保持稳定引用，这样只有真正变化的行才重渲染。
   */
  const handlersRef = useRef({
    onStage,
    onUnstage,
    onDiscard,
    setStagePicks,
    setUnstagePicks,
  });
  handlersRef.current = {
    onStage,
    onUnstage,
    onDiscard,
    setStagePicks,
    setUnstagePicks,
  };

  const onTogglePick = useCallback((kind: GroupKind, file: GitFileStatus) => {
    const setter =
      kind === "staged"
        ? handlersRef.current.setUnstagePicks
        : handlersRef.current.setStagePicks;
    setter((prev) => togglePath(prev, file.relativePath));
  }, []);

  const onTogglePickAll = useCallback(
    (kind: GroupKind, files: GitFileStatus[]) => {
      const setter =
        kind === "staged"
          ? handlersRef.current.setUnstagePicks
          : handlersRef.current.setStagePicks;
      const paths = files.map((file) => file.relativePath);
      setter((prev) => togglePaths(prev, paths));
    },
    [],
  );

  const onQuickStage = useCallback((file: GitFileStatus) => {
    void handlersRef.current.onStage([file.relativePath]);
  }, []);

  const onQuickUnstage = useCallback((file: GitFileStatus) => {
    void handlersRef.current.onUnstage([file.relativePath]);
  }, []);

  const onQuickDiscard = useCallback((file: GitFileStatus) => {
    void handlersRef.current.onDiscard([file]);
  }, []);

  const onResolve = useCallback((file: GitFileStatus) => {
    void handlersRef.current.onStage([file.relativePath]);
  }, []);

  return (
    <div className="ws-changes">
      {changes === 0 ? (
        <div className="ws-empty">
          <span className="ws-empty-icon">
            <CheckCircle2 className="h-5 w-5 text-success" />
          </span>
          <p className="ws-empty-title">{t("workspaces.git.cleanTitle")}</p>
          <p className="ws-empty-desc">{t("workspaces.git.cleanDesc")}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {conflicted.length > 0 && (
            <ChangeGroup
              title={t("workspaces.git.groupConflict")}
              files={conflicted}
              kind="conflict"
              selected={selected}
              busy={busy}
              collapsed={isCollapsed("conflict")}
              onToggleCollapsed={() => onToggleGroup("conflict")}
              onSelect={onSelect}
              picked={NO_PICKS}
              onTogglePick={onTogglePick}
              onTogglePickAll={onTogglePickAll}
              onResolve={onResolve}
            />
          )}
          {staged.length > 0 && (
            <ChangeGroup
              title={t("workspaces.git.groupStaged")}
              files={staged}
              kind="staged"
              selected={selected}
              busy={busy}
              collapsed={isCollapsed("staged")}
              onToggleCollapsed={() => onToggleGroup("staged")}
              onSelect={onSelect}
              picked={unstagePicks}
              onTogglePick={onTogglePick}
              onTogglePickAll={onTogglePickAll}
              onQuickUnstage={onQuickUnstage}
            />
          )}
          {workingFiles.length > 0 && (
            <ChangeGroup
              title={t("workspaces.git.groupUnstaged")}
              files={workingFiles}
              kind="unstaged"
              selected={selected}
              busy={busy}
              collapsed={isCollapsed("unstaged")}
              onToggleCollapsed={() => onToggleGroup("unstaged")}
              onSelect={onSelect}
              picked={stagePicks}
              onTogglePick={onTogglePick}
              onTogglePickAll={onTogglePickAll}
              onQuickStage={onQuickStage}
              onQuickDiscard={onQuickDiscard}
            />
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 变更分组
// ============================================================================

function ChangeGroup({
  title,
  files,
  kind,
  selected,
  busy,
  collapsed,
  onToggleCollapsed,
  onSelect,
  picked,
  onTogglePick,
  onTogglePickAll,
  onResolve,
  onQuickStage,
  onQuickUnstage,
  onQuickDiscard,
}: {
  title: string;
  files: GitFileStatus[];
  kind: GroupKind;
  selected: WorktreeSelection | null;
  busy: boolean;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onSelect: Dispatch<SetStateAction<SelectedFile | null>>;
  /** 本分组的勾选集合；勾选只表示选中，不会立即执行 Git 操作 */
  picked: ReadonlySet<string>;
  onTogglePick: (kind: GroupKind, file: GitFileStatus) => void;
  /** 分组级全选 / 取消全选；冲突组不传 */
  onTogglePickAll?: (kind: GroupKind, files: GitFileStatus[]) => void;
  /** 冲突组行尾的「标记已解决」入口（git add） */
  onResolve?: (file: GitFileStatus) => void;
  /** 行内快捷操作：无需先勾选，悬停 / 聚焦行时出现 */
  onQuickStage?: (file: GitFileStatus) => void;
  onQuickUnstage?: (file: GitFileStatus) => void;
  onQuickDiscard?: (file: GitFileStatus) => void;
}) {
  const t = useT();
  const pickedCount = files.reduce(
    (count, file) => count + (picked.has(file.relativePath) ? 1 : 0),
    0,
  );
  const pickState =
    pickedCount === 0 ? "none" : pickedCount === files.length ? "all" : "some";

  return (
    <div className="ws-group">
      <div className="ws-group-row">
        {kind !== "conflict" && (
          <button
            type="button"
            role="checkbox"
            aria-checked={
              pickState === "all"
                ? true
                : pickState === "some"
                  ? "mixed"
                  : false
            }
            aria-label={
              pickState === "all"
                ? t("workspaces.git.selectGroupOff")
                : t("workspaces.git.selectGroupOn")
            }
            className="ws-group-check"
            data-state={pickState}
            disabled={busy}
            onClick={() => onTogglePickAll?.(kind, files)}
            title={
              pickState === "all"
                ? t("workspaces.git.selectGroupOff")
                : t("workspaces.git.selectGroupOn")
            }
          >
            {pickState === "all" ? (
              <Check className="h-2.5 w-2.5" strokeWidth={3.2} />
            ) : pickState === "some" ? (
              <Minus className="h-2.5 w-2.5" strokeWidth={3.2} />
            ) : null}
          </button>
        )}
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={onToggleCollapsed}
          className="ws-group-head"
        >
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 text-text-muted transition-transform ${
              collapsed ? "-rotate-90" : ""
            }`}
          />
          <span
            className="ws-group-title"
            data-tone={kind === "conflict" ? "danger" : undefined}
          >
            {title}
          </span>
          <span className="ws-counter">{files.length}</span>
        </button>
      </div>

      {/* 分组本身不滚动：所有变更共用一个滚动容器（.ws-changes） */}
      <div className={`space-y-0.5 ${collapsed ? "hidden" : ""}`}>
        {files.map((file) => {
          const active =
            selected?.relativePath === file.relativePath &&
            selected?.staged === (kind === "staged") &&
            selected?.untracked === file.untracked;
          return (
            <FileRow
              key={`${kind}:${file.relativePath}`}
              file={file}
              kind={kind}
              active={active}
              busy={busy}
              picked={picked.has(file.relativePath)}
              onSelect={onSelect}
              onTogglePick={onTogglePick}
              onResolve={onResolve}
              onQuickStage={onQuickStage}
              onQuickUnstage={onQuickUnstage}
              onQuickDiscard={onQuickDiscard}
            />
          );
        })}
      </div>
    </div>
  );
}

function sameFile(a: GitFileStatus, b: GitFileStatus): boolean {
  return (
    a.relativePath === b.relativePath &&
    a.originalPath === b.originalPath &&
    a.indexStatus === b.indexStatus &&
    a.worktreeStatus === b.worktreeStatus &&
    a.untracked === b.untracked &&
    a.conflicted === b.conflicted
  );
}

const FileRow = memo(
  function FileRow({
    file,
    kind,
    active,
    busy,
    picked,
    onSelect,
    onTogglePick,
    onResolve,
    onQuickStage,
    onQuickUnstage,
    onQuickDiscard,
  }: {
    file: GitFileStatus;
    kind: GroupKind;
    active: boolean;
    busy: boolean;
    picked: boolean;
    onSelect: Dispatch<SetStateAction<SelectedFile | null>>;
    onTogglePick: (kind: GroupKind, file: GitFileStatus) => void;
    onResolve?: (file: GitFileStatus) => void;
    onQuickStage?: (file: GitFileStatus) => void;
    onQuickUnstage?: (file: GitFileStatus) => void;
    onQuickDiscard?: (file: GitFileStatus) => void;
  }) {
    const t = useT();
    const stagedFlag = kind === "staged";
    const untrackedFlag = file.untracked;
    const status = displayStatus(file);
    const meta = GIT_STATUS_META[status];
    const name = file.relativePath.split("/").pop() ?? file.relativePath;
    const parent = parentPath(file.relativePath);

    return (
      <div
        className="ws-file ui-cv-row group"
        data-active={active}
      >
        {kind !== "conflict" ? (
          <button
            type="button"
            role="checkbox"
            aria-checked={picked}
            disabled={busy}
            onClick={() => onTogglePick(kind, file)}
            title={
              picked
                ? t("workspaces.git.selectFileOff")
                : t("workspaces.git.selectFileOn")
            }
            aria-label={
              picked
                ? t("workspaces.git.selectFileOff")
                : t("workspaces.git.selectFileOn")
            }
            data-checked={picked}
            className="ws-check disabled:opacity-40"
          >
            <Check className="h-2.5 w-2.5" strokeWidth={3.2} />
          </button>
        ) : (
          <span className="grid h-[14px] w-[14px] shrink-0 place-items-center text-error">
            <AlertTriangle className="h-3 w-3" />
          </span>
        )}

        <button
          type="button"
          onClick={() =>
            onSelect({
              kind: "worktree",
              relativePath: file.relativePath,
              staged: stagedFlag,
              untracked: untrackedFlag,
            })
          }
          title={file.relativePath}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
        >
          <span className="ws-file-name">{name}</span>
          {parent && <span className="ws-file-path">{parent}</span>}
          <span
            className="ws-status ml-auto"
            data-status={status}
            title={t(meta.textKey)}
          >
            {meta.label}
          </span>
        </button>
        {/* 行内快捷操作：悬停 / 键盘聚焦时出现，紧急操作仍需二次确认 */}
        {kind === "unstaged" && onQuickStage && (
          <button
            type="button"
            disabled={busy}
            onClick={(event) => {
              event.stopPropagation();
              onQuickStage(file);
            }}
            title={t("workspaces.git.addToStage")}
            aria-label={t("workspaces.git.addToStage")}
            className="shrink-0 rounded-sm p-0.5 text-text-muted opacity-0 transition-opacity hover:bg-surface-hover hover:text-text focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-40"
          >
            <Plus className="h-3 w-3" />
          </button>
        )}
        {kind === "unstaged" &&
          file.indexStatus === null &&
          onQuickDiscard && (
            <button
              type="button"
              disabled={busy}
              onClick={(event) => {
                event.stopPropagation();
                onQuickDiscard(file);
              }}
              title={t("workspaces.git.discardChanges")}
              aria-label={t("workspaces.git.discardChanges")}
              className="shrink-0 rounded-sm p-0.5 text-text-muted opacity-0 transition-opacity hover:bg-error-bg hover:text-error focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-40"
            >
              <Undo2 className="h-3 w-3" />
            </button>
          )}
        {kind === "staged" && onQuickUnstage && (
          <button
            type="button"
            disabled={busy}
            onClick={(event) => {
              event.stopPropagation();
              onQuickUnstage(file);
            }}
            title={t("workspaces.git.unstage")}
            aria-label={t("workspaces.git.unstage")}
            className="shrink-0 rounded-sm p-0.5 text-text-muted opacity-0 transition-opacity hover:bg-surface-hover hover:text-text focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-40"
          >
            <Minus className="h-3 w-3" />
          </button>
        )}
        {kind === "conflict" && (
          <button
            type="button"
            className="ws-file-resolve"
            disabled={busy}
            onClick={() => onResolve?.(file)}
            title={t("workspaces.git.markResolvedTitle")}
            aria-label={t("workspaces.git.markResolvedAria")}
          >
            <Check className="h-3 w-3" />
          </button>
        )}
      </div>
    );
  },
  (prev, next) =>
    prev.kind === next.kind &&
    prev.active === next.active &&
    prev.busy === next.busy &&
    prev.picked === next.picked &&
    sameFile(prev.file, next.file) &&
    prev.onSelect === next.onSelect &&
    prev.onTogglePick === next.onTogglePick &&
    prev.onResolve === next.onResolve &&
    prev.onQuickStage === next.onQuickStage &&
    prev.onQuickUnstage === next.onQuickUnstage &&
    prev.onQuickDiscard === next.onQuickDiscard,
);
