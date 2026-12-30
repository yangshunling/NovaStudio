/** chat namespace dictionary (zh-CN source) */
export const chat = {
  // ---------------------------------------------------------------------------
  // 通用
  // ---------------------------------------------------------------------------
  "chat.common.imagePlaceholder": "[图片]",
  "chat.common.imageAlt": "图片",
  "chat.common.listSeparator": "、",
  "chat.settings.saveFailed": "设置保存失败",

  // ---------------------------------------------------------------------------
  // 星期 / 日期
  // ---------------------------------------------------------------------------
  "chat.weekday.0": "周日",
  "chat.weekday.1": "周一",
  "chat.weekday.2": "周二",
  "chat.weekday.3": "周三",
  "chat.weekday.4": "周四",
  "chat.weekday.5": "周五",
  "chat.weekday.6": "周六",

  // ---------------------------------------------------------------------------
  // Agent 选择器
  // ---------------------------------------------------------------------------
  "chat.agentSelector.ready": "就绪",
  "chat.agentSelector.notDetected": "未检测",
  "chat.agentSelector.detecting": "检测中…",
  "chat.agentSelector.selectAgent": "选择 Agent",
  "chat.agentSelector.lockedTitle": "会话已开始，Agent 不可更换",
  "chat.agentSelector.chooseTitle": "选择本次会话使用的 Agent",
  "chat.agentSelector.menuHint": "为本次新会话选择 Agent",
  "chat.agentSelector.empty": "未检测到可用的 Agent",
  "chat.agentSelector.notInstalled": "未安装",
  "chat.agentNotInstalled.title": "未检测到可用的 Agent CLI",
  "chat.agentNotInstalled.desc": "当前没有安装或检测到 Agent 命令行工具，发送消息前请先完成安装。",
  "chat.agentNotInstalled.action": "去安装",
  "chat.agentSelector.configHint": "模型、权限等运行配置继承「Agent 配置」",

  // ---------------------------------------------------------------------------
  // 消息列表
  // ---------------------------------------------------------------------------
  "chat.messages.loadingEarlier": "正在载入更早的消息…",
  "chat.messages.loadEarlierFailed": "载入失败，点击重试",
  "chat.messages.loadEarlier": "载入更早的消息",
  "chat.messages.followDefaultModel": "跟随默认模型",
  "chat.messages.historyRestoring": "历史记录正在恢复中",
  "chat.messages.historyLoadFailed": "历史记录加载失败",
  "chat.messages.emptyMessage": "（空消息）",
  "chat.messages.creatingSession": "正在创建会话并发送…",
  "chat.messages.editTitle": "放回输入框继续编辑",
  "chat.messages.editAria": "编辑这条消息",
  "chat.messages.edit": "编辑",
  "chat.messages.copyMessageTitle": "复制这条消息",
  "chat.messages.copyAnswerTitle": "复制整条回答",
  "chat.messages.regenerateRunning": "当前会话正在运行，结束后可重新生成",
  "chat.messages.regenerateTitle": "重新生成这条回答",
  "chat.messages.regenerate": "重新生成",
  "chat.messages.copyFailedManual": "复制失败，请手动选择文本",
  "chat.messages.copied": "已复制",
  "chat.messages.copy": "复制",
  "chat.messages.running": "正在运行",
  "chat.messages.expandAnswer": "展开完整回答（共 {{count}} 字）",
  "chat.messages.collapseAnswer": "收起回答",
  "chat.messages.errorCopied": "错误信息已复制",
  "chat.messages.copyFailed": "复制失败",
  "chat.messages.retryTurn": "重新执行这一轮",
  "chat.messages.copyError": "复制错误信息",

  // ---------------------------------------------------------------------------
  // 空会话起手式
  // ---------------------------------------------------------------------------
  "chat.empty.suggestion.workspace.label": "了解当前工作区",
  "chat.empty.suggestion.workspace.description": "先看目录结构与主要模块",
  "chat.empty.suggestion.workspace.prompt":
    "先浏览一下当前工作区，介绍一下项目结构和主要模块。",
  "chat.empty.suggestion.requirement.label": "拆解一个需求",
  "chat.empty.suggestion.requirement.description": "把需求拆成可执行的任务",
  "chat.empty.suggestion.requirement.prompt":
    "我有个需求，帮我拆解成可执行的开发任务。",
  "chat.empty.suggestion.weekly.label": "写一份周报",
  "chat.empty.suggestion.weekly.description": "汇总最近的提交与改动",
  "chat.empty.suggestion.weekly.prompt":
    "根据我最近的工作，帮我写一份本周周报。",
  "chat.empty.suggestion.troubleshoot.label": "排查一个问题",
  "chat.empty.suggestion.troubleshoot.description": "从日志与报错里找原因",
  "chat.empty.suggestion.troubleshoot.prompt":
    "帮我排查一个问题，先问我几个关键信息。",
  "chat.empty.title": "从一个任务开始",
  "chat.empty.subtitleProject":
    "在「{{name}}」中开始工作。描述任务，需要读写文件时 Agent 会在该目录里执行。",
  "chat.empty.subtitleNoProject":
    "描述任务；在输入框旁绑定工作区后，Agent 才能读写本地文件。",
  "chat.empty.noWorkspace": "未绑定工作区",
  "chat.empty.shortcutHint":
    "Enter 发送 · Shift + Enter 换行 · @ 引用内容",
  "chat.empty.shortcutHintGroup":
    "Enter 发送 · Shift + Enter 换行 · @ 指定成员 · # 引用内容",

  // ---------------------------------------------------------------------------
  // 中心标签栏
  // ---------------------------------------------------------------------------
  "chat.tabs.terminalName": "终端 {{index}}",
  "chat.tabs.closeTerminalTitleSingle": "关闭这个终端？",
  "chat.tabs.closeTerminalTitleMany": "关闭这 {{count}} 个终端？",
  "chat.tabs.closeTerminalMessage": "正在运行的命令会被终止，未保存的交互无法恢复。",
  "chat.tabs.closeTerminalConfirm": "关闭终端",
  "chat.tabs.chat": "对话",
  "chat.tabs.unsaved": "未保存",
  "chat.tabs.unsavedTitle": "有未保存的修改",
  "chat.tabs.closeTabNamed": "关闭 {{name}}",
  "chat.tabs.renameTerminal": "重命名终端",
  "chat.tabs.exited": "已退出",
  "chat.tabs.running": "运行中",
  "chat.tabs.exitedTooltip": "终端已退出（{{code}}）",
  "chat.tabs.runningTooltip": "终端运行中",
  "chat.tabs.newTerminal": "新建终端",
  "chat.tabs.close": "关闭",
  "chat.tabs.closeOthers": "关闭其他",
  "chat.tabs.closeLeft": "关闭左侧",
  "chat.tabs.closeRight": "关闭右侧",
  "chat.tabs.closeAll": "全部关闭",

  // ---------------------------------------------------------------------------
  // 输入框
  // ---------------------------------------------------------------------------
  "chat.composer.images.maxCount":
    "已达到单条消息 {{max}} 张图片上限，请先移除部分图片后再试",
  "chat.composer.images.countTrimmed":
    "单条消息最多 {{max}} 张图片，其余 {{skipped}} 张未附加",
  "chat.composer.images.totalSizeExceeded":
    "图片总大小超过 20MB，部分图片未附加；请压缩或分批发送",
  "chat.composer.images.processingWait": "图片正在处理，请稍候再发送",
  "chat.composer.images.processing": "正在处理图片…",
  "chat.composer.dropPathUnavailable":
    "无法读取该文件的路径，请先绑定工作区后再拖入",
  "chat.composer.shortcut.send": "发送消息",
  "chat.composer.shortcut.newline": "换行",
  "chat.composer.shortcut.pasteImage": "粘贴图片",
  "chat.composer.shortcut.reference": "引用文件 / 技能 / 知识库",
  "chat.composer.shortcut.dragFile": "拖入文件",
  "chat.composer.shortcut.addFileReference": "添加为文件引用",
  "chat.composer.shortcut.history": "翻找已发送内容",
  "chat.composer.shortcut.stopWhenEmpty": "输入框为空时停止本轮",
  "chat.composer.shortcut.allowPermission": "允许工具授权",
  "chat.composer.shortcut.denyPermission": "拒绝工具授权",
  "chat.composer.shortcut.commandPalette": "打开命令面板",
  "chat.composer.placeholder": "描述任务",
  "chat.composer.unsavedDraftLabel": "输入框里的未发送草稿",
  "chat.composer.showWorkspaceFiles": "显示工作区文件",
  "chat.composer.dropHint": "松开以添加图片或文件",
  "chat.composer.queue.title": "暂存区",
  "chat.composer.queue.stopping": "正在停止本轮…",
  "chat.composer.queue.autoSendAfterTurn": "本轮结束后自动发送",
  "chat.composer.queue.paused": "已暂停",
  "chat.composer.queue.sendNextTitle": "立即发送暂存区中的下一条",
  "chat.composer.queue.resume": "继续发送",
  "chat.composer.queue.remove": "从暂存区移除",
  "chat.composer.removeReferenceAria": "移除引用 {{name}}",
  "chat.composer.pendingImageAlt": "待发送图片",
  "chat.composer.removeImage": "移除图片",
  "chat.composer.inputAria": "消息输入",
  "chat.composer.shortcutsTitle": "输入快捷键说明",
  "chat.composer.shortcutsHeading": "输入快捷键",
  "chat.composer.send.imagesProcessing": "图片正在处理中…",
  "chat.composer.send.stopping": "本轮正在停止，消息会进入暂存区",
  "chat.composer.send.queueHint": "加入暂存区，本轮结束后自动发送",
  "chat.composer.send.send": "发送",
  "chat.composer.send.queueAria": "排队发送",
  "chat.composer.send.sendAria": "发送消息",
  "chat.composer.send.queue": "排队",
  "chat.composer.stop.waitingPrevious": "正在等待上一轮收尾",
  "chat.composer.stop.title": "停止本轮运行（暂存区会暂停）",
  "chat.composer.stop.aria": "停止运行",
  "chat.composer.stop.stopping": "停止中…",
  "chat.composer.stop.stop": "停止",

  // ---------------------------------------------------------------------------
  // 滚动
  // ---------------------------------------------------------------------------
  "chat.scroll.toBottom": "回到底部",

  // ---------------------------------------------------------------------------
  // 上下文占用
  // ---------------------------------------------------------------------------
  "chat.context.ariaValue": "上下文已用 {{percent}}%（{{used}} / {{max}} tokens）",
  "chat.context.ariaLabel": "上下文窗口占用",
  "chat.context.title": "上下文 {{used}} / {{max}} tokens（{{percent}}%）",
  "chat.context.startNewSession": "建议新建会话",
  "chat.context.window": "上下文窗口",
  "chat.context.turn": "本轮",
  "chat.context.inputValue": "{{tokens}} 输入",
  "chat.context.cacheValue": "{{tokens}} 缓存",
  "chat.context.sessionTotal": "会话累计",
  "chat.context.sessionTotalValue": "{{tokens}} tokens · {{turns}} 轮",
  "chat.context.cost": "费用",

  // ---------------------------------------------------------------------------
  // 数字员工选择器
  // ---------------------------------------------------------------------------
  "chat.employee.fallbackRole": "数字员工",
  "chat.employee.loading": "成员",
  "chat.employee.removed": "已移除成员",
  "chat.selector.runningSwitchHint": "本轮运行中，切换从下一轮生效",
  "chat.selector.navHint": "↑↓ 选择",

  // ---------------------------------------------------------------------------
  // @ / # 引用弹窗
  // ---------------------------------------------------------------------------
  "chat.mention.category.file.label": "文件",
  "chat.mention.category.file.description": "工作区中的文件，或从本机选择",
  "chat.mention.category.session.label": "会话",
  "chat.mention.category.session.description": "引用另一个会话的完整过程",
  "chat.mention.category.tool.label": "工具",
  "chat.mention.category.tool.description": "已接入的 MCP 服务",
  "chat.mention.category.skill.label": "技能",
  "chat.mention.category.skill.description": "已安装的 skill 技能",
  "chat.mention.category.prompt.label": "提示词",
  "chat.mention.category.prompt.description": "常用提示词模板",
  "chat.mention.category.knowledge.label": "知识库",
  "chat.mention.category.knowledge.description": "本地知识库资料",
  "chat.mention.session.dateTime": "{{month}}月{{day}}日 {{time}}",
  "chat.mention.session.detail": "{{count}} 条 · {{time}}",
  "chat.mention.defaultAliasAssistant": "助手",
  "chat.mention.defaultAliasDefault": "默认",
  "chat.mention.action.pickExternalFiles": "引用外部文件",
  "chat.mention.action.pickExternalFilesDetail": "从本机选择，可多选",
  "chat.mention.untitledSession": "未命名会话",
  "chat.mention.mcpFallbackDetail": "MCP 服务",
  "chat.mention.prompt.useMcp": "请使用 MCP 服务「{{name}}」中的工具。",
  "chat.mention.prompt.useSkill": "请使用技能「{{name}}」。",
  "chat.mention.prompt.useKnowledge":
    "请参考知识库「{{name}}」（目录：{{path}}）。",
  "chat.mention.prompt.useSession":
    "请读取另一个会话的原始记录文件（JSONL），并把它作为本次对话的上下文：@{{path}}",
  "chat.mention.knowledgeDetail": "{{count}} 个文件 · {{path}}",
  "chat.mention.empty.employeeFiltered": "没有匹配的数字员工",
  "chat.mention.empty.categoryFiltered": "没有匹配的引用类型",
  "chat.mention.empty.categoryItemFiltered": "没有匹配的{{label}}",
  "chat.mention.empty.fileLoadFailed": "文件列表加载失败：{{error}}",
  "chat.mention.empty.noFiles": "工作区中没有可引用的文件",
  "chat.mention.empty.bindWorkspace": "绑定工作区后，才能引用文件",
  "chat.mention.empty.noSessions": "没有其它可引用的会话",
  "chat.mention.empty.noMcp": "还没有接入 MCP 服务",
  "chat.mention.empty.noSkills": "还没有安装可用的技能",
  "chat.mention.empty.noPrompts": "提示词库还是空的",
  "chat.mention.empty.noKnowledge": "还没有创建知识库",
  "chat.mention.header.chooseCategory": "选择引用类型",
  "chat.mention.header.chooseEntry": "选择引用条目",
  "chat.mention.error.sessionFileNotFound":
    "找不到该会话的原始记录文件，可能还没有开始对话或已被清理",
  "chat.mention.backTitle": "返回上一级",
  "chat.mention.loading": "加载中...",

  // ---------------------------------------------------------------------------
  // 模型选择器
  // ---------------------------------------------------------------------------
  "chat.model.error.loadAgentConfigFailed": "读取 Agent 配置失败",
  "chat.model.followDefault": "跟随 Agent 默认",
  "chat.model.defaultLabel": "默认模型",
  "chat.model.sessionTitle": "本会话模型：{{value}}（不写回 settings.json）",
  "chat.model.followDefaultTitle": "跟随 Agent 默认模型",
  "chat.model.followDefaultTitleWithName": "跟随 Agent 默认模型：{{name}}",
  "chat.model.sessionMenuHeader": "本次会话模型",
  "chat.model.listHeader": "模型",
  "chat.effort.panelHeader": "推理档位",
  "chat.model.error.listFailed": "模型列表获取失败：{{error}}",
  "chat.model.loadingList": "正在获取模型列表…",
  "chat.model.currentNotInList": "当前使用：{{value}}（不在可用列表中）",
  "chat.model.noModels": "当前接入点没有返回模型列表",
  "chat.model.modelIdPlaceholder": "模型 ID",
  "chat.model.useCustom": "使用其他模型 ID…",

  // ---------------------------------------------------------------------------
  // 工具授权
  // ---------------------------------------------------------------------------
  "chat.permissionPrompt.inputTruncated": "…（已截断）",
  "chat.permissionPrompt.title": "需要授权",
  "chat.permissionPrompt.morePending": "还有 {{count}} 个",
  "chat.permissionPrompt.hideInput": "收起入参",
  "chat.permissionPrompt.showInput": "查看入参",
  "chat.permissionPrompt.denyTitle": "拒绝本次工具调用（Ctrl+Backspace）",
  "chat.permissionPrompt.deny": "拒绝",
  "chat.permissionPrompt.allowTitle": "允许本次工具调用（Ctrl+Enter）",
  "chat.permissionPrompt.retryAllow": "重试允许",
  "chat.permissionPrompt.allow": "允许",
  "chat.permissionPrompt.deliveryError":
    "授权未送达：{{error}}。请求仍然有效，请点击按钮重试。",
  "chat.permissionPrompt.error.notDelivered": "授权未送达：{{message}}。请重试",
  "chat.permissionPrompt.denyMessage": "用户在 Nova 中拒绝了这次工具调用",
  "chat.permissionPrompt.error.notAccepted": "主进程未接受这次授权回答",
  "chat.permissionPrompt.askTitle": "需要你回答问题",
  "chat.permissionPrompt.askMultiSelect": "可多选",
  "chat.permissionPrompt.askCustom": "其他（自行填写）",
  "chat.permissionPrompt.askCustomPlaceholder": "输入你的回答…",
  "chat.permissionPrompt.askSubmit": "提交回答",
  "chat.permissionPrompt.askSkip": "跳过",
  "chat.permissionPrompt.askProgress": "第 {{current}} / {{total}} 题",
  "chat.permissionPrompt.askAnswered": "已答问题 {{index}}",
  "chat.permissionPrompt.askUnanswered": "（未作答）",
  "chat.permissionPrompt.askNext": "下一个",
  "chat.permissionPrompt.askSkipTitle": "跳过问题，模型将得知未作答",

  // ---------------------------------------------------------------------------
  // 权限模式
  // ---------------------------------------------------------------------------
  "chat.permission.default.description": "只读自动放行，写操作先询问",
  "chat.permission.auto.description": "自动判断风险，高风险仍询问",
  "chat.permission.acceptEdits.description": "自动接受文件编辑，其余仍询问",
  "chat.permission.plan.description": "只读规划，不修改文件",
  "chat.permission.dontAsk.description": "不弹询问，未授权直接拒绝",
  "chat.permission.bypassPermissions.description": "跳过全部检查，仅受信环境使用",
  "chat.permission.customDescription": "自定义模式",
  "chat.permission.default.label": "默认",
  "chat.permission.auto.label": "自动",
  "chat.permission.acceptEdits.label": "接受编辑",
  "chat.permission.plan.label": "规划",
  "chat.permission.dontAsk.label": "不再询问",
  "chat.permission.bypassPermissions.label": "跳过全部检查",
  "chat.permission.customLabel": "自定义模式",
  "chat.permission.bypassConfirmTitle": "切换到「跳过全部检查」？",
  "chat.permission.bypassConfirmMessage": "在该模式下工具调用不再询问，Agent 可直接修改文件或执行命令。请仅在受信任的环境中使用。",
  "chat.permission.bypassConfirmLabel": "仍要切换",
  "chat.permission.runningSwitchHint": "本轮运行中，权限切换从下一轮生效",
  "chat.permission.currentTitle": "当前权限：{{label}} · {{description}}",
  "chat.effort.default.label": "默认",
  "chat.effort.default.description": "跟随 Agent 配置的默认推理档位",
  "chat.effort.low.label": "低",
  "chat.effort.low.description": "快速响应，适合简单任务",
  "chat.effort.medium.label": "中",
  "chat.effort.medium.description": "速度与深度平衡",
  "chat.effort.high.label": "高",
  "chat.effort.high.description": "更深入推理，适合复杂任务",
  "chat.effort.xhigh.label": "极高",
  "chat.effort.xhigh.description": "更深推理，耗时更长",
  "chat.effort.max.label": "最高",
  "chat.effort.max.description": "最大推理强度，耗时最长",
  "chat.effort.customDescription": "自定义档位",
  "chat.permission.sessionModeHeader": "本次会话的权限模式",
  "chat.permission.newSessionModeHeader": "新会话的权限模式（也决定后续新会话）",

  // ---------------------------------------------------------------------------
  // 工作区绑定
  // ---------------------------------------------------------------------------
  "chat.project.titleWithCwd": "工作目录：{{cwd}}（切换会重置 AI 上下文）",
  "chat.project.titleNoProject": "为本次会话指定一个工作区（可选）",
  "chat.project.placeholder": "指定工作区",
  "chat.workspace.emptyHint": "还没有工作区，先到「工作区」页面登记一个本地目录。",
  "chat.workspace.defaultName": "不使用工作区",
  "chat.workspace.defaultDetail": "在默认目录中运行",
  "chat.workspace.manage": "管理工作区…",
  "chat.workspace.manageDetail": "新增 / 删除工作区",
  "chat.workspace.header": "选择工作区",
  "chat.workspace.searchPlaceholder": "搜索工作区",
  "chat.workspace.noMatches": "没有匹配的工作区",

  // ---------------------------------------------------------------------------
  // 问题导航
  // ---------------------------------------------------------------------------
  "chat.questionNav.ariaLabel": "问题导航",
  "chat.questionNav.backToStart": "回到会话开头",
  "chat.questionNav.questionTitle": "第 {{index}} 个问题",
  "chat.questionNav.jumpToQuestion": "跳转到第 {{index}} 个问题",
  "chat.questionNav.scrollToLatest": "滚动到最新消息",

  // ---------------------------------------------------------------------------
  // 会话列表
  // ---------------------------------------------------------------------------
  "chat.session.date.withYear": "{{year}}年{{month}}月{{day}}日",
  "chat.session.date.withoutYear": "{{month}}月{{day}}日",
  "chat.session.defaultTitle": "新会话",
  "chat.session.group.pinned": "置顶",
  "chat.session.group.today": "今天",
  "chat.session.group.yesterday": "昨天",
  "chat.session.group.week": "本周",
  "chat.session.group.earlier": "更早",
  "chat.session.discardDraftTitle": "放弃未发送的草稿？",
  "chat.session.discardDraftMessage":
    "新建会话会清空当前输入框里的正文、图片与引用。",
  "chat.session.discardDraftConfirm": "放弃并新建",
  "chat.session.batchDeleteTitle": "删除 {{count}} 个会话？",
  "chat.session.deleteIrreversible": "此操作不可恢复。",
  "chat.session.delete": "删除",
  "chat.session.batchDeleted": "已删除 {{count}} 个会话",
  "chat.session.batchDeleteFailed": "{{count}} 个会话删除失败，请重试",
  "chat.session.exported": "会话已导出到 {{path}}",
  "chat.session.selectedCount": "已选 {{selected}} / {{total}}",
  "chat.session.title": "会话",
  "chat.session.deselectAll": "取消全选",
  "chat.session.selectAll": "全选",
  "chat.session.deleting": "正在删除",
  "chat.session.deleteSelected": "删除所选 {{count}} 个会话",
  "chat.session.exitSelection": "退出多选",
  "chat.session.newSession": "新建会话",
  "chat.session.loadFailed": "会话列表加载失败",
  "chat.session.emptyTitle": "还没有会话",
  "chat.session.emptyDescription":
    "直接在右侧输入消息即可开始。需要读写本地文件时，在输入框旁选择一个工作区。",
  "chat.session.searchPlaceholder": "搜索会话标题",
  "chat.session.noMatchesTitle": "没有匹配的会话",
  "chat.session.noMatchesDescription": "没有标题包含「{{query}}」的会话。",
  "chat.session.clearSearch": "清除搜索",
  "chat.session.expandGroup": "展开{{label}}",
  "chat.session.collapseGroup": "收起{{label}}",
  "chat.session.pendingPermissionBadge": "{{count}} 待授权",
  "chat.session.runningBadge": "{{count}} 执行中",
  "chat.session.deleteTitle": "删除会话「{{title}}」？",
  "chat.session.renameInputAria": "会话标题",
  "chat.session.confirmRenameAria": "确认重命名",
  "chat.session.messageCount": "{{count}} 条",
  "chat.session.waitingPermission": "等待授权",
  "chat.session.runningLabel": "正在执行",
  "chat.session.running": "执行中",
  "chat.session.queuedCount": "{{count}} 条待发送",
  "chat.session.unpin": "取消置顶",
  "chat.session.pin": "置顶",
  "chat.session.rename": "重命名",
  "chat.session.share": "分享会话",
  "chat.session.multiSelect": "多选",
  "chat.session.deleteSession": "删除会话",
  "chat.session.loadingAria": "正在加载会话列表",
  "chat.session.showMore": "显示更多（剩余 {{count}} 个）",

  // ---------------------------------------------------------------------------
  // 思考 / 工具卡片
  // ---------------------------------------------------------------------------
  "chat.thinking.title": "思考过程",
  "chat.process.title": "过程分析",
  "chat.process.running": "分析中",
  "chat.thinking.running": "思考中",
  "chat.tool.collapse": "收起",
  "chat.tool.expandAll": "展开全部",
  "chat.tool.copiedFull": "已复制完整内容",
  "chat.tool.copyFull": "复制完整内容",
  "chat.tool.status.failed": "失败",
  "chat.tool.status.done": "完成",
  "chat.tool.status.running": "进行中",
  "chat.tool.status.pending": "未完成",
  "chat.tool.fileCount": "{{count}} 个文件",
  "chat.tool.input": "输入",
  "chat.tool.error": "错误",
  "chat.tool.output": "输出",
  "chat.tool.images": "图片",
  "chat.tool.imageAlt": "工具输出图片 {{index}}",
  "chat.subagent.title": "委派智能体",
  "chat.subagent.parallel": "{{count}} 个并行运行",
  "chat.subagent.main": "主会话",
  "chat.subagent.detail": "详情",
  "chat.subagent.detailTitle": "子代理执行过程",
  "chat.subagent.status.running": "进行中",
  "chat.subagent.status.completed": "已完成",
  "chat.subagent.status.stopped": "已停止",
  "chat.subagent.status.failed": "失败",
  "chat.subagent.result": "结果摘要",
  "chat.subagent.prompt": "任务说明",
  "chat.subagent.process": "执行过程",
  "chat.subagent.taskType": "子代理类型",
  "chat.subagent.model": "模型",
  "chat.subagent.agentId": "代理 ID",
  "chat.subagent.duration": "耗时",
  "chat.subagent.loadingTranscript": "正在加载执行过程…",
  "chat.subagent.noTranscript": "暂无执行过程记录",
  "chat.subagent.loadFailed": "加载执行过程失败",
  "chat.subagent.seconds": "{{count}} 秒",
  "chat.subagent.minutes": "{{minutes}} 分 {{seconds}} 秒",
  "chat.toolDiff.changedFallback": "变更",
  "chat.toolDiff.hiddenLines": "… 已折叠 {{count}} 行",

  // ---------------------------------------------------------------------------
  // 图片附件
  // ---------------------------------------------------------------------------
  "chat.image.clipboardName": "剪贴板图片",
  "chat.image.error.readNamed": "无法读取图片「{{name}}」",
  "chat.image.error.encodeFailed": "图片编码失败",
  "chat.image.error.readFailed": "图片读取失败",
  "chat.image.error.unsupportedType": "仅支持 PNG / JPEG / WebP / GIF 图片",
  "chat.image.error.invalidDimensions": "图片尺寸异常，无法发送",
  "chat.image.error.canvasUnsupported": "当前环境不支持图片处理",
  "chat.image.error.tooLarge": "图片过大，请压缩后再发送",

  // ---------------------------------------------------------------------------
  // 主进程会话 IPC
  // ---------------------------------------------------------------------------
  "chat.session.error.invalidModelId": "模型 ID 不合法",
  "chat.session.error.unknownAgent": "未知 Agent：{{agentId}}",
  "chat.session.error.projectNotFound": "项目不存在",
  "chat.session.error.titleEmpty": "会话标题不能为空",
  "chat.session.error.titleTooLong": "会话标题不能超过 120 个字符",
  "chat.session.error.sessionNotFound": "会话不存在",
  "chat.session.error.nothingToExport": "该会话还没有可导出的内容",
  "chat.session.error.cannotSetPermissionMode":
    "工作流 / Issue 会话不能修改权限模式",
  "chat.session.error.issueCannotSetPermissionMode":
    "Issue 会话不能修改权限模式",
  "chat.session.error.permissionModeEmpty": "权限模式不能为空",
  "chat.session.error.permissionModeInvalid": "权限模式不合法",
  "chat.session.error.cannotSetModel": "工作流 / Issue 会话不能修改模型",
  "chat.session.error.issueCannotSetModel": "Issue 会话不能修改模型",
  "chat.session.error.invalidEffortLevel": "无效的推理档位：{{value}}",
  "chat.session.error.cannotSetEffort": "工作流 / Issue 会话不能修改推理档位",
  "chat.session.error.issueCannotSetEffort": "Issue 会话不能修改推理档位",
  "chat.session.error.cannotSwitchWorkspace": "工作流 / Issue 会话不能切换工作区",
  "chat.session.error.importHistoryFailed":
    "切换工作区前导入旧会话历史失败：{{error}}",
  "chat.session.error.runningCannotSwitchWorkspace":
    "会话正在运行，请先停止再切换工作区",
  "chat.session.marker.switchedWorkspace":
    "已切换到工作区「{{name}}」。以上为旧对话，不参与新工作区的上下文。",
  "chat.session.marker.unboundWorkspace":
    "已解除工作区绑定，后续对话使用默认目录。以上为旧对话，不参与新的上下文。",

  // ---------------------------------------------------------------------------
  // 对话 store
  // ---------------------------------------------------------------------------
  "chat.store.error.runningSwitchProject": "会话正在运行，请先停止再切换项目",
  "chat.store.toast.workspaceSwitchedQueueCleared": "工作区已切换，暂存消息已清空",
  "chat.store.error.pinFailed": "置顶状态保存失败，请重试",
  "chat.store.error.deleteFailed": "删除失败，会话仍保留在列表中",
  "chat.store.error.noAgent":
    "未检测到可用的 Agent，请先完成安装或在 Agent 配置中选择",
  "chat.store.error.noRetrySession": "当前没有可重试的会话",
  "chat.store.error.retryWhileRunning": "当前会话仍在运行，请等待本轮结束后再重试",
  "chat.store.error.retryReplyNotFound": "找不到要重试的回复",
  "chat.store.error.retryUserMessageNotFound": "没有找到可重试的用户消息",
  "chat.store.error.retryImagesUnreadable":
    "原消息中的图片无法重新读取，请重新附加图片后再发送",
  // ---------------------------------------------------------------------------
  // 表情选择器
  // ---------------------------------------------------------------------------
  "chat.emoji.button": "表情",
  "chat.emoji.title": "表情",
  "chat.emoji.searchPlaceholder": "搜索表情",
  "chat.emoji.empty": "没有找到匹配的表情",
  "chat.emoji.category.smileys": "笑脸",
  "chat.emoji.category.gestures": "手势",
  "chat.emoji.category.symbols": "爱心与符号",
  "chat.emoji.category.nature": "动物与自然",
  "chat.emoji.category.foods": "食物与饮品",
  "chat.emoji.category.activity": "活动与庆祝",
  "chat.emoji.category.objects": "物品与工具",
  "chat.mention.button": "@ 成员",
  "chat.mention.referenceButton": "引用内容",
} as const;
