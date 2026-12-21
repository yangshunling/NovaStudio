/**
 * Git Tab：工作区级 Git 面板
 *
 * 布局按 IDE 的 Source Control 来：
 * - 左：已暂存 / 未暂存（含未跟踪）/ 冲突分组 + 最近提交
 * - 右：选中文件的 diff + 底部提交区
 *
 * 写操作全部走 git:* IPC；UI 只负责确认与刷新，不直接拼命令行。
 *
 * 勾选语义：勾选框只表示「选中」，不立即执行 Git 操作。
 * 分组头三态全选 → 工具栏「加入暂存 / 取消暂存 / 放弃修改」
 * 一次执行整批；点文件名只加载 diff，不会改动暂存区。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Project } from "@shared/types";
import type {
  GitBranchInfo,
  GitCommitFile,
  GitCommitSummary,
  GitFileStatus,
  GitStatusDetail,
} from "@shared/git";
import { ipc } from "../../lib/ipc";
import { toMessage } from "../../lib/utils";
import { useT } from "../../i18n";
import { LoadingState } from "../ui/EmptyState";
import {
  conflictedFiles,
  stagedFiles,
  unstagedFiles,
  untrackedFiles,
} from "./gitUi";
import {
  BranchSelector,
  NewBranchDialog,
  SwitchBranchDialog,
} from "./git/BranchPanel";
import { CommitHistory } from "./git/CommitHistory";
import { DiffViewer } from "./git/DiffViewer";
import { FileGroups } from "./git/FileGroups";
import {
  CommitBox,
  GitInitPanel,
  GitOperationToolbar,
  OperationBanner,
} from "./git/GitOperationPanel";
import { intersectPaths } from "./git/pathSets";
import type {
  CommitTextareaHandle,
  GroupKey,
  SelectedFile,
} from "./git/types";
import { useGitActions } from "./git/useGitActions";
import { KEY_GIT_COLLAPSED_GROUPS, readSet, writeSet } from "../../storage";

interface GitTabProps {
  project: Project;
  status: GitStatusDetail | null;
  branches: GitBranchInfo[];
  commits: GitCommitSummary[];
  loading: boolean;
  /** 只刷新 Git 状态 / 分支 / 历史 */
  onRefresh: () => void;
  /** 分支切换 / 初始化等会改变工作区文件的操作：同时刷新文件页 */
  onAfterMutation: () => void;
  /** 在文件页打开某个文件 */
  onOpenFile: (relativePath: string) => void;
}

