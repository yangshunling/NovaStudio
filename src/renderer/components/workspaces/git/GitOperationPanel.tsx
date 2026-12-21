/**
 * Git 面板的操作区域：进行中的多步操作横幅、工具栏操作条、
 * 未初始化仓库空态与底部提交区。
 */

import {
  forwardRef,
  memo,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { TextArea } from "../../ui/Field";
import { useInputContextMenu } from "../../ui/InputContextMenu";
import type {
  GitFileStatus,
  GitStatusDetail,
} from "@shared/git";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  GitBranch,
  GitBranchPlus,
  Minus,
  Plus,
  Sparkles,
  Undo2,
} from "lucide-react";
import { useT } from "../../../i18n";
import { Button } from "../../ui/Button";
import { RefreshButton } from "../../ui/RefreshButton";
import { Spinner } from "../../ui/Spinner";
import { WorkspaceEmptyState as GitEmptyState } from "../workspaceUi";
import type { CommitTextareaHandle } from "./types";
import {
  KEY_PREFIX_GIT_COMMIT_DRAFT,
  readString,
  remove as removeStorage,
  writeString,
} from "../../../storage";

interface OperationBannerProps {
  inProgress: NonNullable<GitStatusDetail["inProgress"]>;
  operationBusy: boolean;
  continueBusy: boolean;
  abortBusy: boolean;
  onContinue: () => void;
  onAbort: () => void;
}

export function OperationBanner({
  inProgress,
  operationBusy,
  continueBusy,
  abortBusy,
  onContinue,
  onAbort,
}: OperationBannerProps) {
  const t = useT();

  return (
    <div
      className="ws-op"
      data-kind={inProgress.kind}
      role="status"
      aria-live="polite"
    >
      <span className="ws-op-icon">
        <AlertTriangle className="h-3.5 w-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="ws-op-title">
          {inProgress.label}
          {inProgress.step ? ` · ${inProgress.step}` : ""}
        </p>
        <p className="ws-op-desc">
          {inProgress.kind === "bisect"
            ? t("workspaces.git.bisectHint")
            : t("workspaces.git.conflictHint")}
        </p>
      </div>
      <div className="ws-op-actions">
        {inProgress.canContinue && (
          <button
            type="button"
            className="ws-op-button"
            disabled={operationBusy}
            onClick={onContinue}
          >
            {continueBusy ? <Spinner className="h-3 w-3" /> : null}
            {t("workspaces.git.continueAction")}
          </button>
        )}
        <button
          type="button"
          className="ws-op-button ws-op-button-danger"
          disabled={operationBusy}
          onClick={onAbort}
        >
          {abortBusy ? <Spinner className="h-3 w-3" /> : null}
          {inProgress.kind === "bisect"
            ? t("workspaces.git.end")
            : t("workspaces.git.abort")}
        </button>
      </div>
    </div>
  );
}

interface GitInitPanelProps {
  status: GitStatusDetail;
  initBusy: boolean;
  onInit: () => void;
}

export function GitInitPanel({
  status,
  initBusy,
  onInit,
}: GitInitPanelProps) {
  const t = useT();
  const gitMissing =
    status.errorCode === "git-not-installed" ||
    Boolean(status.error?.toLowerCase().includes("not found"));

  return (
    <div className="h-full">
      <GitEmptyState
        icon={<GitBranch className="h-5 w-5" />}
        title={
          gitMissing
            ? t("workspaces.git.notDetectedTitle")
            : t("workspaces.git.notRepoTitle")
        }
        description={status.error ?? t("workspaces.git.initDesc")}
      >
        {!gitMissing && (
          <Button
            variant="primary"
            className="mt-1"
            size="sm"
            loading={initBusy}
            onClick={onInit}
          >
            {t("workspaces.git.initButton")}
          </Button>
        )}
      </GitEmptyState>
    </div>
  );
}

