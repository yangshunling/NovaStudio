/**
 * Git IPC：工作区 Git 面板的读写操作
 *
 * 所有路径参数都是相对工作区根目录的相对路径；服务层会做越界校验。
 */

import { getDbContext } from "../../db/default-context";
import { getProject } from "../../db/repositories/projects";
import {
  abortOperation,
  checkoutBranch,
  commitChanges,
  continueOperation,
  createBranch,
  discardPaths,
  initRepository,
  invalidateGitCaches,
  listBranches,
  pullBranch,
  pushBranch,
  readCommitFileDiff,
  readCommitFiles,
  readDiff,
  readLog,
  readStatusDetail,
  stagePaths,
  unstagePaths,
} from "../../git/detail";
import { generateCommitMessage } from "../../git/message";
import { handle } from "../register";
import { t } from "../../i18n";

function projectCwd(projectId: string): string {
  const project = getProject(getDbContext(), projectId);
  if (!project?.cwd) throw new Error(t("workspaces.errors.workspaceNotFound"));
  return project.cwd;
}

/** 执行会改变工作区 / 索引状态的 Git 写操作，结束后立即失效状态缓存 */
function mutate<T>(projectId: string, run: (cwd: string) => Promise<T>): Promise<T> {
  const cwd = projectCwd(projectId);
  return run(cwd).finally(() => invalidateGitCaches(cwd));
}

export function registerGitHandlers(): void {
  handle("git:statusDetail", ({ projectId }) =>
    readStatusDetail(projectCwd(projectId)),
  );
  handle("git:branches", ({ projectId }) =>
    listBranches(projectCwd(projectId)),
  );
  handle("git:log", ({ projectId, limit }) =>
    readLog(projectCwd(projectId), limit),
  );
  handle("git:commitFiles", ({ projectId, hash }) =>
    readCommitFiles(projectCwd(projectId), hash),
  );
  handle("git:diff", ({ projectId, relativePath, staged, originalPath }) =>
    readDiff(projectCwd(projectId), relativePath, staged, originalPath),
  );
  handle("git:commitFileDiff", ({ projectId, hash, relativePath, oldPath }) =>
    readCommitFileDiff(projectCwd(projectId), hash, relativePath, oldPath),
  );
  handle("git:stage", ({ projectId, paths }) =>
    mutate(projectId, (cwd) => stagePaths(cwd, paths)),
  );
  handle("git:unstage", ({ projectId, paths, originalPaths }) =>
    mutate(projectId, (cwd) => unstagePaths(cwd, paths, originalPaths)),
  );
  handle("git:commit", ({ projectId, message }) =>
    mutate(projectId, (cwd) => commitChanges(cwd, message)),
  );
  handle("git:generateCommitMessage", ({ projectId }) =>
    generateCommitMessage(projectCwd(projectId)),
  );
  handle("git:checkoutBranch", ({ projectId, branch }) =>
    mutate(projectId, (cwd) => checkoutBranch(cwd, branch)),
  );
  handle("git:createBranch", ({ projectId, name }) =>
    mutate(projectId, (cwd) => createBranch(cwd, name)),
  );
  handle("git:init", ({ projectId }) =>
    mutate(projectId, (cwd) => initRepository(cwd)),
  );
  handle("git:push", ({ projectId, branch }) =>
    mutate(projectId, (cwd) => pushBranch(cwd, branch)),
  );
  handle("git:pull", ({ projectId }) =>
    mutate(projectId, (cwd) => pullBranch(cwd)),
  );
  handle("git:discard", ({ projectId, paths }) =>
    mutate(projectId, (cwd) => discardPaths(cwd, paths)),
  );
  handle("git:continueOperation", ({ projectId }) =>
    mutate(projectId, (cwd) => continueOperation(cwd)),
  );
  handle("git:abortOperation", ({ projectId }) =>
    mutate(projectId, (cwd) => abortOperation(cwd)),
  );
}