export function GitTab({
  project,
  status,
  branches,
  commits,
  loading,
  onRefresh,
  onAfterMutation,
  onOpenFile,
}: GitTabProps) {
  const t = useT();
  const [selected, setSelected] = useState<SelectedFile | null>(null);
  const [diff, setDiff] = useState("");
  const [diffBinary, setDiffBinary] = useState(false);
  const [diffLoading, setDiffLoading] = useState(false);
  const [diffError, setDiffError] = useState<string | null>(null);
  /** 未跟踪文件：diff 里存的是原文件内容，统一按新增行渲染 */
  const [diffNewFile, setDiffNewFile] = useState(false);
  const [diffTruncated, setDiffTruncated] = useState(false);
  /*
   * 提交信息是根状态，每敲一个字都会重渲染整页。这里按 diff 缓存
   * 「是否有内容」，避免每次都整串 trim 复制；DiffView 则由 memo 跳过。
   */
  const hasDiff = useMemo(() => diff.trim().length > 0, [diff]);

  /**
   * 提交正文由 CommitTextarea 自己持有。
   * 之前它挂在 GitTab 根状态上，每敲一个字都会重渲染变更列表 / 提交历史 /
   * diff 区域；这里只同步一个「是否为空」的布尔值。
   */
  const [hasMessage, setHasMessage] = useState(false);
  const commitTextRef = useRef<CommitTextareaHandle>(null);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [commitOutput, setCommitOutput] = useState<string | null>(null);

  const [branchToCheckout, setBranchToCheckout] = useState<string | null>(
    null,
  );
  const [checkoutAfterCommit, setCheckoutAfterCommit] = useState<
    string | null
  >(null);
  const [newBranchOpen, setNewBranchOpen] = useState(false);
  const [newBranchName, setNewBranchName] = useState("");
  const commitBoxRef = useRef<HTMLDivElement>(null);

  /** 折叠状态按分组记录并持久化；默认全部展开 */
  const [collapsedGroups, setCollapsedGroups] = useState<Set<GroupKey>>(() => {
    const stored = readSet<string>(KEY_GIT_COLLAPSED_GROUPS);
    return new Set(
      [...stored].filter(
        (item): item is GroupKey =>
          item === "conflict" ||
          item === "staged" ||
          item === "unstaged" ||
          item === "commits",
      ),
    );
  });
  const toggleGroup = useCallback((key: GroupKey) => {
    setCollapsedGroups((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      // localStorage 不可用时仅保留本次会话内的折叠状态（helper 内部已兜底）
      writeSet(KEY_GIT_COLLAPSED_GROUPS, next);
      return next;
    });
  }, []);
  const toggleCommitsCollapsed = useCallback(
    () => toggleGroup("commits"),
    [toggleGroup],
  );
  const isCollapsed = (key: GroupKey) => collapsedGroups.has(key);

  /**
   * 勾选 = 选中，不立即执行 Git 操作。
   *
   * 未暂存 / 未跟踪的勾选进入 stagePicks，已暂存的勾选进入 unstagePicks；
   * 勾完后再由工具栏的「加入暂存 / 取消暂存 / 放弃修改」一次性执行，
   * 避免过去「点一个勾选框就立刻 add / reset 一个文件」的交互。
   */
  const [stagePicks, setStagePicks] = useState<Set<string>>(() => new Set());
  const [unstagePicks, setUnstagePicks] = useState<Set<string>>(
    () => new Set(),
  );

  const staged = useMemo(() => stagedFiles(status), [status]);
  const unstaged = useMemo(() => unstagedFiles(status), [status]);
  const untracked = useMemo(() => untrackedFiles(status), [status]);
  /** 未暂存与未跟踪合并展示：两者都还没进入索引，只是状态字母不同 */
  const workingFiles = useMemo(
    () => [...unstaged, ...untracked],
    [unstaged, untracked],
  );
  const conflicted = useMemo(() => conflictedFiles(status), [status]);
  const changes = status?.available ? status.files.length : 0;
  /** 路径 → 状态索引：避免每次渲染对几千条 files 反复 find */
  const filesByPath = useMemo(() => {
    const map = new Map<string, GitFileStatus>();
    if (status?.available) {
      for (const file of status.files) map.set(file.relativePath, file);
    }
    return map;
  }, [status]);

  /**
   * 放弃只作用于工作区：未跟踪，或索引里没有内容的纯未暂存文件。
   * 已暂存（包括部分暂存）的文件必须先取消暂存，
   * 否则一次操作会把暂存内容和工作区修改一起抹掉。
   *
   * 注意：所有 hook 都必须位于下方的 status 空值早退之前。
   */
  const discardablePicks = useMemo(() => {
    const result = new Set<string>();
    for (const path of stagePicks) {
      const file = filesByPath.get(path);
      if (file !== undefined && file.indexStatus === null) result.add(path);
    }
    return result;
  }, [stagePicks, filesByPath]);

  /** 点提交里的文件：右侧改成预览该提交对它的改动 */
  const selectCommitFile = useCallback(
    (commit: GitCommitSummary, file: GitCommitFile) => {
      setSelected({
        kind: "commit",
        hash: commit.hash,
        shortHash: commit.shortHash,
        relativePath: file.path,
        oldPath: file.oldPath,
      });
    },
    [],
  );

  const clearCommitText = () => {
    commitTextRef.current?.setText("");
    setHasMessage(false);
  };

  const focusCommitBox = () => {
    requestAnimationFrame(() => commitTextRef.current?.focus());
  };

  const {
    busy,
    operationBusy,
    generatingMessage,
    canCommit,
    canGenerate,
    checkout,
    requestCheckout,
    createBranch,
    stage,
    unstage,
    discard,
    continueOperation,
    abortOperation,
    generateMessage,
    commit,
    push,
    pull,
    init,
  } = useGitActions({
    project,
    status,
    staged,
    selected,
    hasMessage,
    changes,
    onRefresh,
    onAfterMutation,
    clearCommitText,
    setHasMessage,
    commitTextRef,
    setSelected,
    setStagePicks,
    setUnstagePicks,
    setBranchToCheckout,
    setCheckoutAfterCommit,
    setNewBranchOpen,
    setNewBranchName,
    setCommitError,
    setCommitOutput,
    checkoutAfterCommit,
  });

  // 提交 / 暂存后文件可能从列表消失：把已经不存在的勾选剔除
  useEffect(() => {
    if (!status?.available) {
      setStagePicks((prev) => (prev.size > 0 ? new Set() : prev));
      setUnstagePicks((prev) => (prev.size > 0 ? new Set() : prev));
      return;
    }
    const stageable = new Set(
      [...unstaged, ...untracked].map((file) => file.relativePath),
    );
    const stagedPaths = new Set(staged.map((file) => file.relativePath));
    setStagePicks((prev) => intersectPaths(prev, stageable));
    setUnstagePicks((prev) => intersectPaths(prev, stagedPaths));
  }, [status, staged, unstaged, untracked]);

  // 切换工作区后旧勾选 / 选中文件不再有意义；生成结果也不再属于当前面板
  useEffect(() => {
    setSelected(null);
    setStagePicks(new Set());
    setUnstagePicks(new Set());
  }, [project.id]);

  /**
   * 当前选中的对象标识：用于区分「换了文件」与「同一文件的状态刷新」。
   * 状态刷新时静默重拉 diff，不清空内容、不闪 loading，避免几千行 diff
   * 在每次 git status 刷新时被卸载重建。
   */
  const selectionKey = !selected
    ? ""
    : `${project.id}|` +
      (selected.kind === "commit"
        ? `commit:${selected.hash}:${selected.relativePath}:${selected.oldPath ?? ""}`
        : `worktree:${selected.staged ? 1 : 0}:${selected.untracked ? 1 : 0}:${selected.relativePath}:${selected.originalPath ?? ""}`);
  const lastSelectionKeyRef = useRef<string | null>(null);

  // 加载选中文件的 diff；未跟踪文件没有 diff，直接读内容做「全部新增」预览
  useEffect(() => {
    const selectionChanged = lastSelectionKeyRef.current !== selectionKey;
    lastSelectionKeyRef.current = selectionKey;

    if (!selected) {
      setDiff("");
      setDiffBinary(false);
      setDiffError(null);
      setDiffLoading(false);
      setDiffNewFile(false);
      setDiffTruncated(false);
      return;
    }

    // 提交内容的 diff 是不可变的：同一选中项不需要因工作区状态刷新重拉
    if (selected.kind === "commit" && !selectionChanged) return;

    let cancelled = false;
    if (selectionChanged) {
      setDiffLoading(true);
      setDiffError(null);
      setDiffBinary(false);
      setDiffNewFile(selected.kind === "worktree" && selected.untracked);
      setDiffTruncated(false);
    }

    const request =
      selected.kind === "commit"
        ? ipc
            .getGitCommitFileDiff(
              project.id,
              selected.hash,
              selected.relativePath,
              selected.oldPath,
            )
            .then((result) => {
              if (cancelled) return;
              if (!result.ok) {
                setDiff("");
                setDiffError(
                  result.error ??
                    t("workspaces.git.errors.commitDiffReadFailed"),
                );
                return;
              }
              setDiffError(null);
              setDiff(result.diff);
              setDiffBinary(result.binary);
            })
        : selected.untracked
          ? ipc.readFile(project.id, selected.relativePath).then((result) => {
              if (cancelled) return;
              if (!result.ok) {
                setDiff("");
                setDiffError(result.error);
                return;
              }
              const file = result.file;
              // content 缺失表示图片 / PDF / 二进制文件
              if (file.content === undefined) {
                setDiff("");
                setDiffBinary(true);
                return;
              }
              setDiffError(null);
              setDiff(file.content);
              setDiffBinary(false);
              setDiffTruncated(Boolean(file.truncated));
            })
          : ipc
              .getGitDiff(
                project.id,
                selected.relativePath,
                selected.staged,
                selected.originalPath,
              )
              .then((result) => {
                if (cancelled) return;
                if (!result.ok) {
                  setDiff("");
                  setDiffError(
                    result.error ??
                      t("workspaces.git.errors.diffReadFailed"),
                  );
                  return;
                }
                setDiffError(null);
                setDiff(result.diff);
                setDiffBinary(result.binary);
              });

    request
      .catch((err) => {
        // 静默刷新失败时保留已有 diff，避免偶发错误把内容清空
        if (!cancelled && selectionChanged) {
          setDiff("");
          setDiffError(toMessage(err));
        }
      })
      .finally(() => {
        // 静默刷新时 loading 本来就是 false，setState 会自动 bail；
        // 这里无条件清理也能覆盖 StrictMode 下 effect 二次执行的场景
        if (!cancelled) setDiffLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // status 变化同样重新拉取：外部修改 / 刷新后选中文件的 diff 不能停留在旧内容
  }, [project.id, selectionKey, selected, status, t]);

  // 文件被提交 / 取消暂存后可能从列表消失，或从未跟踪变成已暂存。
  // 提交里的文件不属于工作区状态，不参与这里的同步。
  useEffect(() => {
    if (!selected || selected.kind !== "worktree" || !status?.available) {
      return;
    }
    const entry = filesByPath.get(selected.relativePath);
    if (!entry) {
      setSelected(null);
      return;
    }
    const nextUntracked = entry.untracked;
    const nextStaged = nextUntracked ? false : entry.indexStatus !== null;
    const nextOriginalPath = entry.originalPath;
    if (
      nextUntracked !== selected.untracked ||
      nextStaged !== selected.staged ||
      nextOriginalPath !== selected.originalPath
    ) {
      setSelected({
        kind: "worktree",
        relativePath: selected.relativePath,
        staged: nextStaged,
        untracked: nextUntracked,
        ...(nextOriginalPath ? { originalPath: nextOriginalPath } : {}),
      });
    }
  }, [status, selected, filesByPath]);

  // ==========================================================================
  // 渲染
  // ==========================================================================

  if (!status) {
    return <LoadingState size="compact" className="h-full" />;
  }

  if (!status.available) {
    return (
      <GitInitPanel
        status={status}
        initBusy={Boolean(busy.init)}
        onInit={() => void init()}
      />
    );
  }

  /** 当前分支是否已有 upstream；没有时「推送」会顺带建立跟踪 */
  const hasUpstream = Boolean(
    branches.find((branch) => branch.current)?.upstream,
  );
  const canPush =
    status.hasHead &&
    !status.detached &&
    Boolean(status.branch) &&
    !operationBusy &&
    !status.inProgress &&
    (status.ahead > 0 || !hasUpstream);
  /** 分支列表未加载出来时不做判断，交给主进程给出明确错误 */
  const canPull =
    status.hasHead &&
    !status.detached &&
    !operationBusy &&
    !status.inProgress &&
    (branches.length === 0 || hasUpstream);

  const discardPicked = () => {
    const files = status.files.filter((file) =>
      discardablePicks.has(file.relativePath),
    );
    void discard(files);
  };

  /** 变更分组只关心工作区选中；提交里的文件不会高亮变更行 */
  const worktreeSelected = selected?.kind === "worktree" ? selected : null;
  const selectedEntry = worktreeSelected
    ? (filesByPath.get(worktreeSelected.relativePath) ?? null)
    : null;
  const selectedDeleted =
    selectedEntry?.worktreeStatus === "deleted" ||
    selectedEntry?.indexStatus === "deleted";

  /** 顶栏路径：提交文件带上短哈希，避免和工作区同名文件混淆 */
  const selectionLabel = selected
    ? selected.kind === "commit"
      ? `${selected.shortHash} · ${selected.relativePath}`
      : selected.relativePath
    : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* 进行中的多步操作：优先于一切其它操作，先让用户收尾 */}
      {status.inProgress && (
        <OperationBanner
          inProgress={status.inProgress}
          operationBusy={operationBusy}
          continueBusy={Boolean(busy.continue)}
          abortBusy={Boolean(busy.abort)}
          onContinue={() => void continueOperation()}
          onAbort={() => void abortOperation()}
        />
      )}

      {/* 顶栏：分支 / 批量操作 */}
      <div className="ws-toolbar">
        <BranchSelector
          status={status}
          branches={branches}
          operationBusy={operationBusy}
          onRequestCheckout={requestCheckout}
        />

        <div className="ws-toolbar-divider" />

        <GitOperationToolbar
          status={status}
          staged={staged}
          unstaged={unstaged}
          untracked={untracked}
          stagePicks={stagePicks}
          unstagePicks={unstagePicks}
          discardablePicks={discardablePicks}
          canPull={canPull}
          canPush={canPush}
          hasUpstream={hasUpstream}
          hasBranches={branches.length > 0}
          operationBusy={operationBusy}
          pullBusy={Boolean(busy.pull)}
          pushBusy={Boolean(busy.push)}
          loading={loading}
          onRefresh={onRefresh}
          onStage={stage}
          onUnstage={unstage}
          onDiscardPicked={discardPicked}
          onNewBranch={() => setNewBranchOpen(true)}
          onPull={pull}
          onPush={push}
        />
      </div>

      <div className="flex min-h-0 flex-1">
        {/* 左：变更 + 历史 */}
        <aside className="flex w-side-panel shrink-0 flex-col border-r border-border">
          {/* 变更列表：占剩余空间，独立滚动 */}
          <FileGroups
            changes={changes}
            conflicted={conflicted}
            staged={staged}
            workingFiles={workingFiles}
            selected={worktreeSelected}
            busy={operationBusy}
            collapsedGroups={collapsedGroups}
            onToggleGroup={toggleGroup}
            onSelect={setSelected}
            stagePicks={stagePicks}
            setStagePicks={setStagePicks}
            unstagePicks={unstagePicks}
            setUnstagePicks={setUnstagePicks}
            onStage={stage}
            onUnstage={unstage}
            onDiscard={discard}
          />

          {/* 最近提交：展开时固定为父高度的 1/3，折叠后只留标题 */}
          <CommitHistory
            projectId={project.id}
            commits={commits}
            status={status}
            branches={branches}
            selected={selected?.kind === "commit" ? selected : null}
            onSelectFile={selectCommitFile}
            collapsed={isCollapsed("commits")}
            onToggleCollapsed={toggleCommitsCollapsed}
          />
        </aside>

        {/* 右：diff + 提交 */}
        <div className="flex min-w-0 flex-1 flex-col">
          <DiffViewer
            selected={selected}
            selectionLabel={selectionLabel}
            selectedDeleted={selectedDeleted}
            changes={changes}
            onOpenFile={onOpenFile}
            diff={diff}
            diffLoading={diffLoading}
            diffError={diffError}
            diffBinary={diffBinary}
            diffNewFile={diffNewFile}
            diffTruncated={diffTruncated}
            hasDiff={hasDiff}
          />

          {/* 提交区：与会话页输入框共用同一套外观（纸面 / 描边 / 聚焦光晕） */}
          {changes > 0 && (
            <CommitBox
              projectId={project.id}
              commitBoxRef={commitBoxRef}
              commitTextRef={commitTextRef}
              stagedCount={staged.length}
              hasMessage={hasMessage}
              generatingMessage={generatingMessage}
              canGenerate={canGenerate}
              canCommit={canCommit}
              commitBusy={Boolean(busy.commit)}
              commitError={commitError}
              commitOutput={commitOutput}
              checkoutAfterCommit={checkoutAfterCommit}
              onCancelCheckoutAfterCommit={() => setCheckoutAfterCommit(null)}
              onCommit={() => void commit()}
              onGenerate={() => void generateMessage()}
              onNonEmptyChange={setHasMessage}
            />
          )}
        </div>
      </div>

      {/* 有未提交变更时切换分支的确认 */}
      <SwitchBranchDialog
        branchToCheckout={branchToCheckout}
        changes={changes}
        operationBusy={operationBusy}
        checkoutBusy={Boolean(busy.checkout)}
        onClose={() => setBranchToCheckout(null)}
        onCommitThenSwitch={() => {
          setCheckoutAfterCommit(branchToCheckout);
          setBranchToCheckout(null);
          focusCommitBox();
        }}
        onSwitchNow={(branch) => void checkout(branch)}
      />

      {/* 新建分支 */}
      <NewBranchDialog
        open={newBranchOpen}
        name={newBranchName}
        onNameChange={setNewBranchName}
        operationBusy={operationBusy}
        createBusy={Boolean(busy.createBranch)}
        onClose={() => setNewBranchOpen(false)}
        onCancel={() => {
          setNewBranchOpen(false);
          setNewBranchName("");
        }}
        onCreate={() => void createBranch(newBranchName)}
      />
    </div>
  );
}