interface GitOperationToolbarProps {
  status: GitStatusDetail;
  staged: GitFileStatus[];
  unstaged: GitFileStatus[];
  untracked: GitFileStatus[];
  stagePicks: ReadonlySet<string>;
  unstagePicks: ReadonlySet<string>;
  discardablePicks: ReadonlySet<string>;
  canPull: boolean;
  canPush: boolean;
  hasUpstream: boolean;
  hasBranches: boolean;
  operationBusy: boolean;
  pullBusy: boolean;
  pushBusy: boolean;
  loading: boolean;
  onRefresh: () => void;
  onStage: (paths: string[]) => void | Promise<void>;
  onUnstage: (paths: string[]) => void | Promise<void>;
  onDiscardPicked: () => void;
  onNewBranch: () => void;
  onPull: () => void | Promise<void>;
  onPush: () => void | Promise<void>;
}

export function GitOperationToolbar({
  status,
  staged,
  unstaged,
  untracked,
  stagePicks,
  unstagePicks,
  discardablePicks,
  canPull,
  canPush,
  hasUpstream,
  hasBranches,
  operationBusy,
  pullBusy,
  pushBusy,
  loading,
  onRefresh,
  onStage,
  onUnstage,
  onDiscardPicked,
  onNewBranch,
  onPull,
  onPush,
}: GitOperationToolbarProps) {
  const t = useT();

  return (
    <>
      {/* 勾选后的批量入口：只在有选中时出现，点一次执行整批 */}
      {(stagePicks.size > 0 ||
        unstagePicks.size > 0 ||
        discardablePicks.size > 0) && (
        <>
          <div className="ws-toolbar-group">
            {stagePicks.size > 0 && (
              <button
                type="button"
                className="ws-tool ws-tool-accent"
                onClick={() => void onStage([...stagePicks])}
                disabled={operationBusy}
                title={t("workspaces.git.stageSelectedTitle", {
                  count: stagePicks.size,
                })}
              >
                <Plus className="h-3.5 w-3.5" />
                {t("workspaces.git.addToStage")}
                <span className="ws-tool-count">{stagePicks.size}</span>
              </button>
            )}
            {unstagePicks.size > 0 && (
              <button
                type="button"
                className="ws-tool ws-tool-accent"
                onClick={() => void onUnstage([...unstagePicks])}
                disabled={operationBusy}
                title={t("workspaces.git.unstageSelectedTitle", {
                  count: unstagePicks.size,
                })}
              >
                <Minus className="h-3.5 w-3.5" />
                {t("workspaces.git.unstage")}
                <span className="ws-tool-count">{unstagePicks.size}</span>
              </button>
            )}
            {discardablePicks.size > 0 && (
              <button
                type="button"
                className="ws-tool ws-tool-danger"
                onClick={onDiscardPicked}
                disabled={operationBusy || Boolean(status.inProgress)}
                title={t("workspaces.git.discardSelectedTitle", {
                  count: discardablePicks.size,
                })}
              >
                <Undo2 className="h-3.5 w-3.5" />
                {t("workspaces.git.discardChanges")}
              </button>
            )}
          </div>
          <div className="ws-toolbar-divider" />
        </>
      )}

      <div className="ws-toolbar-group">
        <button
          type="button"
          className="ws-tool"
          onClick={onNewBranch}
          disabled={operationBusy || Boolean(status.inProgress)}
          title={t("workspaces.git.newBranchTitleAttr")}
        >
          <GitBranchPlus className="h-3.5 w-3.5" />
          {t("workspaces.git.newBranch")}
        </button>
        <button
          type="button"
          className="ws-tool"
          onClick={() => void onPull()}
          disabled={!canPull}
          title={
            hasUpstream || !hasBranches
              ? t("workspaces.git.pullTitle")
              : t("workspaces.git.pullNoUpstreamTitle")
          }
        >
          {pullBusy ? (
            <Spinner className="h-3 w-3" />
          ) : (
            <ArrowDown className="h-3.5 w-3.5" />
          )}
          {t("workspaces.git.pull")}
        </button>
        <button
          type="button"
          className="ws-tool"
          onClick={() => void onPush()}
          disabled={!canPush}
          title={
            hasUpstream
              ? t("workspaces.git.pushTitle")
              : t("workspaces.git.pushUpstreamTitle")
          }
        >
          {pushBusy ? (
            <Spinner className="h-3 w-3" />
          ) : (
            <ArrowUp className="h-3.5 w-3.5" />
          )}
          {t("workspaces.git.push")}
        </button>
      </div>

      {/* 全仓库操作固定在右侧 */}
      <div className="ws-toolbar-group ml-auto">
        <button
          type="button"
          className="ws-tool"
          onClick={() =>
            void onStage(
              [...unstaged, ...untracked].map((file) => file.relativePath),
            )
          }
          disabled={operationBusy || unstaged.length + untracked.length === 0}
          title={t("workspaces.git.stageAllTitle")}
        >
          <Plus className="h-3.5 w-3.5" />
          {t("workspaces.git.stageAll")}
        </button>
        <button
          type="button"
          className="ws-tool"
          onClick={() => void onUnstage(staged.map((file) => file.relativePath))}
          disabled={operationBusy || staged.length === 0}
          title={t("workspaces.git.unstageAllTitle")}
        >
          <Minus className="h-3.5 w-3.5" />
          {t("workspaces.git.unstageAll")}
        </button>
      </div>
      <div className="ws-toolbar-divider" />
      <RefreshButton
        loading={loading}
        label={t("workspaces.git.refreshStatus")}
        size="xs"
        tone="muted"
        disabled={loading}
        onClick={onRefresh}
      />
    </>
  );
}

