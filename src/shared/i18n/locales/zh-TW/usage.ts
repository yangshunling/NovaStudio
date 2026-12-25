import type { usage as zh } from "../zh-CN/usage.ts";

/** usage namespace dictionary (zh-TW) */
export const usage: Record<keyof typeof zh, string> = {
  // ---------------------------------------------------------------------------
  // 時間範圍 / 來源 / 模型 / 粒度 / token 類型
  // ---------------------------------------------------------------------------
  "usage.range.today": "今日",
  "usage.range.7d": "近 7 天",
  "usage.range.30d": "近 30 天",
  "usage.range.90d": "近 90 天",
  "usage.range.all": "全部",
  "usage.range.allTime": "全部時間",
  "usage.source.chat": "對話",
  "usage.source.workflow": "工作流程",
  "usage.source.issue": "Issues",
  "usage.source.group": "數位團隊",
  "usage.model.default": "預設模型",
  "usage.granularity.hour": "每小時",
  "usage.granularity.week": "每週",
  "usage.granularity.day": "每日",
  "usage.series.cacheRead": "快取讀取",
  "usage.series.input": "輸入",
  "usage.series.cacheWrite": "快取寫入",
  "usage.series.output": "輸出",
  "usage.bucket.fullDay": "{{month}} 月 {{day}} 日 · 週{{weekday}}",

  // ---------------------------------------------------------------------------
  // 頁首 / 篩選 / 檢視
  // ---------------------------------------------------------------------------
  "usage.title": "用量統計",
  "usage.subtitle": "按區間統計 token 消耗與費用",
  "usage.refresh": "重新整理資料",
  "usage.exportExcel": "匯出 Excel",
  "usage.exportToast": "已匯出{{range}}（{{filters}}）用量明細（Excel）",
  "usage.exportToastNoFilters": "已匯出{{range}}用量明細（Excel）",
  "usage.filter.allSources": "全部來源",
  "usage.filter.allEmployees": "全部數位員工",
  "usage.filter.allModels": "全部模型",
  "usage.filter.bySource": "按來源篩選",
  "usage.filter.byEmployee": "按數位員工篩選",
  "usage.filter.byModel": "按模型篩選",
  "usage.filter.genericAssistant": "通用助理",
  "usage.filter.deletedEmployee": "已刪除員工",
  "usage.filter.noProject": "未關聯工作區",
  "usage.view.chart": "圖表",
  "usage.view.table": "表格",

  // ---------------------------------------------------------------------------
  // 指標 / 抽屜 / 組成
  // ---------------------------------------------------------------------------
  "usage.metric.overviewAria": "本期概覽",
  "usage.metric.bucketAria": "區間指標",
  "usage.metric.drawerAria": "用量明細",
  "usage.metric.bucketTitle": "區間用量明細",
  "usage.metric.drawerSubtitle": "{{title}} · 本機時區",
  "usage.metric.totalTokens": "總消耗",
  "usage.metric.cost": "費用",
  "usage.metric.turns": "輪次",
  "usage.metric.sessions": "工作階段",
  "usage.metric.turnsHero": "對話輪次",
  "usage.metric.avgPerTurn": "平均每輪",
  "usage.metric.activeSessions": "活躍工作階段",
  "usage.hero.totalLabel": "{{range}}總消耗",
  "usage.hero.peakHour": "分時峰值",
  "usage.hero.cacheReadShare": "快取讀取占比",
  "usage.hero.dailyAvg": "日均",
  "usage.hero.peak": "峰值",
  "usage.breakdown.tokenTitle": "Token 組成",
  "usage.breakdown.sourceTitle": "來源組成",
  "usage.breakdown.note":
    "用量來自 Agent 結束行回報；費用以 CLI 回報為準，未回報時按模型價目估算。",
  "usage.listSeparator": "，",

  // ---------------------------------------------------------------------------
  // 時段熱力圖
  // ---------------------------------------------------------------------------
  "usage.heatmap.title": "時段分布",
 "usage.heatmap.subtitle": "星期 × 24 小時（00–23 時）的 token 密度",
  "usage.heatmap.aria":
    "一週各時段用量熱力圖，峰值 {{max}}，合計 {{total}}",
  "usage.heatmap.hint": "顏色越亮表示該時段用量越大",
  "usage.heatmap.cellTitle": "週{{weekday}} {{range}} · {{value}}",
  "usage.heatmap.noUsage": "無用量",

  // ---------------------------------------------------------------------------
  // 工作階段 Top 榜 / 排行卡
  // ---------------------------------------------------------------------------
  "usage.topSessions.title": "工作階段 Top 榜",
  "usage.topSessions.subtitle": "按區間 token 總量排序",
  "usage.topSessions.empty": "目前篩選下沒有工作階段資料",
  "usage.topSessions.note": "費用為該工作階段在區間內的合計",
  "usage.rank.sortByTokens": "按區間 token 總量排序",
  "usage.rank.source.title": "來源分布",
  "usage.rank.source.subtitle": "對話 / 工作流程 / Issues",
  "usage.rank.source.empty": "目前篩選下沒有來源資料",
  "usage.rank.employee.title": "數位員工用量",
  "usage.rank.employee.empty": "目前篩選下沒有員工資料",
  "usage.rank.model.title": "模型分布",
  "usage.rank.model.empty": "目前篩選下沒有模型資料",
  "usage.rank.project.title": "工作區用量",
  "usage.rank.project.empty": "目前篩選下沒有工作區資料",
  "usage.note.currentFilter": "目前篩選 · {{label}}",
  "usage.note.primary": "主要 · {{label}} {{pct}}",
  "usage.note.highest": "最高 · {{label}} {{pct}}",

  // ---------------------------------------------------------------------------
  // 圖表 / 表格檢視 / 組成卡
  // ---------------------------------------------------------------------------
  "usage.chart.titleHour": "每小時 token 消耗",
  "usage.chart.titleWeek": "每週 token 消耗",
  "usage.chart.titleDay": "每日 token 消耗",
  "usage.chart.subtitle": "按 token 類型堆疊 · 點擊柱體查看明細",
  "usage.chart.srSummary":
    "{{granularity}} token 消耗圖，共 {{count}} 個資料點，最高 {{max}}。可使用左右方向鍵在各柱體間移動，按 Enter 查看該時段明細，或切換到表格檢視逐項讀取。",
  "usage.chart.ariaLabel": "{{granularity}} token 消耗長條圖",
  "usage.chart.barAria": "{{title}}，{{tokens}} tokens，{{cost}}",
  "usage.chart.turns": "{{count}} 輪",
  "usage.table.time": "時間",
  "usage.table.total": "合計",
  "usage.table.cost": "費用",
  "usage.table.rowAria":
    "{{title}}，{{tokens}} tokens，{{cost}}，查看明細",
  "usage.composition.title": "Token 組成",
  "usage.composition.subtitle": "各類型占區間總消耗",
  "usage.composition.ariaItem": "{{name}} {{pct}}",
  "usage.cacheHitRate": "快取命中率",

  // ---------------------------------------------------------------------------
  // 載入 / 空狀態 / 錯誤
  // ---------------------------------------------------------------------------
  "usage.loading": "正在讀取用量帳本",
  "usage.empty.filteredTitle": "目前篩選下沒有用量記錄",
  "usage.empty.title": "還沒有用量資料",
  "usage.empty.filteredDesc": "換一個時間範圍或篩選條件試試。",
  "usage.empty.desc":
    "發起一次對話、執行工作流程或 Issue 後，這裡會開始累計；升級前的歷史工作階段不會回溯補錄。",
  "usage.clearFilters": "清除篩選",
  "usage.refreshFailed": "重新整理失敗：{{error}}",

  // ---------------------------------------------------------------------------
  // Excel 匯出
  // ---------------------------------------------------------------------------
  "usage.workbook.sheetName": "用量明細",
  "usage.workbook.total": "合計",
  "usage.workbook.costUsd": "費用（USD）",
  "usage.workbook.turns": "輪次",
  "usage.workbook.sessions": "工作階段",
  "usage.workbook.weekday": "星期",
  "usage.workbook.title": "Nova 用量統計",
  "usage.workbook.meta":
    "區間：{{range}}　篩選：{{filters}}　匯出時間：{{time}}",
  "usage.workbook.all": "全部",
};
