/** shell namespace dictionary (zh-CN source) */
export const shell = {
  // ---------------------------------------------------------------------------
  // 通用外壳 / UI 组件
  // ---------------------------------------------------------------------------
  "shell.action.close": "关闭",
  "shell.action.refresh": "刷新",
  "shell.action.confirmDelete": "确认删除",
  "shell.action.copyCode": "复制代码",
  "shell.action.copied": "已复制",
  "shell.action.expandOptions": "展开候选项",
  "shell.action.dismissToast": "关闭提醒",
  "shell.action.goManageWorkspaces": "去管理工作区",

  "shell.combobox.noMatch": "无匹配项",
  "shell.combobox.noMatchFreeText": "无匹配项，可直接输入自定义值",
  "shell.select.placeholder": "请选择",
  "shell.select.empty": "暂无可选项",
  "shell.noWorkspace.title": "还没有工作区",
  "shell.running": "正在运行",
  "shell.toggle.enabled": "已启用",
  "shell.toggle.disabled": "已停用",

  "shell.errorBoundary.title": "界面出现异常",
  "shell.errorBoundary.description":
    "这是界面层的渲染错误，会话与设置数据都保存在主进程，重新加载即可恢复。",

  "shell.markdown.imageLoadFailed": "图片无法加载：{{target}}",
  "shell.markdown.copyFailed": "复制失败，请手动选择代码",

  // ---------------------------------------------------------------------------
  // 命令面板
  // ---------------------------------------------------------------------------
  "shell.commandPalette.ariaLabel": "命令面板",
  "shell.commandPalette.searchLabel": "搜索命令或页面",
  "shell.commandPalette.searchPlaceholder": "搜索页面或动作…",
  "shell.commandPalette.listLabel": "命令列表",
  "shell.commandPalette.empty": "没有匹配的页面或动作",
  "shell.commandPalette.newSession.label": "新建会话",
  "shell.commandPalette.newSession.hint": "回到对话页并聚焦输入框",
  "shell.commandPalette.openSettings.label": "打开设置",
  "shell.commandPalette.openSettings.hint": "通用 / 外观 / 关于与更新",
  "shell.commandPalette.nav.chat.label": "会话管理",
  "shell.commandPalette.nav.chat.hint": "对话与历史会话",
  "shell.commandPalette.nav.todos.label": "待办事项",
  "shell.commandPalette.nav.todos.hint": "任务清单与周报",
  "shell.commandPalette.nav.workspaces.label": "工作区",
  "shell.commandPalette.nav.workspaces.hint": "文件、Git 与终端",
  "shell.commandPalette.nav.workflow.label": "工作流",
  "shell.commandPalette.nav.workflow.hint": "编排画布与运行记录",
  "shell.commandPalette.nav.triggers.label": "触发器",
  "shell.commandPalette.nav.triggers.hint": "定时与事件绑定",
  "shell.commandPalette.nav.issues.label": "Issues",
  "shell.commandPalette.nav.issues.hint": "看板与执行记录",
  "shell.commandPalette.nav.employees.label": "数字员工",
  "shell.commandPalette.nav.employees.hint": "人设、技能与能力绑定",
  "shell.commandPalette.nav.mcp.label": "MCP",
  "shell.commandPalette.nav.mcp.hint": "服务定义与导入",
  "shell.commandPalette.nav.skills.label": "SKILL",
  "shell.commandPalette.nav.skills.hint": "技能文件管理",
  "shell.commandPalette.nav.prompts.label": "提示词",
  "shell.commandPalette.nav.prompts.hint": "常用提示词库",
  "shell.commandPalette.nav.knowledge.label": "知识库",
  "shell.commandPalette.nav.knowledge.hint": "文档与全文检索",
  "shell.commandPalette.nav.agents.label": "Agent 配置",
  "shell.commandPalette.nav.agents.hint": "模型与运行配置",
  "shell.commandPalette.nav.usage.label": "用量统计",
  "shell.commandPalette.nav.usage.hint": "Token 与费用分析",

  // ---------------------------------------------------------------------------
  // 渲染进程工具函数 / 未保存守卫 / 状态
  // ---------------------------------------------------------------------------
  "shell.utils.untitled": "未命名",
  "shell.utils.justNow": "刚刚",
  "shell.utils.minutesAgo": "{{count}}分钟前",
  "shell.utils.hoursAgo": "{{count}}小时前",
  "shell.utils.daysAgo": "{{count}}天前",
  "shell.utils.truncated": "{{text}}\n\n…（共 {{count}} 字符，已截断）",
  "shell.errors.unknown": "发生未知错误",

  "shell.unsavedGuard.summaryMany":
    "{{shown}} 等 {{count}} 处尚未保存，离开会丢失这些修改。",
  "shell.unsavedGuard.summaryOne": "{{shown}}尚未保存，离开会丢失这些修改。",
  "shell.unsavedGuard.currentContent": "当前编辑内容",
  "shell.unsavedGuard.title": "有未保存的修改",
  "shell.unsavedGuard.confirm": "放弃并离开",
  "shell.unsavedGuard.cancel": "继续编辑",
  "shell.unsavedGuard.saveFailed": "保存失败",

  "shell.terminal.defaultName": "终端",
  "shell.updater.available":
    "发现新版本 v{{version}}，可在「设置 → 关于与更新」中下载。",

  // ---------------------------------------------------------------------------
  // 皮肤与字体预设
  // ---------------------------------------------------------------------------
  "shell.skin.obsidian.name": "Nova · 曜石",
  "shell.skin.obsidian.description": "纯黑 OLED、零色偏石墨、蓝色",
  "shell.skin.obsidian-dark.name": "Nova · 曜石黑",
  "shell.skin.obsidian-dark.description": "中性石墨黑、烟熏哑光表面、钴蓝强调",
  "shell.skin.daylight-crystal.name": "Nova · 白昼冷晶",
  "shell.skin.daylight-crystal.description": "冷石板灰白、钴蓝、双层冷调微投影",
  "shell.skin.warm-alabaster.name": "Nova · 暖白画册",
  "shell.skin.warm-alabaster.description": "暖白纸面、赤陶红、画册式柔光",

  "shell.fontPreset.system": "系统默认",
  "shell.fontPreset.yahei": "微软雅黑",
  "shell.fontPreset.mono": "等宽",
  "shell.fontPreset.sourceHan": "思源黑体",
  "shell.fontPreset.simsun": "宋体",
  "shell.fontPreset.kaiti": "楷体",

  // ---------------------------------------------------------------------------
  // 主进程
  // ---------------------------------------------------------------------------
  "shell.main.contextMenu.copy": "复制",
  "shell.main.contextMenu.cut": "剪切",
  "shell.main.contextMenu.paste": "粘贴",
  "shell.main.contextMenu.selectAll": "全选",
  "shell.main.trigger.titleRequired": "触发器标题不能为空",
  "shell.main.ipc.windowClosedDeny":
    "Nova 窗口已关闭，无法确认工具授权，已自动拒绝该工具调用。",
  "shell.main.updater.devDisabled": "开发模式下不检查更新，打包安装后生效。",
  "shell.main.db.notInitialized": "数据库尚未初始化",
  "shell.main.db.schemaTooNew":
    "数据库 schema 版本 {{version}} 高于当前应用支持的 {{supported}}，请升级 Nova Studio 后重试",
  "shell.main.db.unnamedSkill": "未命名技能",
  "shell.main.db.unnamedMcp": "未命名 MCP",
  "shell.main.db.newSessionTitle": "新会话",
  "shell.main.db.defaultNodeName": "节点 {{index}}",
  "shell.main.attachments.unsupportedImageType": "不支持的图片类型：{{mediaType}}",
  "shell.main.attachments.emptyImage": "图片内容为空",
  "shell.main.ids.invalid": "非法{{label}} id: {{id}}",
  "shell.main.ids.label.session": "会话",
  "shell.main.session.unknownAgent": "未知 Agent：{{agentId}}",
  "shell.main.session.titlePurpose": "自动生成会话标题",
  "shell.main.lifecycle.stepTimeout": "超过 {{ms}}ms",

  // ---------------------------------------------------------------------------
  // 会话导出（Markdown 转录）
  // ---------------------------------------------------------------------------
  "shell.transcript.untitledSession": "未命名会话",
  "shell.transcript.unknownEmployee": "未知员工",
  "shell.transcript.meta.sessionId": "- 会话 ID：`{{id}}`",
  "shell.transcript.meta.createdAt": "- 创建时间：{{time}}",
  "shell.transcript.meta.updatedAt": "- 最后更新：{{time}}",
  "shell.transcript.meta.cwd": "- 工作目录：`{{path}}`",
  "shell.transcript.meta.agent": "- Agent：{{name}}",
  "shell.transcript.meta.employee": "- 数字员工：{{name}}",
  "shell.transcript.meta.messageCount": "- 消息数：{{count}}",
  "shell.transcript.headerNote":
    "> 由 Nova Studio 导出，包含完整的对话、思考过程与工具调用记录。",
  "shell.transcript.emptyMessages": "_该会话还没有可导出的消息。_",
  "shell.transcript.defaultFileName": "会话导出",
  "shell.transcript.role.user": "用户",
  "shell.transcript.role.system": "系统",
  "shell.transcript.role.assistant": "助手",
  "shell.transcript.role.assistantNamed": "助手 · {{name}}",
  "shell.transcript.thinkingSummary": "思考过程",
  "shell.transcript.eventError": "> **错误**：{{message}}",
  "shell.transcript.eventWarning": "> **提示**：{{message}}",
  "shell.transcript.usage":
    "> 用量：输入 {{input}} / 输出 {{output}} tokens{{cost}}",
  "shell.transcript.imagesAttached":
    "> 附带 {{count}} 张图片（未包含在导出文件中）。",
  "shell.transcript.noExportableContent": "_（本条消息没有可导出的内容）_",
  "shell.transcript.reference.kind.file": "文件",
  "shell.transcript.reference.kind.session": "会话",
  "shell.transcript.reference.kind.tool": "工具",
  "shell.transcript.reference.kind.skill": "技能",
  "shell.transcript.reference.kind.knowledge": "知识库",
  "shell.transcript.reference": "> 引用{{kind}}：{{name}}",
  "shell.transcript.toolCall": "**工具调用 · `{{name}}`**",
  "shell.transcript.toolTarget": "操作对象：`{{target}}`",
  "shell.transcript.toolResult": "**工具结果 · `{{name}}`**{{failed}}",
  "shell.transcript.toolFailed": "（失败）",
  "shell.transcript.toolImages":
    "> 工具返回 {{count}} 张图片（未包含在导出文件中）。",
  "shell.transcript.truncated":
    "{{text}}\n…（内容过长，已截断；原文 {{count}} 字符）",
  "shell.main.windowNotReady": "窗口未就绪",
} as const;
