import type { shell as zh } from "../zh-CN/shell.ts";

/** shell namespace dictionary (zh-TW) */
export const shell: Record<keyof typeof zh, string> = {
  // ---------------------------------------------------------------------------
  // 通用外殼 / UI 元件
  // ---------------------------------------------------------------------------
  "shell.action.close": "關閉",
  "shell.action.refresh": "重新整理",
  "shell.action.confirmDelete": "確認刪除",
  "shell.action.copyCode": "複製程式碼",
  "shell.action.copied": "已複製",
  "shell.action.expandOptions": "展開候選項",
  "shell.action.dismissToast": "關閉提醒",
  "shell.action.goManageWorkspaces": "前往管理工作區",

  "shell.combobox.noMatch": "無符合項目",
  "shell.combobox.noMatchFreeText": "無符合項目，可直接輸入自訂值",
  "shell.select.placeholder": "請選擇",
  "shell.select.empty": "暫無可選項目",
  "shell.noWorkspace.title": "還沒有工作區",
  "shell.running": "正在執行",
  "shell.toggle.enabled": "已啟用",
  "shell.toggle.disabled": "已停用",

  "shell.errorBoundary.title": "介面出現異常",
  "shell.errorBoundary.description":
    "這是介面層的渲染錯誤，工作階段與設定資料都保存在主程序，重新載入即可恢復。",

  "shell.markdown.imageLoadFailed": "圖片無法載入：{{target}}",
  "shell.markdown.copyFailed": "複製失敗，請手動選取程式碼",

  // ---------------------------------------------------------------------------
  // 命令面板
  // ---------------------------------------------------------------------------
  "shell.commandPalette.ariaLabel": "命令面板",
  "shell.commandPalette.searchLabel": "搜尋命令或頁面",
  "shell.commandPalette.searchPlaceholder": "搜尋頁面或動作…",
  "shell.commandPalette.listLabel": "命令清單",
  "shell.commandPalette.empty": "沒有符合的頁面或動作",
  "shell.commandPalette.newSession.label": "新建工作階段",
  "shell.commandPalette.newSession.hint": "回到對話頁並聚焦輸入框",
  "shell.commandPalette.openSettings.label": "開啟設定",
  "shell.commandPalette.openSettings.hint": "一般 / 外觀 / 關於與更新",
  "shell.commandPalette.nav.chat.label": "工作階段管理",
  "shell.commandPalette.nav.chat.hint": "對話與歷史工作階段",
  "shell.commandPalette.nav.todos.label": "待辦事項",
  "shell.commandPalette.nav.todos.hint": "任務清單與週報",
  "shell.commandPalette.nav.workspaces.label": "工作區",
  "shell.commandPalette.nav.workspaces.hint": "檔案、Git 與終端機",
  "shell.commandPalette.nav.workflow.label": "工作流程",
  "shell.commandPalette.nav.workflow.hint": "編排畫布與執行記錄",
  "shell.commandPalette.nav.triggers.label": "觸發器",
  "shell.commandPalette.nav.triggers.hint": "定時與事件綁定",
  "shell.commandPalette.nav.issues.label": "Issues",
  "shell.commandPalette.nav.issues.hint": "看板與執行記錄",
  "shell.commandPalette.nav.employees.label": "數位員工",
  "shell.commandPalette.nav.employees.hint": "人設、技能與能力綁定",
  "shell.commandPalette.nav.mcp.label": "MCP",
  "shell.commandPalette.nav.mcp.hint": "服務定義與匯入",
  "shell.commandPalette.nav.skills.label": "SKILL",
  "shell.commandPalette.nav.skills.hint": "技能檔案管理",
  "shell.commandPalette.nav.prompts.label": "提示詞",
  "shell.commandPalette.nav.prompts.hint": "常用提示詞庫",
  "shell.commandPalette.nav.knowledge.label": "知識庫",
  "shell.commandPalette.nav.knowledge.hint": "文件與全文檢索",
  "shell.commandPalette.nav.agents.label": "Agent 設定",
  "shell.commandPalette.nav.agents.hint": "模型與執行設定",
  "shell.commandPalette.nav.usage.label": "用量統計",
  "shell.commandPalette.nav.usage.hint": "Token 與費用分析",

  // ---------------------------------------------------------------------------
  // 渲染程序工具函式 / 未儲存守衛 / 狀態
  // ---------------------------------------------------------------------------
  "shell.utils.untitled": "未命名",
  "shell.utils.justNow": "剛剛",
  "shell.utils.minutesAgo": "{{count}} 分鐘前",
  "shell.utils.hoursAgo": "{{count}} 小時前",
  "shell.utils.daysAgo": "{{count}} 天前",
  "shell.utils.truncated": "{{text}}\n\n…（共 {{count}} 字元，已截斷）",
  "shell.errors.unknown": "發生未知錯誤",

  "shell.unsavedGuard.summaryMany":
    "{{shown}} 等 {{count}} 處尚未儲存，離開會遺失這些修改。",
  "shell.unsavedGuard.summaryOne": "{{shown}}尚未儲存，離開會遺失這些修改。",
  "shell.unsavedGuard.currentContent": "目前編輯內容",
  "shell.unsavedGuard.title": "有未儲存的修改",
  "shell.unsavedGuard.confirm": "放棄並離開",
  "shell.unsavedGuard.cancel": "繼續編輯",
  "shell.unsavedGuard.saveFailed": "儲存失敗",

  "shell.terminal.defaultName": "終端機",
  "shell.updater.available":
    "發現新版本 v{{version}}，可在「設定 → 關於與更新」中下載。",

  // ---------------------------------------------------------------------------
  // 皮膚與字型預設
  // ---------------------------------------------------------------------------
  "shell.skin.obsidian.name": "Nova · 曜石",
  "shell.skin.obsidian.description": "純黑 OLED、零色偏石墨、藍色",
  "shell.skin.obsidian-dark.name": "Nova · 曜石黑",
  "shell.skin.obsidian-dark.description": "中性石墨黑、煙燻霧面、鈷藍強調",
  "shell.skin.daylight-crystal.name": "Nova · 白晝冷晶",
  "shell.skin.daylight-crystal.description": "冷石板灰白、鈷藍、雙層冷調微投影",
  "shell.skin.warm-alabaster.name": "Nova · 暖白畫冊",
  "shell.skin.warm-alabaster.description": "暖白紙面、赤陶紅、畫冊式柔光",

  "shell.fontPreset.system": "系統預設",
  "shell.fontPreset.yahei": "微軟雅黑",
  "shell.fontPreset.mono": "等寬",
  "shell.fontPreset.sourceHan": "思源黑體",
  "shell.fontPreset.simsun": "宋體",
  "shell.fontPreset.kaiti": "楷體",

  // ---------------------------------------------------------------------------
  // 主程序
  // ---------------------------------------------------------------------------
  "shell.main.contextMenu.copy": "複製",
  "shell.main.contextMenu.cut": "剪下",
  "shell.main.contextMenu.paste": "貼上",
  "shell.main.contextMenu.selectAll": "全選",
  "shell.main.trigger.titleRequired": "觸發器標題不能為空",
  "shell.main.ipc.windowClosedDeny":
    "Nova 視窗已關閉，無法確認工具授權，已自動拒絕該工具呼叫。",
  "shell.main.updater.devDisabled": "開發模式下不檢查更新，打包安裝後生效。",
  "shell.main.db.notInitialized": "資料庫尚未初始化",
  "shell.main.db.schemaTooNew":
    "資料庫 schema 版本 {{version}} 高於目前應用程式支援的 {{supported}}，請升級 Nova Studio 後重試",
  "shell.main.db.unnamedSkill": "未命名技能",
  "shell.main.db.unnamedMcp": "未命名 MCP",
  "shell.main.db.newSessionTitle": "新工作階段",
  "shell.main.db.defaultNodeName": "節點 {{index}}",
  "shell.main.attachments.unsupportedImageType": "不支援的圖片類型：{{mediaType}}",
  "shell.main.attachments.emptyImage": "圖片內容為空",
  "shell.main.ids.invalid": "非法的{{label}} id: {{id}}",
  "shell.main.ids.label.session": "工作階段",
  "shell.main.session.unknownAgent": "未知 Agent：{{agentId}}",
  "shell.main.session.titlePurpose": "自動產生工作階段標題",
  "shell.main.lifecycle.stepTimeout": "超過 {{ms}}ms",

  // ---------------------------------------------------------------------------
  // 工作階段匯出（Markdown 轉錄）
  // ---------------------------------------------------------------------------
  "shell.transcript.untitledSession": "未命名工作階段",
  "shell.transcript.unknownEmployee": "未知員工",
  "shell.transcript.meta.sessionId": "- 工作階段 ID：`{{id}}`",
  "shell.transcript.meta.createdAt": "- 建立時間：{{time}}",
  "shell.transcript.meta.updatedAt": "- 最後更新：{{time}}",
  "shell.transcript.meta.cwd": "- 工作目錄：`{{path}}`",
  "shell.transcript.meta.agent": "- Agent：{{name}}",
  "shell.transcript.meta.employee": "- 數位員工：{{name}}",
  "shell.transcript.meta.messageCount": "- 訊息數：{{count}}",
  "shell.transcript.headerNote":
    "> 由 Nova Studio 匯出，包含完整的對話、思考過程與工具呼叫記錄。",
  "shell.transcript.emptyMessages": "_此工作階段尚無可匯出的訊息。_",
  "shell.transcript.defaultFileName": "工作階段匯出",
  "shell.transcript.role.user": "使用者",
  "shell.transcript.role.system": "系統",
  "shell.transcript.role.assistant": "助理",
   "shell.transcript.role.assistantNamed": "助理 · {{name}}",
  "shell.transcript.thinkingSummary": "思考過程",
  "shell.transcript.eventError": "> **錯誤**：{{message}}",
  "shell.transcript.eventWarning": "> **提示**：{{message}}",
  "shell.transcript.usage":
    "> 用量：輸入 {{input}} / 輸出 {{output}} tokens{{cost}}",
  "shell.transcript.imagesAttached":
    "> 附帶 {{count}} 張圖片（未包含在匯出檔案中）。",
  "shell.transcript.noExportableContent": "_（本則訊息沒有可匯出的內容）_",
  "shell.transcript.reference.kind.file": "檔案",
  "shell.transcript.reference.kind.session": "工作階段",
  "shell.transcript.reference.kind.tool": "工具",
  "shell.transcript.reference.kind.skill": "技能",
  "shell.transcript.reference.kind.knowledge": "知識庫",
  "shell.transcript.reference": "> 引用{{kind}}：{{name}}",
  "shell.transcript.toolCall": "**工具呼叫 · `{{name}}`**",
  "shell.transcript.toolTarget": "操作對象：`{{target}}`",
  "shell.transcript.toolResult": "**工具結果 · `{{name}}`**{{failed}}",
  "shell.transcript.toolFailed": "（失敗）",
  "shell.transcript.toolImages":
    "> 工具傳回 {{count}} 張圖片（未包含在匯出檔案中）。",
  "shell.transcript.truncated":
    "{{text}}\n…（內容過長，已截斷；原文 {{count}} 字元）",
  "shell.main.windowNotReady": "視窗尚未就緒",
};
