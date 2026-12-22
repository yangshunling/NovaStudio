import type { usage as zh } from "../zh-CN/usage.ts";

/** usage namespace dictionary (English) */
export const usage: Record<keyof typeof zh, string> = {
  // ---------------------------------------------------------------------------
  // Range / source / model / granularity / token series
  // ---------------------------------------------------------------------------
  "usage.range.today": "Today",
  "usage.range.7d": "Last 7 days",
  "usage.range.30d": "Last 30 days",
  "usage.range.90d": "Last 90 days",
  "usage.range.all": "All",
  "usage.range.allTime": "All time",
  "usage.source.chat": "Chat",
  "usage.source.workflow": "Workflow",
  "usage.source.automation": "Automation",
  "usage.source.group": "Digital Team",
  "usage.model.default": "Default model",
  "usage.granularity.hour": "Hourly",
  "usage.granularity.week": "Weekly",
  "usage.granularity.day": "Daily",
  "usage.series.cacheRead": "Cache read",
  "usage.series.input": "Input",
  "usage.series.cacheWrite": "Cache write",
  "usage.series.output": "Output",
  "usage.bucket.fullDay": "{{month}}/{{day}} · {{weekday}}",

  // ---------------------------------------------------------------------------
  // Header / filters / view
  // ---------------------------------------------------------------------------
  "usage.title": "Usage Statistics",
  "usage.subtitle": "Token consumption and cost by time range",
  "usage.refresh": "Refresh data",
  "usage.exportExcel": "Export Excel",
  "usage.exportToast":
    "Exported {{range}} ({{filters}}) usage details (Excel)",
  "usage.exportToastNoFilters":
    "Exported {{range}} usage details (Excel)",
  "usage.filter.allSources": "All sources",
  "usage.filter.allEmployees": "All digital employees",
  "usage.filter.allModels": "All models",
  "usage.filter.bySource": "Filter by source",
  "usage.filter.byEmployee": "Filter by digital employee",
  "usage.filter.byModel": "Filter by model",
  "usage.filter.genericAssistant": "General assistant",
   "usage.filter.deletedEmployee": "Deleted employee",
  "usage.filter.noProject": "No workspace",
  "usage.view.chart": "Chart",
  "usage.view.table": "Table",

  // ---------------------------------------------------------------------------
  // Metrics / drawer / breakdown
  // ---------------------------------------------------------------------------
  "usage.metric.overviewAria": "Period overview",
  "usage.metric.bucketAria": "Range metrics",
  "usage.metric.drawerAria": "Usage details",
  "usage.metric.bucketTitle": "Usage details for range",
  "usage.metric.drawerSubtitle": "{{title}} · local time",
  "usage.metric.totalTokens": "Total usage",
  "usage.metric.cost": "Cost",
  "usage.metric.turns": "Turns",
  "usage.metric.sessions": "Sessions",
  "usage.metric.turnsHero": "Conversation turns",
  "usage.metric.avgPerTurn": "Avg per turn",
  "usage.metric.activeSessions": "Active sessions",
  "usage.hero.totalLabel": "Total consumption ({{range}})",
  "usage.hero.peakHour": "Hourly peak",
  "usage.hero.cacheReadShare": "Cache read share",
  "usage.hero.dailyAvg": "Daily average",
  "usage.hero.peak": "Peak",
  "usage.breakdown.tokenTitle": "Token breakdown",
  "usage.breakdown.sourceTitle": "Source breakdown",
  "usage.breakdown.note":
    "Usage comes from the agent's end-of-run report; cost follows the CLI report, and is estimated from model pricing when not reported.",
  "usage.listSeparator": ", ",

  // ---------------------------------------------------------------------------
  // Hour heatmap
  // ---------------------------------------------------------------------------
  "usage.heatmap.title": "Time-of-day distribution",
  "usage.heatmap.subtitle": "Token density by weekday × 24 hours (00–23)",
  "usage.heatmap.aria":
    "Usage heatmap by weekday and hour, peak {{max}}, total {{total}}",
  "usage.heatmap.hint":
    "Brighter color means higher usage in that period",
  "usage.heatmap.cellTitle": "{{weekday}} {{range}} · {{value}}",
  "usage.heatmap.noUsage": "No usage",

  // ---------------------------------------------------------------------------
  // Top sessions / ranking cards
  // ---------------------------------------------------------------------------
  "usage.topSessions.title": "Top sessions",
  "usage.topSessions.subtitle": "Sorted by total tokens in range",
  "usage.topSessions.empty": "No session data under the current filters",
  "usage.topSessions.note": "Cost is the session total in the range",
  "usage.rank.sortByTokens": "Sorted by total tokens in range",
  "usage.rank.source.title": "Usage by source",
  "usage.rank.source.subtitle": "Chat / Workflow / Automation",
  "usage.rank.source.empty": "No source data under the current filters",
  "usage.rank.employee.title": "Usage by digital employee",
  "usage.rank.employee.empty": "No employee data under the current filters",
  "usage.rank.model.title": "Usage by model",
  "usage.rank.model.empty": "No model data under the current filters",
  "usage.rank.project.title": "Usage by workspace",
  "usage.rank.project.empty": "No workspace data under the current filters",
  "usage.note.currentFilter": "Current filter · {{label}}",
  "usage.note.primary": "Top · {{label}} {{pct}}",
  "usage.note.highest": "Highest · {{label}} {{pct}}",

  // ---------------------------------------------------------------------------
  // Chart / table view / composition card
  // ---------------------------------------------------------------------------
  "usage.chart.titleHour": "Hourly token usage",
  "usage.chart.titleWeek": "Weekly token usage",
  "usage.chart.titleDay": "Daily token usage",
  "usage.chart.subtitle": "Stacked by token type · Click a bar for details",
  "usage.chart.srSummary":
    "{{granularity}} token usage chart with {{count}} data points, peak {{max}}. Use the Left and Right arrow keys to move between bars, press Enter to view details for that period, or switch to the table view to read each value.",
  "usage.chart.ariaLabel": "{{granularity}} token usage bar chart",
  "usage.chart.barAria": "{{title}}, {{tokens}} tokens, {{cost}}",
  "usage.chart.turns": "{{count}} turns",
  "usage.table.time": "Time",
  "usage.table.total": "Total",
  "usage.table.cost": "Cost",
  "usage.table.rowAria":
    "{{title}}, {{tokens}} tokens, {{cost}}, view details",
  "usage.composition.title": "Token breakdown",
  "usage.composition.subtitle": "Share of range total by type",
  "usage.composition.ariaItem": "{{name}} {{pct}}",
  "usage.cacheHitRate": "Cache hit rate",

  // ---------------------------------------------------------------------------
  // Loading / empty states / errors
  // ---------------------------------------------------------------------------
  "usage.loading": "Loading usage ledger",
  "usage.empty.filteredTitle": "No usage records under the current filters",
  "usage.empty.title": "No usage data yet",
  "usage.empty.filteredDesc": "Try another time range or filter.",
  "usage.empty.desc":
    "Start a chat, run a workflow, or run an automation task and usage will accumulate here; sessions from before the upgrade are not backfilled.",
  "usage.clearFilters": "Clear filters",
  "usage.refreshFailed": "Refresh failed: {{error}}",

  // ---------------------------------------------------------------------------
  // Excel export
  // ---------------------------------------------------------------------------
  "usage.workbook.sheetName": "Usage Details",
  "usage.workbook.total": "Total",
  "usage.workbook.costUsd": "Cost (USD)",
  "usage.workbook.turns": "Turns",
  "usage.workbook.sessions": "Sessions",
  "usage.workbook.weekday": "Weekday",
  "usage.workbook.title": "Nova Usage Statistics",
  "usage.workbook.meta":
    "Range: {{range}}  Filters: {{filters}}  Exported: {{time}}",
  "usage.workbook.all": "All",
};
