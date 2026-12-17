import type { workspaces as zh } from "../zh-CN/workspaces.ts";

/** workspaces namespace dictionary (English) */
export const workspaces: Record<keyof typeof zh, string> = {
  "workspaces.common.folder": "Folder",
  "workspaces.common.file": "File",

  "workspaces.git.status.untracked": "Untracked",
  "workspaces.git.status.added": "Added",
  "workspaces.git.status.modified": "Modified",
  "workspaces.git.status.deleted": "Deleted",
  "workspaces.git.status.renamed": "Renamed",
  "workspaces.git.status.copied": "Copied",
  "workspaces.git.status.conflicted": "Conflicted",
  "workspaces.git.status.changed": "Type changed",

  "workspaces.git.operation.merge": "Merging",
  "workspaces.git.operation.rebase": "Rebasing",
  "workspaces.git.operation.cherryPick": "Cherry-picking",
  "workspaces.git.operation.revert": "Reverting",
  "workspaces.git.operation.bisect": "Bisecting",
  "workspaces.git.operation.applying": "Applying patch",

  "workspaces.git.errors.notInstalled": "Git command not found",
  "workspaces.git.errors.notRepo": "This workspace is not a Git repository",
  "workspaces.git.errors.cannotLocateRepo": "Cannot locate the Git repository",
  "workspaces.git.errors.workspaceOutsideRepo":
    "The workspace is outside the repository directory",
  "workspaces.git.errors.statusReadFailed": "Cannot read Git status",
  "workspaces.git.errors.invalidCommitHash": "Invalid commit hash",
  "workspaces.git.errors.commitDiffReadFailed":
    "Cannot read the file diff for this commit",
  "workspaces.git.errors.diffTruncated": "… (diff too large, truncated)",
  "workspaces.git.errors.diffReadFailed": "Cannot read diff",
  "workspaces.git.errors.stagedDiffReadFailed":
    "Cannot read staged diff",
  "workspaces.git.errors.discardInProgress":
    "Continue or abort the current Git operation before discarding changes",
  "workspaces.git.errors.statusChanged":
    "File status changed. Refresh and try again.",
  "workspaces.git.errors.fileConflicted":
    "“{{path}}” has conflicts. Resolve them first.",
  "workspaces.git.errors.renameOriginalMissing":
    "Cannot determine the original path of the rename. Refresh and try again.",
  "workspaces.git.errors.discardFailed": "Failed to discard changes",
  "workspaces.git.errors.operationFailed": "Git operation failed",
  "workspaces.git.errors.commitMessageEmpty":
    "Commit message cannot be empty",
  "workspaces.git.errors.commitFailed":
    "Commit failed. Check whether there are staged changes.",
  "workspaces.git.errors.detachedPush":
    "Cannot push while in detached HEAD state",
  "workspaces.git.errors.pushFailed": "Push failed",
  "workspaces.git.errors.remoteListReadFailed": "Cannot read remotes",
  "workspaces.git.errors.noRemote": "No remote is configured for this repository",
  "workspaces.git.errors.noUpstream":
    "The current branch has no upstream. Push once to set one up.",
  "workspaces.git.errors.pullFailed": "Pull failed",
  "workspaces.git.errors.noOperationInProgress":
    "No Git operation is currently in progress",
  "workspaces.git.errors.bisectNoContinue":
    "Bisect does not support continue. Mark commits as good / bad or abort and start over.",
  "workspaces.git.errors.continueFailed": "Failed to continue operation",
  "workspaces.git.errors.abortFailed": "Failed to abort operation",
  "workspaces.git.errors.checkoutFailed":
    "Failed to switch branches (there may be uncommitted changes)",
  "workspaces.git.errors.createBranchFailed": "Failed to create branch",
  "workspaces.git.errors.initFailed": "Failed to initialize Git",
  "workspaces.git.errors.invalidPath": "Invalid file path",
  "workspaces.git.errors.pathMustBeRelative":
    "File path must be relative to the workspace",
  "workspaces.git.errors.pathOutsideWorkspace":
    "File path is outside the workspace",
  "workspaces.git.errors.invalidRemote": "Invalid remote name",
  "workspaces.git.errors.branchNameEmpty": "Branch name cannot be empty",
  "workspaces.git.errors.branchNameInvalid": "Invalid branch name",
  "workspaces.git.errors.unresolvedConflicts":
    "Resolve the remaining conflicts before generating a commit message",
  "workspaces.git.errors.noStagedChanges": "No staged changes",
  "workspaces.git.errors.promptTruncated": "… (truncated)",
  "workspaces.git.errors.emptyCommitMessage":
    "The model did not return a valid commit message. Try again.",
  "workspaces.git.message.providerName": "Generate commit message",
  "workspaces.git.message.changeFallback": "Changed",

  "workspaces.files.errors.notRegularFile": "Target is not a regular file",
  "workspaces.files.errors.previewTooLarge":
    "File is too large, preview was not generated",
  "workspaces.files.errors.missingPath": "Missing file path",
  "workspaces.files.errors.externallyModified":
    "The file was modified externally. Read it again before deciding whether to overwrite.",
  "workspaces.files.errors.editTooLarge":
    "Files over 2MB cannot be edited fully in Nova. Open them with a system application.",
  "workspaces.files.errors.binaryNotEditable":
    "Binary files cannot be edited",
  "workspaces.files.errors.writeTooLarge":
    "Files over 10MB cannot be saved in Nova",
  "workspaces.files.errors.notLocalImage": "Not a local image path",
  "workspaces.files.errors.emptyImagePath": "Image path is empty",
  "workspaces.files.errors.imageTooLarge":
    "Image is too large to embed in preview",
  "workspaces.files.errors.unsupportedImage": "Unsupported image format",
  "workspaces.files.errors.projectMissing":
    "The project does not exist or has no working directory configured",
  "workspaces.files.errors.pathOutsideProject":
    "File path is outside the project directory",
  "workspaces.files.errors.notFound": "File not found",
  "workspaces.files.errors.noPermissionRead":
    "Permission denied reading this file",
  "workspaces.files.errors.readFailed": "Failed to read file",
  "workspaces.files.errors.notFoundDeleted":
    "File not found; it may have been deleted",
  "workspaces.files.errors.noPermissionWrite":
    "Permission denied saving this file",
  "workspaces.files.errors.busy":
    "The file is in use by another program. Try again later.",
  "workspaces.files.errors.writeFailed": "Failed to save file",

  "workspaces.errors.workspaceNotFound": "Workspace not found",
  "workspaces.errors.deleteRootForbidden":
    "Cannot delete the workspace root directory",
  "workspaces.errors.fileGone": "The file or folder no longer exists",
  "workspaces.errors.deleteFailed": "Cannot delete {{target}}: {{error}}",
  "workspaces.errors.projectNameEmpty": "Workspace name cannot be empty",
  "workspaces.errors.projectDirInvalid":
    "The workspace directory does not exist or is not a folder",
  "workspaces.errors.projectDuplicateDir":
    "This directory is already the workspace “{{name}}”",
  "workspaces.errors.projectReorderInvalid":
    "Invalid workspace ordering parameters",
  "workspaces.errors.projectActiveRuns":
    "This workspace has running workflows. Stop them first.",
  "workspaces.errors.projectDeletingTaskCancelled":
    "The workspace is being deleted; the task was cancelled",

  "workspaces.dialog.pickDirectory": "Choose project folder",
  "workspaces.dialog.pickExternalFiles": "Reference external files",

  "workspaces.terminal.errors.cwdMissing":
    "Terminal working directory is not specified",
  "workspaces.terminal.errors.cwdNotWorkspace":
    "The terminal working directory does not belong to any registered workspace",
  "workspaces.terminal.errors.invalidId": "Invalid terminal ID",
  "workspaces.terminal.errors.limit":
    "Reached the limit of open terminals ({{count}})",
  "workspaces.terminal.errors.cwdNotFound":
    "Terminal working directory does not exist: {{cwd}}",

  "workspaces.viewer.errors.portNotFound":
    "Cannot determine the viewer service port",
  "workspaces.viewer.errors.containerMissing": "Viewer container is missing",
  "workspaces.viewer.errors.previewFailed": "Preview failed",
  "workspaces.viewer.errors.missingSource": "Missing file URL",
  "workspaces.viewer.errors.unsupportedSource": "Unsupported file URL",
  "workspaces.viewer.title": "Document Preview",

  "workspaces.fileDirty.label": "File “{{name}}”",
  "workspaces.fileDirty.fallbackLabel": "File changes",
  "workspaces.fileDirty.saveFailed": "Failed to save file",
  "workspaces.fileDirty.draftExpired":
    "The file draft has expired. Return to the file and try again.",
  "workspaces.fileDirty.untitled": "Untitled file",

  "workspaces.switch.running":
    "The current session is running. Wait for this turn to finish before switching workspaces.",
  "workspaces.switch.title": "Switch workspace?",
  "workspaces.switch.message":
    "After switching, the AI will start a new conversation context and will no longer remember what was discussed.\nThe old conversation stays in the session and will be marked as excluded from the current context.",
  "workspaces.switch.confirm": "Switch and reset context",

  "workspaces.fileChange.saveTitle": "Save changes to “{{name}}”?",
  "workspaces.fileChange.multiTitle": "{{count}} files have unsaved changes",
  "workspaces.fileChange.description":
    "These changes have not been saved. Unsaved content will be lost after closing or switching.",
  "workspaces.fileChange.cannotSaveInline": " (cannot be saved directly)",
  "workspaces.fileChange.name": "“{{name}}”",
  "workspaces.fileChange.blocked":
    "{{names}} cannot be saved directly. Cancel first and handle them in the editor.",
  "workspaces.fileChange.discard": "Don't Save",
  "workspaces.fileChange.saveAndClose": "Save and Close",

  "workspaces.filePreview.openExternalFailed":
    "Cannot open the file with the system application",
  "workspaces.filePreview.revealFailed":
    "Cannot show the file in the folder",
  "workspaces.filePreview.reloadedDisk": "Reloaded content from disk",
  "workspaces.filePreview.saved": "{{name}} saved",
  "workspaces.filePreview.truncatedSuffix": " · Truncated",
  "workspaces.filePreview.saving": "Saving…",
  "workspaces.filePreview.unsaved": "Unsaved",
  "workspaces.filePreview.savedState": "Saved",
  "workspaces.filePreview.exitEdit": "Exit Editing",
  "workspaces.filePreview.editSource": "Edit source",
  "workspaces.filePreview.previewDraft": "Preview current draft",
  "workspaces.filePreview.split": "Split",
  "workspaces.filePreview.splitTitle": "Edit on the left, live preview on the right",
  "workspaces.filePreview.previewHtml": "Preview HTML page",
  "workspaces.filePreview.previewSvg": "Preview SVG image",
  "workspaces.filePreview.previewMarkdown": "Preview Markdown",
  "workspaces.filePreview.viewSourceHtml": "View HTML source",
  "workspaces.filePreview.viewSourceSvg": "View SVG source",
  "workspaces.filePreview.viewSourceMarkdown": "View Markdown source",
  "workspaces.filePreview.reread": "Reload file",
  "workspaces.filePreview.revealInFolder": "Show in Folder",
  "workspaces.filePreview.openExternal": "Open with System Default",
  "workspaces.filePreview.closePreview": "Close preview",
  "workspaces.filePreview.externalModifiedSaveCancelled":
    "The file on disk was modified externally. Save was cancelled and external content was not overwritten.",
  "workspaces.filePreview.externalModified":
    "The file on disk was modified externally.",
  "workspaces.filePreview.reloadDiscard": "Reload (discard my changes)",
  "workspaces.filePreview.keepOverwrite": "Keep my changes and overwrite",
  "workspaces.filePreview.truncatedBanner":
    "The file is large, so only the first 2MB is previewed. Open it with the system default application for the full content.",
  "workspaces.filePreview.loadingFile": "Reading file",
  "workspaces.filePreview.openFailed": "Unable to open file",
  "workspaces.filePreview.editContent": "Edit content",
  "workspaces.filePreview.ctrlSSave": "Ctrl+S to save",
  "workspaces.filePreview.mediaPlayFailed": "Cannot play this {{kind}}",
  "workspaces.filePreview.mediaAudio": "audio",
  "workspaces.filePreview.mediaVideo": "video",
  "workspaces.filePreview.mediaCodecHint":
    "Chromium may not support the codec used by this file (such as HEVC / AC-3). Try playing it with the system default application.",
  "workspaces.filePreview.imageLoadFailed": "Unable to load image",
  "workspaces.filePreview.imageLoadFailedDetail":
    "The image may be corrupted or the preview protocol failed temporarily. Retry or open it with the system default application.",
  "workspaces.filePreview.officePreviewFailed":
    "Cannot preview this document inline",
  "workspaces.filePreview.officeViewerLoadFailedWithError":
    "Document viewer failed to load: {{error}}",
  "workspaces.filePreview.officeViewerLoadFailed":
    "Document viewer failed to load. Try opening it with the system default application.",
  "workspaces.filePreview.noBuiltinPreview":
    "This file type does not support built-in preview",
  "workspaces.filePreview.canOpenExternal":
    "You can open it with the system default application",
  "workspaces.filePreview.svgRenderFailed": "Unable to render SVG",
  "workspaces.filePreview.svgRenderFailedDetail":
    "The SVG source may contain errors. Switch back to the source view to inspect it.",
  "workspaces.filePreview.pdfLoadFailed": "Unable to load PDF",
  "workspaces.filePreview.pdfLoading": "Loading PDF",
  "workspaces.filePreview.pdfFallbackDetail":
    "Document viewer is unavailable; falling back to the built-in viewer",

  "workspaces.officeViewer.serviceNotStarted":
    "Viewer service is not started",
  "workspaces.officeViewer.loadFailed": "Failed to load preview component",
  "workspaces.officeViewer.loadTimeout": "Preview component load timed out",
  "workspaces.officeViewer.parsing": "Parsing document",
  "workspaces.officeViewer.unavailable": "Unable to load document viewer",

  "workspaces.preview.fontLoadFailed": "Failed to load font",
  "workspaces.preview.fontLoadFailedDetail":
    "The file may be corrupted or use a font format Chromium does not support.",
  "workspaces.preview.fontLoading": "Loading font…",
  "workspaces.preview.fontLoaded":
    "Font loaded. Here is how it renders at different sizes.",
  "workspaces.preview.fontSampleTitle": "Aa Font",
  "workspaces.preview.subtitleCount": "{{count}} subtitles",
  "workspaces.preview.subtitleTotal": "Total duration {{time}}",
  "workspaces.preview.readFailed": "Unable to read file",
  "workspaces.preview.readingHeader": "Reading file header…",
  "workspaces.preview.hexTitle": "Hex Preview",
  "workspaces.preview.hexShown": "Showing first {{shown}}",
  "workspaces.preview.hexShownTotal":
    "Showing first {{shown}} / {{total}} total",

  "workspaces.terminal.restarting": "[Restarting terminal…]",
  "workspaces.terminal.zoomOut": "Decrease terminal font size",
  "workspaces.terminal.zoomIn": "Increase terminal font size",
  "workspaces.terminal.startFailed": "Failed to start",
  "workspaces.terminal.exited": "Terminal exited ({{code}})",
  "workspaces.terminal.restart": "Restart",
  "workspaces.terminal.startError": "Failed to start terminal: {{error}}",
  "workspaces.terminal.copySelection": "Copy Selection",
  "workspaces.terminal.paste": "Paste",
  "workspaces.terminal.clear": "Clear",
  "workspaces.terminal.menuZoomIn": "Increase Font Size",
  "workspaces.terminal.menuZoomOut": "Decrease Font Size",
  "workspaces.terminal.showWorkspaceFiles": "Show workspace files",

  "workspaces.list.alreadyExists":
    "This directory is already the workspace “{{name}}”",
  "workspaces.list.createFailed": "Failed to create workspace",
  "workspaces.list.created": "Workspace “{{name}}” created",
  "workspaces.list.deleteTitle": "Delete workspace “{{name}}”?",
  "workspaces.list.deleteMessage":
    "The following under this workspace will also be removed:\n· Sessions\n· Workflows and their run history\n· .novastudio artifacts\n\nThe workspace directory itself will not be deleted. This action cannot be undone.",
  "workspaces.list.deleted": "Workspace “{{name}}” deleted",
  "workspaces.list.dirMissing": "The workspace directory does not exist",
  "workspaces.list.title": "Workspaces",
  "workspaces.list.loading": "Loading workspaces",
  "workspaces.list.new": "New Workspace",
  "workspaces.list.localDir": "Local directory",
  "workspaces.list.lazyRead": "Load on demand",
  "workspaces.list.searchPlaceholder": "Search workspace name / path",
  "workspaces.list.filterEmpty": "No workspaces match “{{query}}”",
  "workspaces.list.selectTitle": "Select a workspace",
  "workspaces.list.selectDesc":
    "Choose a directory on the left to view files and Git changes.",
  "workspaces.list.openTerminal": "Open Terminal",
  "workspaces.list.openWorkspace": "Open Workspace",
  "workspaces.list.delete": "Delete Workspace",
  "workspaces.list.emptyTitle": "Register a workspace first",
  "workspaces.list.emptyDesc":
    "A workspace is a local root directory, such as a code repository, an Excel data folder, or a knowledge base directory. Once registered, you can browse all files, preview content, and run Git operations.",
  "workspaces.list.emptyAction": "Choose a Folder",
  "workspaces.list.defaultName": "New Workspace",

  "workspaces.console.filesTab": "Files",

  "workspaces.files.referenced": "Referenced in chat input",
  "workspaces.files.revealFailed": "Cannot show the file in the folder",
  "workspaces.files.deleteTitle": "Delete {{target}} “{{name}}”?",
  "workspaces.files.deleteDirContents":
    "The folder and all of its contents",
  "workspaces.files.deleteMessage":
    "{{path}}\n\n{{target}} will be moved to the system trash. {{dirty}}",
  "workspaces.files.deleteDirtyNote":
    "\n\nNote: {{names}} also have unsaved changes, which will be lost after deletion.",
  "workspaces.files.deleteDirtyNotePanel":
    "\n\nNote: {{names}} also have unsaved changes, and those changes will be lost after deletion.",
  "workspaces.files.deleteDirtyName": "“{{name}}”",
  "workspaces.files.deleteMoreSuffix": " and more",
  "workspaces.files.deleted": "Deleted {{name}}",
  "workspaces.files.filterPlaceholder": "Filter loaded files",
  "workspaces.files.refreshTree": "Refresh file tree",
  "workspaces.files.loadingDir": "Reading directory",
  "workspaces.files.filterEmpty":
    "No files in loaded directories match “{{query}}”",
  "workspaces.files.filterTruncated":
    "Showing the first {{shown}} of {{total}} results",
  "workspaces.files.emptyDir": "Empty directory",
  "workspaces.files.resizeTreeAria": "Resize file tree",
  "workspaces.files.resizeTreeTitle": "Drag to resize the file tree",
  "workspaces.files.emptyPreviewTitle": "Select a file on the left to preview",
  "workspaces.files.emptyPreviewDesc":
    "Text, Markdown, CSV, images, and PDFs can be viewed in the app; binary files such as Office documents are opened with system applications.",
  "workspaces.files.treeAria": "Workspace files",
  "workspaces.files.referenceToInput": "Reference in Input",
  "workspaces.files.revealInFolder": "Show in Folder",
  "workspaces.files.deleteFolder": "Delete Folder",
  "workspaces.files.deleteFile": "Delete File",
  "workspaces.files.dirChangeCount": "{{count}} files changed",
  "workspaces.files.readFailed": "Failed to read: {{error}}",
  "workspaces.files.unsaved": "Unsaved",
  "workspaces.files.unsavedTitle": "Has unsaved changes",
  "workspaces.files.close": "Close",
  "workspaces.files.closeTabAria": "Close {{name}}",
  "workspaces.files.closeAll": "Close All",
  "workspaces.files.closeOthers": "Close Others",
  "workspaces.files.closeLeft": "Close to the Left",
  "workspaces.files.closeRight": "Close to the Right",

  "workspaces.panel.resizeAria": "Resize workspace panel",
  "workspaces.panel.resizeTitle":
    "Drag to resize the workspace panel; double-click to reset",
  "workspaces.panel.hide": "Hide workspace files",
  "workspaces.panel.noWorkspace": "No workspace selected",
  "workspaces.panel.openExplorer": "Open in File Explorer",
  "workspaces.panel.noWorkspaceDesc":
    "Select a workspace to view its files here",
  "workspaces.panel.loading": "Reading workspace",
  "workspaces.panel.loadFailed": "Cannot read workspace files",
  "workspaces.panel.empty": "Workspace is empty",

  "workspaces.git.switchedTo": "Switched to {{branch}}",
  "workspaces.git.createdAndSwitched": "Created and switched to {{branch}}",
  "workspaces.git.stageFailed": "Failed to stage",
  "workspaces.git.unstageFailed": "Failed to unstage",
  "workspaces.git.operationInProgressHint":
    "Continue or abort the current Git operation first",
  "workspaces.git.fileCount": "{{count}} files",
  "workspaces.git.discardDeleteTitle": "Delete “{{name}}”?",
  "workspaces.git.discardTitle": "Discard changes to “{{name}}”?",
  "workspaces.git.discardDeleteOnly":
    "The file will be deleted from disk. This cannot be undone.",
  "workspaces.git.discardMixed":
    "Selected untracked files will be deleted from disk, and other changes will be restored to the last commit (HEAD). This cannot be undone.",
  "workspaces.git.discardTracked":
    "Workspace changes will be restored to the last commit (HEAD). This cannot be undone.",
  "workspaces.git.discardButtonDelete": "Delete",
  "workspaces.git.discardButtonAndDelete": "Discard and Delete",
  "workspaces.git.discardButton": "Discard",
  "workspaces.git.discardFailed": "Failed to discard",
  "workspaces.git.discardedFiles": "Deleted files",
  "workspaces.git.discardedChanges": "Discarded changes",
  "workspaces.git.continued": "Continued Git operation",
  "workspaces.git.bisectEndTitle": "End bisect?",
  "workspaces.git.abortTitle": "Abort the current Git operation?",
  "workspaces.git.bisectEndMessage":
    "You will return to the branch from before the bisect started.",
  "workspaces.git.abortMessage":
    "Resolved conflicts and staged state will revert to before the operation started. This cannot be undone.",
  "workspaces.git.end": "End",
  "workspaces.git.abort": "Abort",
  "workspaces.git.bisectEnded": "Ended bisect",
  "workspaces.git.aborted": "Aborted Git operation",
  "workspaces.git.replaceMessageTitle": "Replace the current commit message?",
  "workspaces.git.replaceMessageBody":
    "The generated content will overwrite what you have already typed.",
  "workspaces.git.generateAndReplace": "Generate and Replace",
  "workspaces.git.generateFailed": "Failed to generate commit message",
  "workspaces.git.commitFailedToast": "Commit failed",
  "workspaces.git.committed": "Committed",
  "workspaces.git.pushed": "Pushed to remote",
  "workspaces.git.pulled": "Pulled remote updates",
  "workspaces.git.initialized": "Git repository initialized",
  "workspaces.git.notDetectedTitle": "Git Not Detected",
  "workspaces.git.notRepoTitle":
    "This workspace is not a Git repository yet",
  "workspaces.git.initDesc":
    "Once initialized, you can review changes, switch branches, and commit here.",
  "workspaces.git.initButton": "Initialize Git Repository",
  "workspaces.git.currentBranch": "{{branch}} (current)",
  "workspaces.git.bisectHint":
    "Mark commits as good / bad in the terminal, or abort to return to the start.",
  "workspaces.git.conflictHint":
    "Resolve conflicts and continue, or abort this operation.",
  "workspaces.git.continueAction": "Continue",
  "workspaces.git.switchBranch": "Switch Branch",
  "workspaces.git.noBranches": "No branches yet",
  "workspaces.git.stageSelectedTitle":
    "Stage the {{count}} selected files",
  "workspaces.git.addToStage": "Stage",
  "workspaces.git.unstageSelectedTitle":
    "Unstage the {{count}} selected files",
  "workspaces.git.unstage": "Unstage",
  "workspaces.git.discardSelectedTitle":
    "Discard changes in the {{count}} selected unstaged / untracked files (unstage staged files first)",
  "workspaces.git.discardChanges": "Discard Changes",
  "workspaces.git.newBranchTitleAttr":
    "Create from the current HEAD and switch to it",
  "workspaces.git.newBranch": "New Branch",
  "workspaces.git.pullTitle": "Pull remote updates (fast-forward only)",
  "workspaces.git.pullNoUpstreamTitle":
    "The current branch has no upstream. Push once first.",
  "workspaces.git.pull": "Pull",
  "workspaces.git.pushTitle": "Push local commits to the remote",
  "workspaces.git.pushUpstreamTitle":
    "Push for the first time and set upstream tracking",
  "workspaces.git.push": "Push",
  "workspaces.git.stageAllTitle":
    "Stage all unstaged and untracked files",
  "workspaces.git.stageAll": "Stage All",
  "workspaces.git.unstageAllTitle": "Unstage all files",
  "workspaces.git.unstageAll": "Unstage All",
  "workspaces.git.refreshStatus": "Refresh Git status",
  "workspaces.git.cleanTitle": "Working tree clean",
  "workspaces.git.cleanDesc":
    "No uncommitted changes. It is safe to switch branches or commit.",
  "workspaces.git.groupConflict": "Conflicts",
  "workspaces.git.groupStaged": "Staged",
  "workspaces.git.groupUnstaged": "Unstaged",
  "workspaces.git.recentCommits": "Recent Commits",
  "workspaces.git.noCommits": "No commits yet",
  "workspaces.git.noFirstCommit":
    "The repository does not have its first commit yet",
  "workspaces.git.selectFileForDiff":
    "Select a changed file on the left to view its diff",
  "workspaces.git.openFile": "Open File",
  "workspaces.git.noChangesTitle": "No uncommitted changes",
  "workspaces.git.noChangesDesc":
    "The working tree is clean. You can switch branches or inspect recent commits on the left.",
  "workspaces.git.pickFileTitle": "Select a changed file",
  "workspaces.git.pickFileDesc":
    "Click a file on the left to view its diff; check files to stage, unstage, or discard changes.",
  "workspaces.git.binaryTitle": "Binary File",
  "workspaces.git.binaryDesc":
    "Diff cannot be displayed as text. Open it with a system application.",
  "workspaces.git.noDiffTitle": "No diff to display",
  "workspaces.git.noDiffDesc":
    "The file may have been deleted or its content did not change.",
  "workspaces.git.switchAfterCommit":
    "Will automatically switch to {{branch}} after committing.",
  "workspaces.git.generatingMessage":
    "Generating commit message from staged diff…",
  "workspaces.git.commitHintStage":
    "Check files on the left and click “Stage” before committing",
  "workspaces.git.commitHintCount": "{{count}} files will be committed",
  "workspaces.git.commitHintWrite":
    "Enter a commit message to commit",
  "workspaces.git.generateTitleDisabled":
    "Stage files to generate a commit message from the diff",
  "workspaces.git.generateTitle":
    "Generate a commit message from the staged diff",
  "workspaces.git.generateButton": "Generate Commit Message",
  "workspaces.git.ctrlEnterTitle": "Ctrl / ⌘ + Enter to commit",
  "workspaces.git.commitButton": "Commit",
  "workspaces.git.switchDialogMessage":
    "There are {{count}} uncommitted changes. Switching directly will carry them to the new branch; if they conflict with the target branch, Git will refuse the switch.",
  "workspaces.git.commitThenSwitch": "Commit Then Switch",
  "workspaces.git.stillSwitch": "Switch Anyway",
  "workspaces.git.newBranchDesc":
    "A new branch will be created from the current HEAD and checked out immediately.",
  "workspaces.git.branchNameLabel": "Branch Name",
  "workspaces.git.createAndSwitch": "Create and Switch",
  "workspaces.git.selectGroupOff": "Deselect group",
  "workspaces.git.selectGroupOn": "Select group",
  "workspaces.git.selectFileOff": "Deselect",
  "workspaces.git.selectFileOn": "Select this file",
  "workspaces.git.markResolvedTitle": "Mark as resolved (git add)",
  "workspaces.git.markResolvedAria": "Mark as resolved",
  "workspaces.git.outgoingChanges": "Outgoing Changes",
  "workspaces.git.unpushed": "Unpushed",
  "workspaces.git.pushedBadge": "Pushed",
  "workspaces.git.authorLabel": "Author:",
  "workspaces.git.timeLabel": "Time:",
  "workspaces.git.hashLabel": "Hash:",
  "workspaces.git.loadingFiles": "Loading files…",
  "workspaces.git.noCommitFiles": "This commit has no file changes",
  "workspaces.git.commitFileTitle":
    "{{title}} · View this commit's changes to this file",
  "workspaces.git.diffLines": "{{count}} lines",
  "workspaces.git.diffMetaOnly":
    "This file only has metadata changes such as mode or rename; there is no code diff to display.",
  "workspaces.git.diffTruncated":
    "File is too large; showing only the first part.",
  "workspaces.git.commitPlaceholder": "Describe this change…",
};
