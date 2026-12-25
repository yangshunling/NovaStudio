/** usage namespace dictionary (zh-CN source) */
export const usage = {
  // ---------------------------------------------------------------------------
  // 时间范围 / 来源 / 模型 / 粒度 / token 类型
  // ---------------------------------------------------------------------------
  "usage.range.today": "今日",
  "usage.range.7d": "近 7 天",
  "usage.range.30d": "近 30 天",
  "usage.range.90d": "近 90 天",
  "usage.range.all": "全部",
  "usage.range.allTime": "全部时间",
  "usage.source.chat": "对话",
  "usage.source.workflow": "工作流",
  "usage.source.issue": "Issues",
  "usage.source.group": "数字团队",
  "usage.model.default": "默认模型",
  "usage.granularity.hour": "每小时",
  "usage.granularity.week": "每周",
  "usage.granularity.day": "每日",
  "usage.series.cacheRead": "缓存读取",
  "usage.series.input": "输入",
  "usage.series.cacheWrite": "缓存写入",
  "usage.series.output": "输出",
  "usage.bucket.fullDay": "{{month}} 月 {{day}} 日 · 周{{weekday}}",

  // ---------------------------------------------------------------------------
  // 页头 / 筛选 / 视图
  // ---------------------------------------------------------------------------
  "usage.title": "用量统计",
  "usage.subtitle": "按区间统计 token 消耗与费用",
  "usage.refresh": "刷新数据",
  "usage.exportExcel": "导出 Excel",
  "usage.exportToast": "已导出{{range}}（{{filters}}）用量明细（Excel）",
  "usage.exportToastNoFilters": "已导出{{range}}用量明细（Excel）",
  "usage.filter.allSources": "全部来源",
  "usage.filter.allEmployees": "全部数字员工",
  "usage.filter.allModels": "全部模型",
  "usage.filter.bySource": "按来源筛选",
  "usage.filter.byEmployee": "按数字员工筛选",
  "usage.filter.byModel": "按模型筛选",
  "usage.filter.genericAssistant": "通用助手",
  "usage.filter.deletedEmployee": "已删除员工",
  "usage.filter.noProject": "未关联工作区",
  "usage.view.chart": "图表",
  "usage.view.table": "表格",

  // ---------------------------------------------------------------------------
  // 指标 / 抽屉 / 构成
  // ---------------------------------------------------------------------------
  "usage.metric.overviewAria": "本期概览",
  "usage.metric.bucketAria": "区间指标",
  "usage.metric.drawerAria": "用量明细",
  "usage.metric.bucketTitle": "区间用量明细",
  "usage.metric.drawerSubtitle": "{{title}} · 本地时区",
  "usage.metric.totalTokens": "总消耗",
  "usage.metric.cost": "费用",
  "usage.metric.turns": "轮次",
  "usage.metric.sessions": "会话",
  "usage.metric.turnsHero": "对话轮次",
  "usage.metric.avgPerTurn": "平均每轮",
  "usage.metric.activeSessions": "活跃会话",
  "usage.hero.totalLabel": "{{range}}总消耗",
  "usage.hero.peakHour": "分时峰值",
  "usage.hero.cacheReadShare": "缓存读占",
  "usage.hero.dailyAvg": "日均",
  "usage.hero.peak": "峰值",
  "usage.breakdown.tokenTitle": "Token 构成",
  "usage.breakdown.sourceTitle": "来源构成",
  "usage.breakdown.note":
    "用量来自 Agent 结束行回报；费用以 CLI 回报为准，未回报时按模型价目估算。",
  "usage.listSeparator": "，",

  // ---------------------------------------------------------------------------
  // 时段热力图
  // ---------------------------------------------------------------------------
  "usage.heatmap.title": "时段分布",
  "usage.heatmap.subtitle": "星期 × 24 小时（00–23 时）的 token 密度",
  "usage.heatmap.aria":
    "一周各时段用量热力图，峰值 {{max}}，合计 {{total}}",
  "usage.heatmap.hint": "颜色越亮表示该时段用量越大",
  "usage.heatmap.cellTitle": "周{{weekday}} {{range}} · {{value}}",
  "usage.heatmap.noUsage": "无用量",

  // ---------------------------------------------------------------------------
  // 会话 Top 榜 / 排行卡
  // ---------------------------------------------------------------------------
  "usage.topSessions.title": "会话 Top 榜",
  "usage.topSessions.subtitle": "按区间 token 总量排序",
  "usage.topSessions.empty": "当前筛选下没有会话数据",
  "usage.topSessions.note": "费用为该会话在区间内的合计",
  "usage.rank.sortByTokens": "按区间 token 总量排序",
  "usage.rank.source.title": "来源分布",
  "usage.rank.source.subtitle": "对话 / 工作流 / Issues",
  "usage.rank.source.empty": "当前筛选下没有来源数据",
  "usage.rank.employee.title": "数字员工用量",
  "usage.rank.employee.empty": "当前筛选下没有员工数据",
  "usage.rank.model.title": "模型分布",
  "usage.rank.model.empty": "当前筛选下没有模型数据",
  "usage.rank.project.title": "工作区用量",
  "usage.rank.project.empty": "当前筛选下没有工作区数据",
  "usage.note.currentFilter": "当前筛选 · {{label}}",
  "usage.note.primary": "主要 · {{label}} {{pct}}",
  "usage.note.highest": "最高 · {{label}} {{pct}}",

  // ---------------------------------------------------------------------------
  // 图表 / 表格视图 / 构成卡
  // ---------------------------------------------------------------------------
  "usage.chart.titleHour": "每小时 token 消耗",
  "usage.chart.titleWeek": "每周 token 消耗",
  "usage.chart.titleDay": "每日 token 消耗",
  "usage.chart.subtitle": "按 token 类型堆叠 · 点击柱体查看明细",
  "usage.chart.srSummary":
    "{{granularity}} token 消耗图，共 {{count}} 个数据点，最高 {{max}}。可使用左右方向键在各柱体间移动，按回车查看该时间段明细，或切换到表格视图逐项读取。",
  "usage.chart.ariaLabel": "{{granularity}} token 消耗柱状图",
  "usage.chart.barAria": "{{title}}，{{tokens}} tokens，{{cost}}",
  "usage.chart.turns": "{{count}} 轮",
  "usage.table.time": "时间",
  "usage.table.total": "合计",
  "usage.table.cost": "费用",
  "usage.table.rowAria":
    "{{title}}，{{tokens}} tokens，{{cost}}，查看明细",
  "usage.composition.title": "Token 构成",
  "usage.composition.subtitle": "各类型占区间总消耗",
  "usage.composition.ariaItem": "{{name}} {{pct}}",
  "usage.cacheHitRate": "缓存命中率",

  // ---------------------------------------------------------------------------
  // 加载 / 空状态 / 错误
  // ---------------------------------------------------------------------------
  "usage.loading": "正在读取用量账本",
  "usage.empty.filteredTitle": "当前筛选下没有用量记录",
  "usage.empty.title": "还没有用量数据",
  "usage.empty.filteredDesc": "换一个时间范围或筛选条件试试。",
  "usage.empty.desc":
    "发起一次对话、运行工作流或 Issue 后，这里会开始累计；升级前的历史会话不会回溯补录。",
  "usage.clearFilters": "清除筛选",
  "usage.refreshFailed": "刷新失败：{{error}}",

  // ---------------------------------------------------------------------------
  // Excel 导出
  // ---------------------------------------------------------------------------
  "usage.workbook.sheetName": "用量明细",
  "usage.workbook.total": "合计",
  "usage.workbook.costUsd": "费用（USD）",
  "usage.workbook.turns": "轮次",
  "usage.workbook.sessions": "会话",
  "usage.workbook.weekday": "星期",
  "usage.workbook.title": "Nova 用量统计",
  "usage.workbook.meta":
    "区间：{{range}}　筛选：{{filters}}　导出时间：{{time}}",
  "usage.workbook.all": "全部",
} as const;
