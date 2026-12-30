import type { chat as zh } from "../zh-CN/chat.ts";

/** chat namespace dictionary (Traditional Chinese, Taiwan) */
export const chat: Record<keyof typeof zh, string> = {
  // ---------------------------------------------------------------------------
  // 通用
  // ---------------------------------------------------------------------------
  "chat.common.imagePlaceholder": "[圖片]",
  "chat.common.imageAlt": "圖片",
  "chat.common.listSeparator": "、",
  "chat.settings.saveFailed": "設定儲存失敗",

  // ---------------------------------------------------------------------------
  // 星期 / 日期
  // ---------------------------------------------------------------------------
  "chat.weekday.0": "週日",
  "chat.weekday.1": "週一",
  "chat.weekday.2": "週二",
  "chat.weekday.3": "週三",
  "chat.weekday.4": "週四",
  "chat.weekday.5": "週五",
  "chat.weekday.6": "週六",

  // ---------------------------------------------------------------------------
  // Agent 選擇器
  // ---------------------------------------------------------------------------
  "chat.agentSelector.ready": "就緒",
  "chat.agentSelector.notDetected": "未偵測",
  "chat.agentSelector.detecting": "偵測中…",
  "chat.agentSelector.selectAgent": "選擇 Agent",
  "chat.agentSelector.lockedTitle": "工作階段已開始，Agent 不可更換",
  "chat.agentSelector.chooseTitle": "選擇本次工作階段使用的 Agent",
  "chat.agentSelector.menuHint": "為本次新工作階段選擇 Agent",
  "chat.agentSelector.empty": "未偵測到可用的 Agent",
  "chat.agentSelector.notInstalled": "未安裝",
  "chat.agentNotInstalled.title": "未偵測到可用的 Agent CLI",
  "chat.agentNotInstalled.desc": "目前尚未安裝或偵測到 Agent 命令列工具，請先完成安裝再傳送訊息。",
  "chat.agentNotInstalled.action": "去安裝",
  "chat.agentSelector.configHint": "模型、權限等執行設定繼承「Agent 設定」",

  // ---------------------------------------------------------------------------
  // 訊息清單
  // ---------------------------------------------------------------------------
  "chat.messages.loadingEarlier": "正在載入更早的訊息…",
  "chat.messages.loadEarlierFailed": "載入失敗，點擊重試",
  "chat.messages.loadEarlier": "載入更早的訊息",
  "chat.messages.followDefaultModel": "跟隨預設模型",
  "chat.messages.historyRestoring": "歷史記錄正在恢復中",
  "chat.messages.historyLoadFailed": "歷史記錄載入失敗",
  "chat.messages.emptyMessage": "（空訊息）",
  "chat.messages.creatingSession": "正在建立工作階段並傳送…",
  "chat.messages.editTitle": "放回輸入框繼續編輯",
  "chat.messages.editAria": "編輯這則訊息",
  "chat.messages.edit": "編輯",
  "chat.messages.copyMessageTitle": "複製這則訊息",
  "chat.messages.copyAnswerTitle": "複製整則回答",
  "chat.messages.regenerateRunning": "目前工作階段正在執行，結束後可重新產生",
  "chat.messages.regenerateTitle": "重新產生這則回答",
  "chat.messages.regenerate": "重新產生",
  "chat.messages.copyFailedManual": "複製失敗，請手動選取文字",
  "chat.messages.copied": "已複製",
  "chat.messages.copy": "複製",
  "chat.messages.running": "正在執行",
  "chat.messages.expandAnswer": "展開完整回答（共 {{count}} 字）",
  "chat.messages.collapseAnswer": "收合回答",
  "chat.messages.errorCopied": "錯誤訊息已複製",
  "chat.messages.copyFailed": "複製失敗",
  "chat.messages.retryTurn": "重新執行這一輪",
  "chat.messages.copyError": "複製錯誤訊息",

  // ---------------------------------------------------------------------------
  // 空工作階段起手式
  // ---------------------------------------------------------------------------
  "chat.empty.suggestion.workspace.label": "了解目前工作區",
  "chat.empty.suggestion.workspace.description": "先查看目錄結構與主要模組",
  "chat.empty.suggestion.workspace.prompt":
    "先瀏覽目前的工作區，介紹一下專案結構與主要模組。",
  "chat.empty.suggestion.requirement.label": "拆解一個需求",
  "chat.empty.suggestion.requirement.description": "把需求拆成可執行的任務",
  "chat.empty.suggestion.requirement.prompt":
    "我有一個需求，幫我拆解成可執行的開發任務。",
  "chat.empty.suggestion.weekly.label": "寫一份週報",
  "chat.empty.suggestion.weekly.description": "彙總最近的提交與變更",
  "chat.empty.suggestion.weekly.prompt":
    "根據我最近的工作，幫我寫一份本週週報。",
  "chat.empty.suggestion.troubleshoot.label": "排查一個問題",
  "chat.empty.suggestion.troubleshoot.description": "從日誌與錯誤中找出原因",
  "chat.empty.suggestion.troubleshoot.prompt":
    "幫我排查一個問題，先問我幾個關鍵資訊。",
  "chat.empty.title": "從一個任務開始",
  "chat.empty.subtitleProject":
    "在「{{name}}」中開始工作。描述任務，需要讀寫檔案時 Agent 會在該目錄中執行。",
  "chat.empty.subtitleNoProject":
    "描述任務；在輸入框旁綁定工作區後，Agent 才能讀寫本機檔案。",
  "chat.empty.noWorkspace": "未綁定工作區",
  "chat.empty.shortcutHint":
    "Enter 傳送 · Shift + Enter 換行 · @ 引用內容",
  "chat.empty.shortcutHintGroup":
    "Enter 傳送 · Shift + Enter 換行 · @ 指定成員 · # 引用內容",

  // ---------------------------------------------------------------------------
  // 中央標籤列
  // ---------------------------------------------------------------------------
  "chat.tabs.terminalName": "終端機 {{index}}",
  "chat.tabs.closeTerminalTitleSingle": "關閉這個終端機？",
  "chat.tabs.closeTerminalTitleMany": "關閉這 {{count}} 個終端機？",
  "chat.tabs.closeTerminalMessage": "正在執行的命令會被終止，未儲存的互動無法恢復。",
  "chat.tabs.closeTerminalConfirm": "關閉終端機",
  "chat.tabs.chat": "對話",
  "chat.tabs.unsaved": "未儲存",
  "chat.tabs.unsavedTitle": "有未儲存的修改",
  "chat.tabs.closeTabNamed": "關閉 {{name}}",
  "chat.tabs.renameTerminal": "重新命名終端機",
  "chat.tabs.exited": "已結束",
  "chat.tabs.running": "執行中",
  "chat.tabs.exitedTooltip": "終端機已結束（{{code}}）",
  "chat.tabs.runningTooltip": "終端機執行中",
  "chat.tabs.newTerminal": "新增終端機",
  "chat.tabs.close": "關閉",
  "chat.tabs.closeOthers": "關閉其他",
  "chat.tabs.closeLeft": "關閉左側",
  "chat.tabs.closeRight": "關閉右側",
  "chat.tabs.closeAll": "全部關閉",

  // ---------------------------------------------------------------------------
  // 輸入框
  // ---------------------------------------------------------------------------
  "chat.composer.images.maxCount":
    "已達單則訊息 {{max}} 張圖片上限，請先移除部分圖片後再試",
  "chat.composer.images.countTrimmed":
    "單則訊息最多 {{max}} 張圖片，其餘 {{skipped}} 張未附加",
  "chat.composer.images.totalSizeExceeded":
    "圖片總大小超過 20MB，部分圖片未附加；請壓縮或分批傳送",
  "chat.composer.images.processingWait": "圖片正在處理，請稍候再傳送",
  "chat.composer.images.processing": "正在處理圖片…",
  "chat.composer.dropPathUnavailable":
    "無法讀取該檔案的路徑，請先綁定工作區後再拖入",
  "chat.composer.shortcut.send": "傳送訊息",
  "chat.composer.shortcut.newline": "換行",
  "chat.composer.shortcut.pasteImage": "貼上圖片",
  "chat.composer.shortcut.reference": "引用檔案 / 技能 / 知識庫",
  "chat.composer.shortcut.dragFile": "拖入檔案",
  "chat.composer.shortcut.addFileReference": "新增為檔案引用",
  "chat.composer.shortcut.history": "翻找已傳送的內容",
  "chat.composer.shortcut.stopWhenEmpty": "輸入框為空時停止本輪",
  "chat.composer.shortcut.allowPermission": "允許工具授權",
  "chat.composer.shortcut.denyPermission": "拒絕工具授權",
  "chat.composer.shortcut.commandPalette": "開啟命令面板",
  "chat.composer.placeholder": "描述任務",
  "chat.composer.unsavedDraftLabel": "輸入框中的未傳送草稿",
  "chat.composer.showWorkspaceFiles": "顯示工作區檔案",
  "chat.composer.dropHint": "放開以新增圖片或檔案",
  "chat.composer.queue.title": "暫存區",
  "chat.composer.queue.stopping": "正在停止本輪…",
  "chat.composer.queue.autoSendAfterTurn": "本輪結束後自動傳送",
  "chat.composer.queue.paused": "已暫停",
  "chat.composer.queue.sendNextTitle": "立即傳送暫存區中的下一則",
  "chat.composer.queue.resume": "繼續傳送",
  "chat.composer.queue.remove": "從暫存區移除",
  "chat.composer.removeReferenceAria": "移除引用 {{name}}",
  "chat.composer.pendingImageAlt": "待傳送圖片",
  "chat.composer.removeImage": "移除圖片",
  "chat.composer.inputAria": "訊息輸入",
  "chat.composer.shortcutsTitle": "輸入快捷鍵說明",
  "chat.composer.shortcutsHeading": "輸入快捷鍵",
  "chat.composer.send.imagesProcessing": "圖片正在處理中…",
  "chat.composer.send.stopping": "本輪正在停止，訊息會進入暫存區",
  "chat.composer.send.queueHint": "加入暫存區，本輪結束後自動傳送",
  "chat.composer.send.send": "傳送",
  "chat.composer.send.queueAria": "排隊傳送",
  "chat.composer.send.sendAria": "傳送訊息",
  "chat.composer.send.queue": "排隊",
  "chat.composer.stop.waitingPrevious": "正在等待上一輪收尾",
  "chat.composer.stop.title": "停止本輪執行（暫存區會暫停）",
  "chat.composer.stop.aria": "停止執行",
  "chat.composer.stop.stopping": "停止中…",
  "chat.composer.stop.stop": "停止",

  // ---------------------------------------------------------------------------
  // 捲動
  // ---------------------------------------------------------------------------
  "chat.scroll.toBottom": "回到最下方",

  // ---------------------------------------------------------------------------
  // 上下文佔用
  // ---------------------------------------------------------------------------
  "chat.context.ariaValue": "上下文已用 {{percent}}%（{{used}} / {{max}} tokens）",
  "chat.context.ariaLabel": "上下文視窗使用量",
  "chat.context.title": "上下文 {{used}} / {{max}} tokens（{{percent}}%）",
  "chat.context.startNewSession": "建議開新工作階段",
  "chat.context.window": "上下文視窗",
  "chat.context.turn": "本輪",
  "chat.context.inputValue": "{{tokens}} 輸入",
  "chat.context.cacheValue": "{{tokens}} 快取",
  "chat.context.sessionTotal": "工作階段累計",
  "chat.context.sessionTotalValue": "{{tokens}} tokens · {{turns}} 輪",
  "chat.context.cost": "費用",

  // ---------------------------------------------------------------------------
  // 數位員工選擇器
  // ---------------------------------------------------------------------------
  "chat.employee.fallbackRole": "數位員工",
  "chat.employee.loading": "成員",
  "chat.employee.removed": "已移除成員",
  "chat.selector.runningSwitchHint": "本輪執行中，切換從下一輪生效",
  "chat.selector.navHint": "↑↓ 選擇",

  // ---------------------------------------------------------------------------
  // @ / # 引用彈窗
  // ---------------------------------------------------------------------------
  "chat.mention.category.file.label": "檔案",
  "chat.mention.category.file.description": "工作區中的檔案，或從本機選擇",
  "chat.mention.category.session.label": "工作階段",
  "chat.mention.category.session.description": "引用另一個工作階段的完整過程",
  "chat.mention.category.tool.label": "工具",
  "chat.mention.category.tool.description": "已接入的 MCP 服務",
  "chat.mention.category.skill.label": "技能",
  "chat.mention.category.skill.description": "已安裝的 Skill 技能",
  "chat.mention.category.prompt.label": "提示詞",
  "chat.mention.category.prompt.description": "常用提示詞範本",
  "chat.mention.category.knowledge.label": "知識庫",
  "chat.mention.category.knowledge.description": "本機知識庫資料",
  "chat.mention.session.dateTime": "{{month}}月{{day}}日 {{time}}",
  "chat.mention.session.detail": "{{count}} 則 · {{time}}",
  "chat.mention.defaultAliasAssistant": "助手",
  "chat.mention.defaultAliasDefault": "預設",
  "chat.mention.action.pickExternalFiles": "引用外部檔案",
  "chat.mention.action.pickExternalFilesDetail": "從本機選擇，可多選",
  "chat.mention.untitledSession": "未命名工作階段",
  "chat.mention.mcpFallbackDetail": "MCP 服務",
  "chat.mention.prompt.useMcp": "請使用 MCP 服務「{{name}}」中的工具。",
  "chat.mention.prompt.useSkill": "請使用技能「{{name}}」。",
  "chat.mention.prompt.useKnowledge":
    "請參考知識庫「{{name}}」（目錄：{{path}}）。",
  "chat.mention.prompt.useSession":
    "請讀取另一個工作階段的原始記錄檔案（JSONL），並將其作為本次對話的上下文：@{{path}}",
  "chat.mention.knowledgeDetail": "{{count}} 個檔案 · {{path}}",
  "chat.mention.empty.employeeFiltered": "沒有符合的數位員工",
  "chat.mention.empty.categoryFiltered": "沒有符合的引用類型",
  "chat.mention.empty.categoryItemFiltered": "沒有符合的{{label}}",
  "chat.mention.empty.fileLoadFailed": "檔案清單載入失敗：{{error}}",
  "chat.mention.empty.noFiles": "工作區中沒有可引用的檔案",
  "chat.mention.empty.bindWorkspace": "綁定工作區後，才能引用檔案",
  "chat.mention.empty.noSessions": "沒有其他可引用的工作階段",
  "chat.mention.empty.noMcp": "還沒有接入 MCP 服務",
  "chat.mention.empty.noSkills": "還沒有安裝可用的技能",
  "chat.mention.empty.noPrompts": "提示詞庫還是空的",
  "chat.mention.empty.noKnowledge": "還沒有建立知識庫",
  "chat.mention.header.chooseCategory": "選擇引用類型",
  "chat.mention.header.chooseEntry": "選擇引用項目",
  "chat.mention.error.sessionFileNotFound":
    "找不到該工作階段的原始記錄檔案，可能尚未開始對話或已被清理",
  "chat.mention.backTitle": "返回上一層",
  "chat.mention.loading": "載入中...",

  // ---------------------------------------------------------------------------
  // 模型選擇器
  // ---------------------------------------------------------------------------
  "chat.model.error.loadAgentConfigFailed": "讀取 Agent 設定失敗",
  "chat.model.followDefault": "跟隨 Agent 預設",
  "chat.model.defaultLabel": "預設模型",
  "chat.model.sessionTitle": "本工作階段模型：{{value}}（不寫回 settings.json）",
  "chat.model.followDefaultTitle": "跟隨 Agent 預設模型",
  "chat.model.followDefaultTitleWithName": "跟隨 Agent 預設模型：{{name}}",
  "chat.model.sessionMenuHeader": "本次工作階段模型",
  "chat.model.listHeader": "模型",
  "chat.effort.panelHeader": "推理檔位",
  "chat.model.error.listFailed": "模型清單取得失敗：{{error}}",
  "chat.model.loadingList": "正在取得模型清單…",
  "chat.model.currentNotInList": "目前使用：{{value}}（不在可用清單中）",
  "chat.model.noModels": "目前的接入點沒有回傳模型清單",
  "chat.model.modelIdPlaceholder": "模型 ID",
  "chat.model.useCustom": "使用其他模型 ID…",

  // ---------------------------------------------------------------------------
  // 工具授權
  // ---------------------------------------------------------------------------
  "chat.permissionPrompt.inputTruncated": "…（已截斷）",
  "chat.permissionPrompt.title": "需要授權",
  "chat.permissionPrompt.morePending": "還有 {{count}} 個",
  "chat.permissionPrompt.hideInput": "收合入參",
  "chat.permissionPrompt.showInput": "查看入參",
  "chat.permissionPrompt.denyTitle": "拒絕本次工具呼叫（Ctrl+Backspace）",
  "chat.permissionPrompt.deny": "拒絕",
  "chat.permissionPrompt.allowTitle": "允許本次工具呼叫（Ctrl+Enter）",
  "chat.permissionPrompt.retryAllow": "重試允許",
  "chat.permissionPrompt.allow": "允許",
  "chat.permissionPrompt.deliveryError":
    "授權未送達：{{error}}。請求仍然有效，請點擊按鈕重試。",
  "chat.permissionPrompt.error.notDelivered": "授權未送達：{{message}}。請重試",
  "chat.permissionPrompt.denyMessage": "使用者在 Nova 中拒絕了這次工具呼叫",
  "chat.permissionPrompt.error.notAccepted": "主程序未接受這次授權回答",
  "chat.permissionPrompt.askTitle": "需要你回答問題",
  "chat.permissionPrompt.askMultiSelect": "可多選",
  "chat.permissionPrompt.askCustom": "其他（自行填寫）",
  "chat.permissionPrompt.askCustomPlaceholder": "輸入你的回答…",
  "chat.permissionPrompt.askSubmit": "提交回答",
  "chat.permissionPrompt.askSkip": "略過",
  "chat.permissionPrompt.askProgress": "第 {{current}} / {{total}} 題",
  "chat.permissionPrompt.askAnswered": "已答問題 {{index}}",
  "chat.permissionPrompt.askUnanswered": "（未作答）",
  "chat.permissionPrompt.askNext": "下一個",
  "chat.permissionPrompt.askSkipTitle": "略過問題，模型將得知未作答",

  // ---------------------------------------------------------------------------
  // 權限模式
  // ---------------------------------------------------------------------------
  "chat.permission.default.description": "唯讀自動放行，寫入操作先詢問",
  "chat.permission.auto.description": "自動判斷風險，高風險仍會詢問",
  "chat.permission.acceptEdits.description": "自動接受檔案編輯，其餘仍會詢問",
  "chat.permission.plan.description": "唯讀規劃，不修改檔案",
  "chat.permission.dontAsk.description": "不彈出詢問，未授權直接拒絕",
  "chat.permission.bypassPermissions.description": "跳過全部檢查，僅限受信任環境使用",
  "chat.permission.customDescription": "自訂模式",
  "chat.permission.default.label": "預設",
  "chat.permission.auto.label": "自動",
  "chat.permission.acceptEdits.label": "接受編輯",
  "chat.permission.plan.label": "規劃",
  "chat.permission.dontAsk.label": "不再詢問",
  "chat.permission.bypassPermissions.label": "跳過全部檢查",
  "chat.permission.customLabel": "自訂模式",
  "chat.permission.bypassConfirmTitle": "切換到「跳過全部檢查」？",
  "chat.permission.bypassConfirmMessage": "在此模式下工具呼叫不再詢問，Agent 可直接修改檔案或執行指令。請僅在受信任的環境中使用。",
  "chat.permission.bypassConfirmLabel": "仍要切換",
  "chat.permission.runningSwitchHint": "本輪執行中，權限切換從下一輪生效",
  "chat.permission.currentTitle": "目前權限：{{label}} · {{description}}",
  "chat.effort.default.label": "預設",
  "chat.effort.default.description": "跟隨 Agent 設定的預設推理檔位",
  "chat.effort.low.label": "低",
  "chat.effort.low.description": "快速回應，適合簡單任務",
  "chat.effort.medium.label": "中",
  "chat.effort.medium.description": "速度與深度平衡",
  "chat.effort.high.label": "高",
  "chat.effort.high.description": "更深入推理，適合複雜任務",
  "chat.effort.xhigh.label": "極高",
  "chat.effort.xhigh.description": "更深推理，耗時更長",
  "chat.effort.max.label": "最高",
  "chat.effort.max.description": "最大推理強度，耗時最長",
  "chat.effort.customDescription": "自訂檔位",
  "chat.permission.sessionModeHeader": "本次工作階段的權限模式",
  "chat.permission.newSessionModeHeader": "新工作階段的權限模式（也決定後續新工作階段）",

  // ---------------------------------------------------------------------------
  // 工作區綁定
  // ---------------------------------------------------------------------------
  "chat.project.titleWithCwd": "工作目錄：{{cwd}}（切換會重設 AI 上下文）",
  "chat.project.titleNoProject": "為本次工作階段指定一個工作區（選填）",
  "chat.project.placeholder": "指定工作區",
  "chat.workspace.emptyHint": "還沒有工作區，請先到「工作區」頁面登記一個本機目錄。",
  "chat.workspace.defaultName": "不使用工作區",
  "chat.workspace.defaultDetail": "在預設目錄中執行",
  "chat.workspace.manage": "管理工作區…",
  "chat.workspace.manageDetail": "新增 / 刪除工作區",
  "chat.workspace.header": "選擇工作區",
  "chat.workspace.searchPlaceholder": "搜尋工作區",
  "chat.workspace.noMatches": "沒有符合的工作區",

  // ---------------------------------------------------------------------------
  // 問題導覽
  // ---------------------------------------------------------------------------
  "chat.questionNav.ariaLabel": "問題導覽",
  "chat.questionNav.backToStart": "回到工作階段開頭",
  "chat.questionNav.questionTitle": "第 {{index}} 個問題",
  "chat.questionNav.jumpToQuestion": "跳轉至第 {{index}} 個問題",
  "chat.questionNav.scrollToLatest": "捲動至最新訊息",

  // ---------------------------------------------------------------------------
  // 工作階段清單
  // ---------------------------------------------------------------------------
  "chat.session.date.withYear": "{{year}}年{{month}}月{{day}}日",
  "chat.session.date.withoutYear": "{{month}}月{{day}}日",
  "chat.session.defaultTitle": "新工作階段",
  "chat.session.group.pinned": "置頂",
  "chat.session.group.today": "今天",
  "chat.session.group.yesterday": "昨天",
  "chat.session.group.week": "本週",
  "chat.session.group.earlier": "更早",
  "chat.session.discardDraftTitle": "放棄未傳送的草稿？",
  "chat.session.discardDraftMessage":
    "建立新工作階段會清空目前輸入框中的文字、圖片與引用。",
  "chat.session.discardDraftConfirm": "放棄並建立",
  "chat.session.batchDeleteTitle": "刪除 {{count}} 個工作階段？",
  "chat.session.deleteIrreversible": "此操作無法復原。",
  "chat.session.delete": "刪除",
  "chat.session.batchDeleted": "已刪除 {{count}} 個工作階段",
  "chat.session.batchDeleteFailed": "{{count}} 個工作階段刪除失敗，請重試",
  "chat.session.exported": "工作階段已匯出至 {{path}}",
  "chat.session.selectedCount": "已選 {{selected}} / {{total}}",
  "chat.session.title": "工作階段",
  "chat.session.deselectAll": "取消全選",
  "chat.session.selectAll": "全選",
  "chat.session.deleting": "正在刪除",
  "chat.session.deleteSelected": "刪除所選 {{count}} 個工作階段",
  "chat.session.exitSelection": "退出多選",
  "chat.session.newSession": "新增工作階段",
  "chat.session.loadFailed": "工作階段清單載入失敗",
  "chat.session.emptyTitle": "還沒有工作階段",
  "chat.session.emptyDescription":
    "直接在右側輸入訊息即可開始。需要讀寫本機檔案時，在輸入框旁選擇一個工作區。",
  "chat.session.searchPlaceholder": "搜尋工作階段標題",
  "chat.session.noMatchesTitle": "沒有符合的工作階段",
  "chat.session.noMatchesDescription": "沒有標題包含「{{query}}」的工作階段。",
  "chat.session.clearSearch": "清除搜尋",
  "chat.session.expandGroup": "展開{{label}}",
  "chat.session.collapseGroup": "收合{{label}}",
  "chat.session.pendingPermissionBadge": "{{count}} 待授權",
  "chat.session.runningBadge": "{{count}} 執行中",
  "chat.session.deleteTitle": "刪除工作階段「{{title}}」？",
  "chat.session.renameInputAria": "工作階段標題",
  "chat.session.confirmRenameAria": "確認重新命名",
  "chat.session.messageCount": "{{count}} 則",
  "chat.session.waitingPermission": "等待授權",
  "chat.session.runningLabel": "正在執行",
  "chat.session.running": "執行中",
  "chat.session.queuedCount": "{{count}} 則待傳送",
  "chat.session.unpin": "取消置頂",
  "chat.session.pin": "置頂",
  "chat.session.rename": "重新命名",
  "chat.session.share": "分享工作階段",
  "chat.session.multiSelect": "多選",
  "chat.session.deleteSession": "刪除工作階段",
  "chat.session.loadingAria": "正在載入工作階段清單",
  "chat.session.showMore": "顯示更多（剩餘 {{count}} 個）",

  // ---------------------------------------------------------------------------
  // 思考 / 工具卡片
  // ---------------------------------------------------------------------------
  "chat.thinking.title": "思考過程",
  "chat.process.title": "過程分析",
  "chat.process.running": "分析中",
  "chat.thinking.running": "思考中",
  "chat.tool.collapse": "收合",
  "chat.tool.expandAll": "展開全部",
  "chat.tool.copiedFull": "已複製完整內容",
  "chat.tool.copyFull": "複製完整內容",
  "chat.tool.status.failed": "失敗",
  "chat.tool.status.done": "完成",
  "chat.tool.status.running": "進行中",
  "chat.tool.status.pending": "未完成",
  "chat.tool.fileCount": "{{count}} 個檔案",
  "chat.tool.input": "輸入",
  "chat.tool.error": "錯誤",
  "chat.tool.output": "輸出",
  "chat.tool.images": "圖片",
  "chat.tool.imageAlt": "工具輸出圖片 {{index}}",
  "chat.subagent.title": "委派智慧體",
  "chat.subagent.parallel": "{{count}} 個並行執行",
  "chat.subagent.main": "主工作階段",
  "chat.subagent.detail": "詳情",
  "chat.subagent.detailTitle": "子代理執行過程",
  "chat.subagent.status.running": "進行中",
  "chat.subagent.status.completed": "已完成",
  "chat.subagent.status.stopped": "已停止",
  "chat.subagent.status.failed": "失敗",
  "chat.subagent.result": "結果摘要",
  "chat.subagent.prompt": "任務說明",
  "chat.subagent.process": "執行過程",
  "chat.subagent.taskType": "子代理類型",
  "chat.subagent.model": "模型",
  "chat.subagent.agentId": "代理 ID",
  "chat.subagent.duration": "耗時",
  "chat.subagent.loadingTranscript": "正在載入執行過程…",
  "chat.subagent.noTranscript": "暫無執行過程記錄",
  "chat.subagent.loadFailed": "載入執行過程失敗",
  "chat.subagent.seconds": "{{count}} 秒",
  "chat.subagent.minutes": "{{minutes}} 分 {{seconds}} 秒",
  "chat.toolDiff.changedFallback": "變更",
  "chat.toolDiff.hiddenLines": "… 已收合 {{count}} 行",

  // ---------------------------------------------------------------------------
  // 圖片附件
  // ---------------------------------------------------------------------------
  "chat.image.clipboardName": "剪貼簿圖片",
  "chat.image.error.readNamed": "無法讀取圖片「{{name}}」",
  "chat.image.error.encodeFailed": "圖片編碼失敗",
  "chat.image.error.readFailed": "圖片讀取失敗",
  "chat.image.error.unsupportedType": "僅支援 PNG / JPEG / WebP / GIF 圖片",
  "chat.image.error.invalidDimensions": "圖片尺寸異常，無法傳送",
  "chat.image.error.canvasUnsupported": "目前環境不支援圖片處理",
  "chat.image.error.tooLarge": "圖片過大，請壓縮後再傳送",

  // ---------------------------------------------------------------------------
  // 主程序工作階段 IPC
  // ---------------------------------------------------------------------------
  "chat.session.error.invalidModelId": "模型 ID 不合法",
  "chat.session.error.unknownAgent": "未知 Agent：{{agentId}}",
  "chat.session.error.projectNotFound": "專案不存在",
  "chat.session.error.titleEmpty": "工作階段標題不能為空",
  "chat.session.error.titleTooLong": "工作階段標題不能超過 120 個字元",
  "chat.session.error.sessionNotFound": "工作階段不存在",
  "chat.session.error.nothingToExport": "該工作階段尚無可匯出的內容",
  "chat.session.error.cannotSetPermissionMode":
    "工作流程 / Issue 工作階段不能修改權限模式",
  "chat.session.error.issueCannotSetPermissionMode":
    "Issue 工作階段不能修改權限模式",
  "chat.session.error.permissionModeEmpty": "權限模式不能為空",
  "chat.session.error.permissionModeInvalid": "權限模式不合法",
  "chat.session.error.cannotSetModel": "工作流程 / Issue 工作階段不能修改模型",
  "chat.session.error.issueCannotSetModel": "Issue 工作階段不能修改模型",
  "chat.session.error.invalidEffortLevel": "無效的推理檔位：{{value}}",
  "chat.session.error.cannotSetEffort": "工作流程 / Issue 工作階段不能修改推理檔位",
  "chat.session.error.issueCannotSetEffort": "Issue 工作階段不能修改推理檔位",
  "chat.session.error.cannotSwitchWorkspace": "工作流程 / Issue 工作階段不能切換工作區",
  "chat.session.error.importHistoryFailed":
    "切換工作區前匯入舊工作階段歷史失敗：{{error}}",
  "chat.session.error.runningCannotSwitchWorkspace":
    "工作階段正在執行，請先停止再切換工作區",
  "chat.session.marker.switchedWorkspace":
    "已切換至工作區「{{name}}」。以上為舊對話，不參與新工作區的上下文。",
  "chat.session.marker.unboundWorkspace":
    "已解除工作區綁定，後續對話使用預設目錄。以上為舊對話，不參與新的上下文。",

  // ---------------------------------------------------------------------------
  // 對話 store
  // ---------------------------------------------------------------------------
  "chat.store.error.runningSwitchProject": "工作階段正在執行，請先停止再切換專案",
  "chat.store.toast.workspaceSwitchedQueueCleared": "工作區已切換，暫存訊息已清空",
  "chat.store.error.pinFailed": "置頂狀態儲存失敗，請重試",
  "chat.store.error.deleteFailed": "刪除失敗，工作階段仍保留在清單中",
  "chat.store.error.noAgent":
    "未偵測到可用的 Agent，請先完成安裝或在 Agent 設定中選擇",
  "chat.store.error.noRetrySession": "目前沒有可重試的工作階段",
  "chat.store.error.retryWhileRunning": "目前工作階段仍在執行，請等待本輪結束後再重試",
  "chat.store.error.retryReplyNotFound": "找不到要重試的回覆",
  "chat.store.error.retryUserMessageNotFound": "沒有找到可重試的使用者訊息",
  "chat.store.error.retryImagesUnreadable":
    "原訊息中的圖片無法重新讀取，請重新附加圖片後再傳送",
  // ---------------------------------------------------------------------------
  // 表情选择器
  // ---------------------------------------------------------------------------
  "chat.emoji.button": "表情",
  "chat.emoji.title": "表情",
  "chat.emoji.searchPlaceholder": "搜尋表情",
  "chat.emoji.empty": "找不到符合的表情",
  "chat.emoji.category.smileys": "笑臉",
  "chat.emoji.category.gestures": "手勢",
  "chat.emoji.category.symbols": "愛心與符號",
  "chat.emoji.category.nature": "動物與自然",
  "chat.emoji.category.foods": "食物與飲品",
  "chat.emoji.category.activity": "活動與慶祝",
  "chat.emoji.category.objects": "物品與工具",
  "chat.mention.button": "@ 成員",
  "chat.mention.referenceButton": "引用內容",
};