interface CommitBoxProps {
  projectId: string;
  commitBoxRef: RefObject<HTMLDivElement>;
  commitTextRef: RefObject<CommitTextareaHandle>;
  stagedCount: number;
  hasMessage: boolean;
  generatingMessage: boolean;
  canGenerate: boolean;
  canCommit: boolean;
  commitBusy: boolean;
  commitError: string | null;
  commitOutput: string | null;
  checkoutAfterCommit: string | null;
  onCancelCheckoutAfterCommit: () => void;
  onCommit: () => void;
  onGenerate: () => void;
  onNonEmptyChange: (nonEmpty: boolean) => void;
}

export function CommitBox({
  projectId,
  commitBoxRef,
  commitTextRef,
  stagedCount,
  hasMessage,
  generatingMessage,
  canGenerate,
  canCommit,
  commitBusy,
  commitError,
  commitOutput,
  checkoutAfterCommit,
  onCancelCheckoutAfterCommit,
  onCommit,
  onGenerate,
  onNonEmptyChange,
}: CommitBoxProps) {
  const t = useT();

  return (
    <div
      ref={commitBoxRef}
      className="border-t border-border bg-bg px-5 py-3"
    >
      <div className="mx-auto w-full max-w-[var(--c-layout-content)]">
        <div className="rounded-input border border-border bg-input-bg px-3 py-2 transition-colors focus-within:border-accent/60">
          <CommitTextarea
            ref={commitTextRef}
            storageKey={`${KEY_PREFIX_GIT_COMMIT_DRAFT}:${projectId}`}
            onSubmit={onCommit}
            onNonEmptyChange={onNonEmptyChange}
          />

          {checkoutAfterCommit && (
            <p className="my-1 flex items-center gap-2 px-1.5 ui-type-sub text-warning">
              {t("workspaces.git.switchAfterCommit", {
                branch: checkoutAfterCommit,
              })}
              <button
                type="button"
                onClick={onCancelCheckoutAfterCommit}
                className="font-medium underline underline-offset-2"
              >
                {t("common.cancel")}
              </button>
            </p>
          )}

          {commitError && (
            <div className="my-1 rounded-md border border-error/25 bg-error-bg px-3 py-2 ui-type-note text-error">
              <p>{commitError}</p>
              {commitOutput && (
                <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap ui-type-code-sm opacity-80">
                  {commitOutput}
                </pre>
              )}
            </div>
          )}

          <div className="mt-0 flex items-center justify-between gap-3 border-t border-border/60 pt-1">
            <span className="min-w-0 truncate px-1.5 ui-type-sub text-text-muted">
              {generatingMessage
                ? t("workspaces.git.generatingMessage")
                : stagedCount === 0
                  ? t("workspaces.git.commitHintStage")
                  : hasMessage
                    ? t("workspaces.git.commitHintCount", {
                        count: stagedCount,
                      })
                    : t("workspaces.git.commitHintWrite")}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                icon={<Sparkles className="h-3.5 w-3.5" />}
                loading={generatingMessage}
                disabled={!canGenerate}
                onClick={onGenerate}
                title={
                  stagedCount === 0
                    ? t("workspaces.git.generateTitleDisabled")
                    : t("workspaces.git.generateTitle")
                }
              >
                {t("workspaces.git.generateButton")}
              </Button>
              <span
                className="ui-type-sub text-text-muted"
                title={t("workspaces.git.ctrlEnterTitle")}
              >
                Ctrl/⌘ + ↵
              </span>
              <Button
                variant="primary"
                size="sm"
                loading={commitBusy}
                disabled={!canCommit}
                onClick={onCommit}
              >
                {t("workspaces.git.commitButton")}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 提交正文输入框
// ============================================================================

/**
 * 提交正文独立成受控组件：打字只重渲染这一个 textarea，
 * 不再触发 GitTab 根状态与变更列表 / diff 的整页更新。
 */
const CommitTextarea = memo(
  forwardRef<
    CommitTextareaHandle,
    {
      storageKey: string;
      onSubmit: () => void;
      onNonEmptyChange: (nonEmpty: boolean) => void;
    }
  >(function CommitTextarea({ storageKey, onSubmit, onNonEmptyChange }, ref) {
    const t = useT();
    const [value, setValue] = useState(() => readString(storageKey));
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const { onContextMenu, contextMenu } = useInputContextMenu(textareaRef);
    const nonEmptyRef = useRef(false);

    const update = (next: string) => {
      setValue(next);
      // 草稿按工作区持久化：切换工作区 / 重启后回来还能接着写提交信息
      // 持久化失败不影响输入（helper 内部已兜底）
      if (next) writeString(storageKey, next);
      else removeStorage(storageKey);
      const nonEmpty = Boolean(next.trim());
      if (nonEmpty !== nonEmptyRef.current) {
        nonEmptyRef.current = nonEmpty;
        onNonEmptyChange(nonEmpty);
      }
    };

    // 恢复的草稿需要同步一次“是否为空”，否则提交按钮状态与正文不一致
    useEffect(() => {
      const nonEmpty = Boolean(value.trim());
      if (nonEmpty) {
        nonEmptyRef.current = true;
        onNonEmptyChange(true);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        getText: () => value,
        setText: (next: string) => update(next),
        focus: () => textareaRef.current?.focus(),
      }),
      [value],
    );

    useLayoutEffect(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.style.height = "auto";
      textarea.style.height =
        textarea.scrollHeight > 0 ? `${textarea.scrollHeight}px` : "";
    }, [value]);

    return (
      <>
        <TextArea
          variant="bare"
          ref={textareaRef}
          value={value}
          onChange={(event) => update(event.target.value)}
          onContextMenu={onContextMenu}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
              event.preventDefault();
              onSubmit();
            }
          }}
          placeholder={t("workspaces.git.commitPlaceholder")}
          rows={1}
          className="max-h-48 min-h-[40px] resize-none px-1.5 py-1 ui-type-item placeholder-text-muted"
        />
        {contextMenu}
      </>
    );
  }),
);
