/**
 * Git 面板的写操作 Hook。
 *
 * 所有写操作统一走 runGitAction 模板（busy 状态 + ipc 调用 + toast 反馈），
 * 并按操作名分别记录 busy，避免自动生成提交信息与暂存等操作互相阻塞。
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import type { Project } from "@shared/types";
import type { GitFileStatus, GitStatusDetail } from "@shared/git";
import { ipc } from "../../../lib/ipc";
import { toMessage } from "../../../lib/utils";
import { toast } from "../../../stores/toast";
import { confirmDialog } from "../../../stores/confirm";
import { useT } from "../../../i18n";
import { dropPaths } from "./pathSets";
import type { CommitTextareaHandle, SelectedFile } from "./types";

type GitActionResult = { ok: boolean; error?: string; output?: string } | null;

interface UseGitActionsOptions {
  project: Project;
  status: GitStatusDetail | null;
  staged: GitFileStatus[];
  selected: SelectedFile | null;
  hasMessage: boolean;
  /** 当前工作区变更数，用于判断切分支前是否需要确认 */
  changes: number;
  onRefresh: () => void;
  onAfterMutation: () => void;
  clearCommitText: () => void;
  setHasMessage: Dispatch<SetStateAction<boolean>>;
  commitTextRef: RefObject<CommitTextareaHandle>;
  setSelected: Dispatch<SetStateAction<SelectedFile | null>>;
  setStagePicks: Dispatch<SetStateAction<Set<string>>>;
  setUnstagePicks: Dispatch<SetStateAction<Set<string>>>;
  setBranchToCheckout: Dispatch<SetStateAction<string | null>>;
  setCheckoutAfterCommit: Dispatch<SetStateAction<string | null>>;
  setNewBranchOpen: Dispatch<SetStateAction<boolean>>;
  setNewBranchName: Dispatch<SetStateAction<string>>;
  setCommitError: Dispatch<SetStateAction<string | null>>;
  setCommitOutput: Dispatch<SetStateAction<string | null>>;
  checkoutAfterCommit: string | null;
}

