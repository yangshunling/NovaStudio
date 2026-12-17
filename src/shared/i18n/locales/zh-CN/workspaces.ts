/** workspaces namespace dictionary (zh-CN source) */
export const workspaces = {
  // ---------------------------------------------------------------------------
  // 通用
  // ---------------------------------------------------------------------------
  "workspaces.common.folder": "文件夹",
  "workspaces.common.file": "文件",

  // ---------------------------------------------------------------------------
  // 共享 Git 模型与主进程 Git
  // ---------------------------------------------------------------------------
  "workspaces.git.status.untracked": "未跟踪",
  "workspaces.git.status.added": "新增",
  "workspaces.git.status.modified": "修改",
  "workspaces.git.status.deleted": "删除",
  "workspaces.git.status.renamed": "重命名",
  "workspaces.git.status.copied": "复制",
  "workspaces.git.status.conflicted": "冲突",
  "workspaces.git.status.changed": "类型变更",

  "workspaces.git.operation.merge": "正在合并",
  "workspaces.git.operation.rebase": "正在变基",
  "workspaces.git.operation.cherryPick": "正在拣选提交",
  "workspaces.git.operation.revert": "正在撤销提交",
  "workspaces.git.operation.bisect": "正在二分查找",
  "workspaces.git.operation.applying": "正在应用补丁",

  "workspaces.git.errors.notInstalled": "未检测到 git 命令",
  "workspaces.git.errors.notRepo": "该工作区不是 Git 仓库",
  "workspaces.git.errors.cannotLocateRepo": "无法定位 Git 仓库",
  "workspaces.git.errors.workspaceOutsideRepo": "工作区不在仓库目录内",
  "workspaces.git.errors.statusReadFailed": "无法读取 Git 状态",
  "workspaces.git.errors.invalidCommitHash": "提交哈希不合法",
  "workspaces.git.errors.commitDiffReadFailed": "无法读取该提交的文件 diff",
  "workspaces.git.errors.diffTruncated": "…（diff 过大，已截断）",
  "workspaces.git.errors.diffReadFailed": "无法读取 diff",
  "workspaces.git.errors.stagedDiffReadFailed": "无法读取暂存区 diff",
  "workspaces.git.errors.discardInProgress":
    "请先继续或中止当前 Git 操作，再放弃文件修改",
  "workspaces.git.errors.statusChanged": "文件状态已变化，请刷新后重试",
  "workspaces.git.errors.fileConflicted":
    "「{{path}}」处于冲突状态，请先解决冲突",
  "workspaces.git.errors.renameOriginalMissing":
    "无法确定重命名的原路径，请刷新后重试",
  "workspaces.git.errors.discardFailed": "放弃修改失败",
  "workspaces.git.errors.operationFailed": "Git 操作失败",
  "workspaces.git.errors.commitMessageEmpty": "提交信息不能为空",
  "workspaces.git.errors.commitFailed": "提交失败，请检查是否有已暂存变更",
  "workspaces.git.errors.detachedPush": "detached HEAD 状态下无法推送",
  "workspaces.git.errors.pushFailed": "推送失败",
  "workspaces.git.errors.remoteListReadFailed": "无法读取远端列表",
  "workspaces.git.errors.noRemote": "仓库没有配置远端（remote）",
  "workspaces.git.errors.noUpstream":
    "当前分支没有 upstream，请先推送一次建立跟踪",
  "workspaces.git.errors.pullFailed": "拉取失败",
  "workspaces.git.errors.noOperationInProgress":
    "当前没有进行中的 Git 操作",
  "workspaces.git.errors.bisectNoContinue":
    "二分查找没有 continue，请用 good / bad 标记提交，或中止后重来",
  "workspaces.git.errors.continueFailed": "继续操作失败",
  "workspaces.git.errors.abortFailed": "中止操作失败",
  "workspaces.git.errors.checkoutFailed":
    "切换分支失败（可能有未提交变更）",
  "workspaces.git.errors.createBranchFailed": "创建分支失败",
  "workspaces.git.errors.initFailed": "初始化 Git 失败",
  "workspaces.git.errors.invalidPath": "文件路径不合法",
  "workspaces.git.errors.pathMustBeRelative": "文件路径必须相对工作区",
  "workspaces.git.errors.pathOutsideWorkspace": "文件路径超出工作区",
  "workspaces.git.errors.invalidRemote": "远端名称不合法",
  "workspaces.git.errors.branchNameEmpty": "分支名称不能为空",
  "workspaces.git.errors.branchNameInvalid": "分支名称不合法",
  "workspaces.git.errors.unresolvedConflicts":
    "存在未解决的冲突，解决后再生成提交信息",
  "workspaces.git.errors.noStagedChanges": "没有已暂存的变更",
  "workspaces.git.errors.promptTruncated": "…（已截断）",
  "workspaces.git.errors.emptyCommitMessage":
    "模型没有返回有效的提交信息，请重试",
  "workspaces.git.message.providerName": "自动生成提交信息",
  "workspaces.git.message.changeFallback": "变更",

  // ---------------------------------------------------------------------------
  // 主进程：文件 / 项目 / 终端 / 查看器
  // ---------------------------------------------------------------------------
  "workspaces.files.errors.notRegularFile": "目标不是普通文件",
  "workspaces.files.errors.previewTooLarge": "文件过大，未生成预览",
  "workspaces.files.errors.missingPath": "缺少文件路径",
  "workspaces.files.errors.externallyModified":
    "文件已被外部修改，请重新读取后再决定是否覆盖",
  "workspaces.files.errors.editTooLarge":
    "文件超过 2MB，无法在 Nova 内完整编辑，请使用系统程序打开",
  "workspaces.files.errors.binaryNotEditable": "二进制文件不可编辑",
  "workspaces.files.errors.writeTooLarge": "文件超过 10MB，无法在 Nova 内保存",
  "workspaces.files.errors.notLocalImage": "不是本地图片路径",
  "workspaces.files.errors.emptyImagePath": "图片路径为空",
  "workspaces.files.errors.imageTooLarge": "图片过大，无法内嵌预览",
  "workspaces.files.errors.unsupportedImage": "不支持的图片格式",
  "workspaces.files.errors.projectMissing": "项目不存在或未配置工作目录",
  "workspaces.files.errors.pathOutsideProject": "文件路径超出项目目录",
  "workspaces.files.errors.notFound": "文件不存在",
  "workspaces.files.errors.noPermissionRead": "没有权限读取该文件",
  "workspaces.files.errors.readFailed": "读取文件失败",
  "workspaces.files.errors.notFoundDeleted": "文件不存在，可能已被删除",
  "workspaces.files.errors.noPermissionWrite": "没有权限保存该文件",
  "workspaces.files.errors.busy": "文件正被其它程序占用，请稍后重试",
  "workspaces.files.errors.writeFailed": "保存文件失败",

  "workspaces.errors.workspaceNotFound": "工作区不存在",
  "workspaces.errors.deleteRootForbidden": "不能删除工作区根目录",
  "workspaces.errors.fileGone": "文件或文件夹已不存在",
  "workspaces.errors.deleteFailed": "无法删除{{target}}：{{error}}",
  "workspaces.errors.projectNameEmpty": "工作区名称不能为空",
  "workspaces.errors.projectDirInvalid": "工作区目录不存在或不是文件夹",
  "workspaces.errors.projectDuplicateDir": "该目录已是工作区「{{name}}」",
  "workspaces.errors.projectReorderInvalid": "工作区排序参数无效",
  "workspaces.errors.projectActiveRuns":
    "该工作区有运行中的工作流，请先终止运行",
  "workspaces.errors.projectDeletingTaskCancelled":
    "工作区正在删除，任务已取消",

  "workspaces.dialog.pickDirectory": "选择项目文件夹",
  "workspaces.dialog.pickExternalFiles": "引用外部文件",

  "workspaces.terminal.errors.cwdMissing": "终端工作目录未指定",
  "workspaces.terminal.errors.cwdNotWorkspace":
    "终端工作目录不属于任何已登记的工作区",
  "workspaces.terminal.errors.invalidId": "终端标识无效",
  "workspaces.terminal.errors.limit":
    "同时打开的终端已达上限（{{count}} 个）",
  "workspaces.terminal.errors.cwdNotFound": "终端工作目录不存在：{{cwd}}",

  "workspaces.viewer.errors.portNotFound": "无法确定查看器服务端口",
  "workspaces.viewer.errors.containerMissing": "查看器容器缺失",
  "workspaces.viewer.errors.previewFailed": "预览失败",
  "workspaces.viewer.errors.missingSource": "缺少文件地址",
  "workspaces.viewer.errors.unsupportedSource": "不支持的文件地址",
  "workspaces.viewer.title": "文档预览",

  // ---------------------------------------------------------------------------
  // 渲染进程：文件草稿 / 切换工作区
  // ---------------------------------------------------------------------------
  "workspaces.fileDirty.label": "文件「{{name}}」",
  "workspaces.fileDirty.fallbackLabel": "文件修改",
  "workspaces.fileDirty.saveFailed": "文件保存失败",
  "workspaces.fileDirty.draftExpired": "文件草稿已失效，请回到该文件后重试",
  "workspaces.fileDirty.untitled": "未命名文件",

  "workspaces.switch.running":
    "当前会话正在运行，请等本轮结束后再切换工作区",
  "workspaces.switch.title": "切换工作区？",
  "workspaces.switch.message":
    "切换后 AI 将开始新的对话上下文，之前聊过的内容不会再被记住。\n旧对话仍保留在会话中，并会标记为不参与当前上下文。",
  "workspaces.switch.confirm": "切换并重置上下文",

  // ---------------------------------------------------------------------------
  // 变量：文件修改三态确认
  // ---------------------------------------------------------------------------
  "workspaces.fileChange.saveTitle": "保存对「{{name}}」的修改吗？",
  "workspaces.fileChange.multiTitle": "{{count}} 个文件有未保存的修改",
  "workspaces.fileChange.description":
    "这些修改尚未保存。关闭或切换后未保存的内容会丢失。",
  "workspaces.fileChange.cannotSaveInline": "（无法直接保存）",
  "workspaces.fileChange.name": "「{{name}}」",
  "workspaces.fileChange.blocked":
    "{{names}}当前无法直接保存，请先取消并在编辑器中处理。",
  "workspaces.fileChange.discard": "不保存",
  "workspaces.fileChange.saveAndClose": "保存并关闭",

  // ---------------------------------------------------------------------------
  // 文件预览
  // ---------------------------------------------------------------------------
  "workspaces.filePreview.openExternalFailed": "无法使用系统程序打开文件",
  "workspaces.filePreview.revealFailed": "无法在文件夹中显示该文件",
  "workspaces.filePreview.reloadedDisk": "已重新加载磁盘内容",
  "workspaces.filePreview.saved": "{{name}} 已保存",
  "workspaces.filePreview.truncatedSuffix": " · 已截断",
  "workspaces.filePreview.saving": "正在保存…",
  "workspaces.filePreview.unsaved": "未保存",
  "workspaces.filePreview.savedState": "已保存",
  "workspaces.filePreview.exitEdit": "退出编辑",
  "workspaces.filePreview.editSource": "编辑源码",
  "workspaces.filePreview.previewDraft": "预览当前草稿",
  "workspaces.filePreview.split": "分屏",
  "workspaces.filePreview.splitTitle": "左侧编辑、右侧实时预览",
  "workspaces.filePreview.previewHtml": "预览 HTML 页面",
  "workspaces.filePreview.previewSvg": "预览 SVG 图片",
  "workspaces.filePreview.previewMarkdown": "预览 Markdown",
  "workspaces.filePreview.viewSourceHtml": "查看 HTML 源码",
  "workspaces.filePreview.viewSourceSvg": "查看 SVG 源码",
  "workspaces.filePreview.viewSourceMarkdown": "查看 Markdown 源码",
  "workspaces.filePreview.reread": "重新读取文件",
  "workspaces.filePreview.revealInFolder": "在文件夹中显示",
  "workspaces.filePreview.openExternal": "用系统默认程序打开",
  "workspaces.filePreview.closePreview": "关闭预览",
  "workspaces.filePreview.externalModifiedSaveCancelled":
    "磁盘上的文件已被外部修改，保存已取消，没有覆盖外部内容。",
  "workspaces.filePreview.externalModified": "磁盘上的文件已被外部修改。",
  "workspaces.filePreview.reloadDiscard": "重新加载（放弃我的修改）",
  "workspaces.filePreview.keepOverwrite": "保留我的修改并覆盖",
  "workspaces.filePreview.truncatedBanner":
    "文件较大，当前仅预览前 2MB 内容；完整内容请用系统默认程序打开。",
  "workspaces.filePreview.loadingFile": "正在读取文件",
  "workspaces.filePreview.openFailed": "无法打开文件",
  "workspaces.filePreview.editContent": "编辑内容",
  "workspaces.filePreview.ctrlSSave": "Ctrl+S 保存",
  "workspaces.filePreview.mediaPlayFailed": "无法播放该{{kind}}",
  "workspaces.filePreview.mediaAudio": "音频",
  "workspaces.filePreview.mediaVideo": "视频",
  "workspaces.filePreview.mediaCodecHint":
    "Chromium 可能不支持该文件使用的编码（如 HEVC / AC-3），可以换用系统默认程序播放。",
  "workspaces.filePreview.imageLoadFailed": "无法加载图片",
  "workspaces.filePreview.imageLoadFailedDetail":
    "图片可能已损坏，或读取协议的临时故障。可以重试或换用系统默认程序打开。",
  "workspaces.filePreview.officePreviewFailed": "无法内置预览该文档",
  "workspaces.filePreview.officeViewerLoadFailedWithError":
    "文档查看器未能加载：{{error}}",
  "workspaces.filePreview.officeViewerLoadFailed":
    "文档查看器未能加载，可以换用系统默认程序打开。",
  "workspaces.filePreview.noBuiltinPreview": "该文件暂不支持内置预览",
  "workspaces.filePreview.canOpenExternal": "可以使用系统默认程序打开",
  "workspaces.filePreview.svgRenderFailed": "无法渲染 SVG",
  "workspaces.filePreview.svgRenderFailedDetail":
    "SVG 源码可能包含错误；可以切回源码视图检查。",
  "workspaces.filePreview.pdfLoadFailed": "无法加载 PDF",
  "workspaces.filePreview.pdfLoading": "正在加载 PDF",
  "workspaces.filePreview.pdfFallbackDetail":
    "文档查看器不可用，正在回落到内置查看器",

  "workspaces.officeViewer.serviceNotStarted": "查看器服务未启动",
  "workspaces.officeViewer.loadFailed": "预览组件加载失败",
  "workspaces.officeViewer.loadTimeout": "预览组件加载超时",
  "workspaces.officeViewer.parsing": "正在解析文档",
  "workspaces.officeViewer.unavailable": "无法加载文档查看器",

  "workspaces.preview.fontLoadFailed": "字体加载失败",
  "workspaces.preview.fontLoadFailedDetail":
    "文件可能已损坏，或使用了 Chromium 不支持的字体格式。",
  "workspaces.preview.fontLoading": "正在加载字体…",
  "workspaces.preview.fontLoaded": "字体已加载，下面是不同字号的渲染效果",
  "workspaces.preview.fontSampleTitle": "Aa 字体",
  "workspaces.preview.subtitleCount": "{{count}} 条字幕",
  "workspaces.preview.subtitleTotal": "总时长 {{time}}",
  "workspaces.preview.readFailed": "无法读取文件",
  "workspaces.preview.readingHeader": "正在读取文件头…",
  "workspaces.preview.hexTitle": "十六进制预览",
  "workspaces.preview.hexShown": "显示前 {{shown}}",
  "workspaces.preview.hexShownTotal": "显示前 {{shown}} / 共 {{total}}",

  // ---------------------------------------------------------------------------
  // 终端
  // ---------------------------------------------------------------------------
  "workspaces.terminal.restarting": "[正在重新启动终端…]",
  "workspaces.terminal.zoomOut": "缩小终端字号",
  "workspaces.terminal.zoomIn": "放大终端字号",
  "workspaces.terminal.startFailed": "启动失败",
  "workspaces.terminal.exited": "终端已退出（{{code}}）",
  "workspaces.terminal.restart": "重新启动",
  "workspaces.terminal.startError": "启动终端失败：{{error}}",
  "workspaces.terminal.copySelection": "复制选中",
  "workspaces.terminal.paste": "粘贴",
  "workspaces.terminal.clear": "清屏",
  "workspaces.terminal.menuZoomIn": "放大字号",
  "workspaces.terminal.menuZoomOut": "缩小字号",
  "workspaces.terminal.showWorkspaceFiles": "显示工作区文件",

  // ---------------------------------------------------------------------------
  // 工作区页
  // ---------------------------------------------------------------------------
  "workspaces.list.alreadyExists": "该目录已是工作区「{{name}}」",
  "workspaces.list.createFailed": "创建工作区失败",
  "workspaces.list.created": "工作区「{{name}}」已创建",
  "workspaces.list.deleteTitle": "删除工作区「{{name}}」？",
  "workspaces.list.deleteMessage":
    "将同时清理该工作区下的：\n· 会话\n· 工作流及其运行记录\n· .novastudio 产物\n\n工作区目录本身不会被删除。此操作不可恢复。",
  "workspaces.list.deleted": "工作区「{{name}}」已删除",
  "workspaces.list.dirMissing": "工作区目录不存在",
  "workspaces.list.title": "工作区",
  "workspaces.list.loading": "正在加载工作区",
  "workspaces.list.new": "新建工作区",
  "workspaces.list.localDir": "本地目录",
  "workspaces.list.lazyRead": "按需读取",
  "workspaces.list.searchPlaceholder": "搜索工作区名称 / 路径",
  "workspaces.list.filterEmpty": "没有匹配「{{query}}」的工作区",
  "workspaces.list.selectTitle": "选择一个工作区",
  "workspaces.list.selectDesc": "从左侧选择目录，查看文件与 Git 变更。",
  "workspaces.list.openTerminal": "打开终端",
  "workspaces.list.openWorkspace": "打开工作区",
  "workspaces.list.delete": "删除工作区",
  "workspaces.list.emptyTitle": "先登记一个工作区",
  "workspaces.list.emptyDesc":
    "工作区是一个本地根目录，可以是代码仓库、Excel 资料库或知识库目录。登记后可以浏览全部文件、预览内容，并进行 Git 操作。",
  "workspaces.list.emptyAction": "选择文件夹创建",
  "workspaces.list.defaultName": "新工作区",

  "workspaces.console.filesTab": "文件",

  // ---------------------------------------------------------------------------
  // 工作区文件树（会话面板 + 工作区页文件 Tab）
  // ---------------------------------------------------------------------------
  "workspaces.files.referenced": "已引用到对话输入框",
  "workspaces.files.revealFailed": "无法在文件夹中显示该文件",
  "workspaces.files.deleteTitle": "删除{{target}}「{{name}}」？",
  "workspaces.files.deleteDirContents": "文件夹及其中所有内容",
  "workspaces.files.deleteMessage":
    "{{path}}\n\n{{target}}会移入系统回收站。{{dirty}}",
  "workspaces.files.deleteDirtyNote":
    "\n\n注意：{{names}}还有未保存的修改，删除后也会一并丢失。",
  "workspaces.files.deleteDirtyNotePanel":
    "\n\n注意：{{names}}还有未保存的修改，删除后这些修改也会一并丢失。",
  "workspaces.files.deleteDirtyName": "「{{name}}」",
  "workspaces.files.deleteMoreSuffix": " 等",
  "workspaces.files.deleted": "已删除 {{name}}",
  "workspaces.files.filterPlaceholder": "筛选已加载的文件",
  "workspaces.files.refreshTree": "刷新文件树",
  "workspaces.files.loadingDir": "正在读取目录",
  "workspaces.files.filterEmpty":
    "已加载的目录中没有匹配「{{query}}」的文件",
  "workspaces.files.filterTruncated": "仅显示前 {{shown}} 项，共 {{total}} 项",
  "workspaces.files.emptyDir": "空目录",
  "workspaces.files.resizeTreeAria": "调整文件树宽度",
  "workspaces.files.resizeTreeTitle": "拖动调整文件树宽度",
  "workspaces.files.emptyPreviewTitle": "选择左侧文件预览",
  "workspaces.files.emptyPreviewDesc":
    "文本、Markdown、CSV、图片和 PDF 可以直接在应用内查看；Office 等二进制文件会交给系统程序。",
  "workspaces.files.treeAria": "工作区文件",
  "workspaces.files.referenceToInput": "引用到输入框",
  "workspaces.files.revealInFolder": "在文件夹中显示",
  "workspaces.files.deleteFolder": "删除文件夹",
  "workspaces.files.deleteFile": "删除文件",
  "workspaces.files.dirChangeCount": "{{count}} 个文件有变更",
  "workspaces.files.readFailed": "读取失败：{{error}}",
  "workspaces.files.unsaved": "未保存",
  "workspaces.files.unsavedTitle": "有未保存的修改",
  "workspaces.files.close": "关闭",
  "workspaces.files.closeTabAria": "关闭 {{name}}",
  "workspaces.files.closeAll": "全部关闭",
  "workspaces.files.closeOthers": "关闭其他",
  "workspaces.files.closeLeft": "关闭左侧",
  "workspaces.files.closeRight": "关闭右侧",

  "workspaces.panel.resizeAria": "调整工作区宽度",
  "workspaces.panel.resizeTitle": "拖动调整工作区宽度，双击恢复默认",
  "workspaces.panel.hide": "隐藏工作区文件",
  "workspaces.panel.noWorkspace": "尚未选择工作区",
  "workspaces.panel.openExplorer": "在资源管理器中打开",
  "workspaces.panel.noWorkspaceDesc": "选择工作区后在这里查看文件",
  "workspaces.panel.loading": "正在读取工作区",
  "workspaces.panel.loadFailed": "无法读取工作区文件",
  "workspaces.panel.empty": "工作区为空",

  // ---------------------------------------------------------------------------
  // Git Tab
  // ---------------------------------------------------------------------------
  "workspaces.git.switchedTo": "已切换到 {{branch}}",
  "workspaces.git.createdAndSwitched": "已创建并切换到 {{branch}}",
  "workspaces.git.stageFailed": "暂存失败",
  "workspaces.git.unstageFailed": "取消暂存失败",
  "workspaces.git.operationInProgressHint": "请先继续或中止当前 Git 操作",
  "workspaces.git.fileCount": "{{count}} 个文件",
  "workspaces.git.discardDeleteTitle": "删除「{{name}}」？",
  "workspaces.git.discardTitle": "放弃「{{name}}」的修改？",
  "workspaces.git.discardDeleteOnly": "文件会从磁盘删除，无法恢复。",
  "workspaces.git.discardMixed":
    "选中的未跟踪文件会从磁盘删除，其余修改会还原到最近一次提交（HEAD）的内容。无法恢复。",
  "workspaces.git.discardTracked":
    "工作区修改会还原到最近一次提交（HEAD）的内容，无法恢复。",
  "workspaces.git.discardButtonDelete": "删除",
  "workspaces.git.discardButtonAndDelete": "放弃并删除",
  "workspaces.git.discardButton": "放弃",
  "workspaces.git.discardFailed": "放弃失败",
  "workspaces.git.discardedFiles": "已删除文件",
  "workspaces.git.discardedChanges": "已放弃修改",
  "workspaces.git.continued": "已继续 Git 操作",
  "workspaces.git.bisectEndTitle": "结束二分查找？",
  "workspaces.git.abortTitle": "中止当前 Git 操作？",
  "workspaces.git.bisectEndMessage": "会回到二分查找开始前的分支。",
  "workspaces.git.abortMessage":
    "已解决的冲突与暂存状态会回退到操作开始前，无法恢复。",
  "workspaces.git.end": "结束",
  "workspaces.git.abort": "中止",
  "workspaces.git.bisectEnded": "已结束二分查找",
  "workspaces.git.aborted": "已中止 Git 操作",
  "workspaces.git.replaceMessageTitle": "替换当前提交信息？",
  "workspaces.git.replaceMessageBody":
    "自动生成的内容会覆盖已经输入的文字。",
  "workspaces.git.generateAndReplace": "生成并替换",
  "workspaces.git.generateFailed": "生成提交信息失败",
  "workspaces.git.commitFailedToast": "提交失败",
  "workspaces.git.committed": "提交成功",
  "workspaces.git.pushed": "已推送到远端",
  "workspaces.git.pulled": "已拉取远端更新",
  "workspaces.git.initialized": "Git 仓库已初始化",
  "workspaces.git.notDetectedTitle": "未检测到 Git",
  "workspaces.git.notRepoTitle": "该工作区还不是 Git 仓库",
  "workspaces.git.initDesc": "初始化后可以在这里查看变更、切换分支并提交。",
  "workspaces.git.initButton": "初始化 Git 仓库",
  "workspaces.git.currentBranch": "{{branch}}（当前）",
  "workspaces.git.bisectHint": "请在终端标记 good / bad，或中止回到起点。",
  "workspaces.git.conflictHint": "解决冲突后继续，或中止这次操作。",
  "workspaces.git.continueAction": "继续",
  "workspaces.git.switchBranch": "切换分支",
  "workspaces.git.noBranches": "尚无分支",
  "workspaces.git.stageSelectedTitle": "将选中的 {{count}} 个文件加入暂存",
  "workspaces.git.addToStage": "加入暂存",
  "workspaces.git.unstageSelectedTitle": "将选中的 {{count}} 个文件取消暂存",
  "workspaces.git.unstage": "取消暂存",
  "workspaces.git.discardSelectedTitle":
    "放弃选中的 {{count}} 个未暂存 / 未跟踪文件的修改（已暂存的文件请先取消暂存）",
  "workspaces.git.discardChanges": "放弃修改",
  "workspaces.git.newBranchTitleAttr": "基于当前 HEAD 创建并切换",
  "workspaces.git.newBranch": "新建分支",
  "workspaces.git.pullTitle": "拉取远端更新（仅 fast-forward）",
  "workspaces.git.pullNoUpstreamTitle": "当前分支没有 upstream，请先推送一次",
  "workspaces.git.pull": "拉取",
  "workspaces.git.pushTitle": "推送本地提交到远端",
  "workspaces.git.pushUpstreamTitle": "首次推送并建立 upstream 跟踪",
  "workspaces.git.push": "推送",
  "workspaces.git.stageAllTitle": "将所有未暂存与未跟踪文件加入暂存",
  "workspaces.git.stageAll": "全部加入暂存",
  "workspaces.git.unstageAllTitle": "取消暂存所有文件",
  "workspaces.git.unstageAll": "全部取消暂存",
  "workspaces.git.refreshStatus": "刷新 Git 状态",
  "workspaces.git.cleanTitle": "工作区干净",
  "workspaces.git.cleanDesc": "没有未提交变更，切换分支或提交都会很安全。",
  "workspaces.git.groupConflict": "冲突",
  "workspaces.git.groupStaged": "已暂存",
  "workspaces.git.groupUnstaged": "未暂存",
  "workspaces.git.recentCommits": "最近提交",
  "workspaces.git.noCommits": "还没有提交记录",
  "workspaces.git.noFirstCommit": "仓库还没有第一次提交",
  "workspaces.git.selectFileForDiff": "选择左侧变更文件查看 diff",
  "workspaces.git.openFile": "打开文件",
  "workspaces.git.noChangesTitle": "没有未提交变更",
  "workspaces.git.noChangesDesc":
    "工作区是干净的。可以切换分支，或从左侧查看最近的提交记录。",
  "workspaces.git.pickFileTitle": "选择一个变更文件",
  "workspaces.git.pickFileDesc":
    "点击左侧文件查看 diff；勾选文件可以加入暂存、取消暂存或放弃修改。",
  "workspaces.git.binaryTitle": "二进制文件",
  "workspaces.git.binaryDesc": "无法以文本方式显示 diff，请用系统程序打开查看。",
  "workspaces.git.noDiffTitle": "没有可显示的 diff",
  "workspaces.git.noDiffDesc": "文件可能已删除或内容未变化。",
  "workspaces.git.switchAfterCommit": "提交成功后将自动切换到 {{branch}}。",
  "workspaces.git.generatingMessage": "正在根据暂存差异生成提交信息…",
  "workspaces.git.commitHintStage":
    "勾选左侧文件后点击「加入暂存」，暂存后再提交",
  "workspaces.git.commitHintCount": "将提交 {{count}} 个文件",
  "workspaces.git.commitHintWrite": "填写提交信息后即可提交",
  "workspaces.git.generateTitleDisabled":
    "暂存文件后可根据差异自动生成提交信息",
  "workspaces.git.generateTitle": "根据已暂存的差异自动生成提交信息",
  "workspaces.git.generateButton": "生成提交信息",
  "workspaces.git.ctrlEnterTitle": "Ctrl / ⌘ + Enter 提交",
  "workspaces.git.commitButton": "提交",
  "workspaces.git.switchDialogMessage":
    "当前有 {{count}} 个未提交变更。直接切换会把变更带到新分支；如果与目标分支冲突，Git 会拒绝切换。",
  "workspaces.git.commitThenSwitch": "提交后切换",
  "workspaces.git.stillSwitch": "仍然切换",
  "workspaces.git.newBranchDesc": "将基于当前 HEAD 创建并立即切换。",
  "workspaces.git.branchNameLabel": "分支名称",
  "workspaces.git.createAndSwitch": "创建并切换",
  "workspaces.git.selectGroupOff": "取消选择此分组",
  "workspaces.git.selectGroupOn": "选择此分组",
  "workspaces.git.selectFileOff": "取消选择",
  "workspaces.git.selectFileOn": "选择此文件",
  "workspaces.git.markResolvedTitle": "标记为已解决（git add）",
  "workspaces.git.markResolvedAria": "标记为已解决",
  "workspaces.git.outgoingChanges": "传出的更改",
  "workspaces.git.unpushed": "未推送",
  "workspaces.git.pushedBadge": "已推送",
  "workspaces.git.authorLabel": "提交人：",
  "workspaces.git.timeLabel": "时间：",
  "workspaces.git.hashLabel": "哈希：",
  "workspaces.git.loadingFiles": "正在读取文件…",
  "workspaces.git.noCommitFiles": "本次提交没有文件变更",
  "workspaces.git.commitFileTitle": "{{title}} · 查看该提交对这个文件的修改",
  "workspaces.git.diffLines": "{{count}} 行",
  "workspaces.git.diffMetaOnly":
    "该文件只有模式 / 重命名等元信息变更，没有可显示的代码差异。",
  "workspaces.git.diffTruncated": "文件过大，仅显示前一部分。",
  "workspaces.git.commitPlaceholder": "描述这次变更…",
} as const;