export function useGitActions({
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
}: UseGitActionsOptions) {
  const t = useT();
  /** 按操作名独立记录忙状态；generateMessage 不阻塞其它 Git 操作 */
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const busyRef = useRef<Record<string, boolean>>({});

  const updateBusy = useCallback((name: string, active: boolean) => {
    const current = busyRef.current;
    if (Boolean(current[name]) === active) return;
    const next = { ...current };
    if (active) next[name] = true;
    else delete next[name];
    busyRef.current = next;
    setBusy(next);
  }, []);

  /** 除自动生成提交信息外，同一时间只允许一个 Git 写操作 */
  const hasActiveAction = () => {
    for (const [name, active] of Object.entries(busyRef.current)) {
      if (active && name !== "generateMessage") return true;
    }
    return false;
  };

  const operationBusy = Object.entries(busy).some(
    ([name, active]) => active && name !== "generateMessage",
  );
  const generatingMessage = Boolean(busy.generateMessage);

  const canCommit =
    hasMessage &&
    staged.length > 0 &&
    !operationBusy &&
    !generatingMessage &&
    status?.available === true &&
    // merge 冲突解决后可以直接提交；rebase / cherry-pick 等应走「继续」
    (!status.inProgress || status.inProgress.kind === "merge");
  /** 只有存在暂存内容时才值得生成；生成期间不与自身并行 */
  const canGenerate =
    staged.length > 0 &&
    !generatingMessage &&
    status?.available === true;

  /** canCommit 依赖 hasMessage；键盘快捷键可能在状态提交前触发，用 ref 取最新值 */
  const canCommitRef = useRef(false);
  canCommitRef.current = canCommit;

  /** 生成请求返回时用来确认工作区没被切走 */
  const projectIdRef = useRef(project.id);

  /** 生成结果返回时若已切走工作区，丢弃旧的生成忙状态 */
  useEffect(() => {
    projectIdRef.current = project.id;
    updateBusy("generateMessage", false);
  }, [project.id, updateBusy]);

  /**
   * 所有 Git 操作共享的模板：busy 状态 + ipc 调用 + toast 反馈。
   * 错误后处理（如 discard 失败也要刷新）、错误文案/超时、catch 分支
   * 可按需覆盖，避免每个函数都复制 15 行 try/finally 模板。
   *
   * errorResultHandler 存在时，result.ok === false 不再自动 toast.error，
   * 交给调用方处理（commit 需要把错误塞进 setCommitError 让 UI 显示）。
   */
  async function runGitAction(
    name: string,
    ipcCall: () => Promise<GitActionResult>,
    onSuccess: () => void | Promise<void>,
    options: {
      errorMsg?: string;
      errorTimeout?: number;
      errorAfter?: () => void;
      successMsg?: string;
      successTimeout?: number;
      catchHandler?: (err: unknown) => void;
      errorResultHandler?: (result: NonNullable<GitActionResult>) => void;
    } = {},
  ) {
    if (hasActiveAction() || busyRef.current[name]) return;
    updateBusy(name, true);
    try {
      const result = await ipcCall();
      if (!result?.ok) {
        if (options.errorResultHandler) {
          options.errorResultHandler(result ?? { ok: false });
        } else {
          toast.error(
            result?.error ?? options.errorMsg ?? "操作失败",
            options.errorTimeout ?? 6000,
          );
        }
        options.errorAfter?.();
        return;
      }
      if (options.successMsg) {
        toast.success(options.successMsg, options.successTimeout ?? 4000);
      }
      await onSuccess();
    } catch (err) {
      if (options.catchHandler) {
        options.catchHandler(err);
      } else {
        toast.error(toMessage(err), 5000);
      }
    } finally {
      updateBusy(name, false);
    }
  }

  const checkout = async (branch: string) => {
    await runGitAction(
      "checkout",
      () => ipc.checkoutGitBranch(project.id, branch),
      () => {
        setSelected(null);
        clearCommitText();
        setCommitError(null);
        onAfterMutation();
      },
      {
        errorMsg: t("workspaces.git.errors.checkoutFailed"),
        errorTimeout: 6000,
        successMsg: t("workspaces.git.switchedTo", { branch }),
      },
    );
  };

  const requestCheckout = (branch: string) => {
    if (hasActiveAction() || !status?.available || branch === status.branch)
      return;
    if (changes > 0) {
      setBranchToCheckout(branch);
      return;
    }
    void checkout(branch);
  };

  const createBranch = async (newBranchName: string) => {
    if (!newBranchName.trim() || hasActiveAction()) return;
    const name = newBranchName.trim();
    await runGitAction(
      "createBranch",
      () => ipc.createGitBranch(project.id, name),
      () => {
        setNewBranchOpen(false);
        setNewBranchName("");
        setSelected(null);
        clearCommitText();
        onAfterMutation();
      },
      {
        errorMsg: t("workspaces.git.errors.createBranchFailed"),
        errorTimeout: 6000,
        successMsg: t("workspaces.git.createdAndSwitched", { branch: name }),
      },
    );
  };

  const stage = async (paths: string[]) => {
    if (paths.length === 0 || hasActiveAction()) return;
    await runGitAction(
      "stage",
      () => ipc.stageGitPaths(project.id, paths),
      () => {
        setStagePicks((prev) => dropPaths(prev, paths));
        if (
          selected?.kind === "worktree" &&
          paths.includes(selected.relativePath)
        ) {
          setSelected({
            kind: "worktree",
            relativePath: selected.relativePath,
            staged: true,
            untracked: false,
            ...(selected.originalPath
              ? { originalPath: selected.originalPath }
              : {}),
          });
        }
        onRefresh();
      },
      {
        errorMsg: t("workspaces.git.stageFailed"),
        errorTimeout: 6000,
      },
    );
  };

  const unstage = async (paths: string[]) => {
    if (paths.length === 0 || hasActiveAction()) return;
    // 已暂存重命名同时涉及新路径与原路径，原路径要一起复位
    const originalPaths = paths
      .map(
        (path) =>
          status?.available
            ? status.files.find((file) => file.relativePath === path)
                ?.originalPath
            : undefined,
      )
      .filter((path): path is string => Boolean(path));
    await runGitAction(
      "unstage",
      () => ipc.unstageGitPaths(project.id, paths, originalPaths),
      () => {
        setUnstagePicks((prev) => dropPaths(prev, paths));
        if (
          selected?.kind === "worktree" &&
          paths.includes(selected.relativePath)
        ) {
          setSelected({
            kind: "worktree",
            relativePath: selected.relativePath,
            staged: false,
            untracked: false,
          });
        }
        onRefresh();
      },
      {
        errorMsg: t("workspaces.git.unstageFailed"),
        errorTimeout: 6000,
      },
    );
  };

  const discard = async (files: GitFileStatus[]) => {
    if (files.length === 0 || hasActiveAction()) return;
    if (status?.inProgress) {
      toast.info(t("workspaces.git.operationInProgressHint"));
      return;
    }

    const uniquePaths = [...new Set(files.map((file) => file.relativePath))];
    /** 新增 / 复制 / 未跟踪：放弃意味着从磁盘删除，而不是还原内容 */
    const isDelete = (file: GitFileStatus) =>
      file.untracked ||
      file.indexStatus === "added" ||
      file.indexStatus === "copied";
    const deleteOnly = files.every(isDelete);
    const hasDelete = files.some(isDelete);
    const target =
      uniquePaths.length === 1
        ? (uniquePaths[0].split("/").pop() ?? uniquePaths[0])
        : t("workspaces.git.fileCount", { count: uniquePaths.length });

    const confirmed = await confirmDialog({
      title: deleteOnly
        ? t("workspaces.git.discardDeleteTitle", { name: target })
        : t("workspaces.git.discardTitle", { name: target }),
      message: deleteOnly
        ? t("workspaces.git.discardDeleteOnly")
        : hasDelete
          ? t("workspaces.git.discardMixed")
          : t("workspaces.git.discardTracked"),
      confirmLabel: deleteOnly
        ? t("workspaces.git.discardButtonDelete")
        : hasDelete
          ? t("workspaces.git.discardButtonAndDelete")
          : t("workspaces.git.discardButton"),
      tone: "danger",
    });
    if (!confirmed) return;

    await runGitAction(
      "discard",
      () => ipc.discardGitPaths(project.id, uniquePaths),
      () => {
        setSelected(null);
        // 放弃单个文件改动不应清掉正在编写的提交说明
        setCommitError(null);
        setCommitOutput(null);
        setStagePicks(new Set());
        setUnstagePicks(new Set());
        onAfterMutation();
      },
      {
        errorMsg: t("workspaces.git.discardFailed"),
        errorTimeout: 8000,
        errorAfter: () => {
          // discard 失败也要刷新：文件列表可能已部分被还原
          setSelected(null);
          onRefresh();
        },
        successMsg: deleteOnly
          ? t("workspaces.git.discardedFiles")
          : t("workspaces.git.discardedChanges"),
      },
    );
  };

  const continueOperation = async () => {
    if (hasActiveAction() || !status?.inProgress) return;
    await runGitAction(
      "continue",
      () => ipc.continueGitOperation(project.id),
      () => {
        setSelected(null);
        clearCommitText();
        setCommitError(null);
        setCommitOutput(null);
        setStagePicks(new Set());
        setUnstagePicks(new Set());
        onAfterMutation();
      },
      {
        errorMsg: t("workspaces.git.errors.continueFailed"),
        errorTimeout: 8000,
        errorAfter: () => {
          // rebase / cherry-pick 可能推进到下一个冲突：刷新让横幅与文件列表跟上
          setSelected(null);
          onAfterMutation();
        },
        successMsg: t("workspaces.git.continued"),
        catchHandler: (err) => toast.error(toMessage(err), 6000),
      },
    );
  };

  const abortOperation = async () => {
    if (hasActiveAction() || !status?.inProgress) return;
    const isBisect = status.inProgress.kind === "bisect";
    const confirmed = await confirmDialog({
      title: isBisect
        ? t("workspaces.git.bisectEndTitle")
        : t("workspaces.git.abortTitle"),
      message: isBisect
        ? t("workspaces.git.bisectEndMessage")
        : t("workspaces.git.abortMessage"),
      confirmLabel: isBisect
        ? t("workspaces.git.end")
        : t("workspaces.git.abort"),
      tone: "danger",
    });
    if (!confirmed) return;

    await runGitAction(
      "abort",
      () => ipc.abortGitOperation(project.id),
      () => {
        setSelected(null);
        clearCommitText();
        setCommitError(null);
        setCommitOutput(null);
        setStagePicks(new Set());
        setUnstagePicks(new Set());
        onAfterMutation();
      },
      {
        errorMsg: t("workspaces.git.errors.abortFailed"),
        errorTimeout: 8000,
        errorAfter: () => {
          setSelected(null);
          onAfterMutation();
        },
        successMsg: isBisect
          ? t("workspaces.git.bisectEnded")
          : t("workspaces.git.aborted"),
        catchHandler: (err) => toast.error(toMessage(err), 6000),
      },
    );
  };

  /** 根据已暂存差异生成提交信息；已有草稿时先确认再覆盖 */
  const generateMessage = async () => {
    if (!canGenerate || busyRef.current.generateMessage) return;
    if ((commitTextRef.current?.getText() ?? "").trim()) {
      const confirmed = await confirmDialog({
        title: t("workspaces.git.replaceMessageTitle"),
        message: t("workspaces.git.replaceMessageBody"),
        confirmLabel: t("workspaces.git.generateAndReplace"),
      });
      if (!confirmed) return;
    }

    const projectId = project.id;
    updateBusy("generateMessage", true);
    setCommitError(null);
    try {
      const result = await ipc.generateGitCommitMessage(projectId);
      // 生成期间可能已切换到别的工作区：结果不能落进当前面板
      if (projectIdRef.current !== projectId) return;
      if (!result.ok || !result.message) {
        toast.error(
          result.error ?? t("workspaces.git.generateFailed"),
          6000,
        );
        return;
      }
      commitTextRef.current?.setText(result.message);
      setHasMessage(Boolean(result.message.trim()));
      requestAnimationFrame(() => commitTextRef.current?.focus());
    } catch (err) {
      if (projectIdRef.current === projectId) {
        toast.error(toMessage(err), 5000);
      }
    } finally {
      if (projectIdRef.current === projectId) {
        updateBusy("generateMessage", false);
      }
    }
  };

  const commit = async () => {
    const message = commitTextRef.current?.getText() ?? "";
    if (!canCommitRef.current || !message.trim()) return;
    await runGitAction(
      "commit",
      async () => {
        setCommitError(null);
        setCommitOutput(null);
        return await ipc.commitGit(project.id, message);
      },
      async () => {
        toast.success(t("workspaces.git.committed"));
        clearCommitText();
        setSelected(null);
        onRefresh();

        if (checkoutAfterCommit) {
          const target = checkoutAfterCommit;
          setCheckoutAfterCommit(null);
          // 提交成功后接力切换分支：先释放 commit 忙状态，避免被操作互斥拦截
          updateBusy("commit", false);
          await checkout(target);
        }
      },
      {
        // commit 失败不走 toast，把错误塞进 setCommitError 让 UI 显示
        errorResultHandler: (result) => {
          setCommitError(result.error ?? t("workspaces.git.commitFailedToast"));
          setCommitOutput(result.output ?? null);
        },
        catchHandler: (err) => setCommitError(toMessage(err)),
      },
    );
  };

  const push = async () => {
    if (!status?.branch || status.detached || hasActiveAction()) return;
    const branch = status.branch;
    await runGitAction(
      "push",
      () => ipc.pushGitBranch(project.id, branch),
      () => onRefresh(),
      {
        errorMsg: t("workspaces.git.errors.pushFailed"),
        errorTimeout: 6000,
        successMsg: t("workspaces.git.pushed"),
      },
    );
  };

  const pull = async () => {
    if (hasActiveAction()) return;
    await runGitAction(
      "pull",
      () => ipc.pullGitBranch(project.id),
      () => {
        setSelected(null);
        onAfterMutation();
      },
      {
        errorMsg: t("workspaces.git.errors.pullFailed"),
        errorTimeout: 6000,
        successMsg: t("workspaces.git.pulled"),
      },
    );
  };

  const init = async () => {
    await runGitAction(
      "init",
      () => ipc.initGitRepository(project.id),
      () => onAfterMutation(),
      {
        errorMsg: t("workspaces.git.errors.initFailed"),
        errorTimeout: 6000,
        successMsg: t("workspaces.git.initialized"),
      },
    );
  };

  return {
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
  };
}
