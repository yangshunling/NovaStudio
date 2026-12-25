import type { usage as zh } from "../zh-CN/usage.ts";

/** usage 名前空間の日本語辞書 */
export const usage: Record<keyof typeof zh, string> = {
  // ---------------------------------------------------------------------------
  // 期間 / ソース / モデル / 粒度 / トークン種別
  // ---------------------------------------------------------------------------
  "usage.range.today": "今日",
  "usage.range.7d": "直近 7 日",
  "usage.range.30d": "直近 30 日",
  "usage.range.90d": "直近 90 日",
  "usage.range.all": "すべて",
  "usage.range.allTime": "全期間",
  "usage.source.chat": "会話",
  "usage.source.workflow": "ワークフロー",
  "usage.source.issue": "Issues",
  "usage.source.group": "デジタルチーム",
  "usage.model.default": "既定モデル",
  "usage.granularity.hour": "時間別",
  "usage.granularity.week": "週別",
  "usage.granularity.day": "日別",
  "usage.series.cacheRead": "キャッシュ読み込み",
  "usage.series.input": "入力",
  "usage.series.cacheWrite": "キャッシュ書き込み",
  "usage.series.output": "出力",
  "usage.bucket.fullDay": "{{month}} 月 {{day}} 日 · {{weekday}}曜日",

  // ---------------------------------------------------------------------------
  // ヘッダー / フィルター / ビュー
  // ---------------------------------------------------------------------------
  "usage.title": "使用量統計",
  "usage.subtitle": "期間ごとのトークン消費と費用",
  "usage.refresh": "データを更新",
  "usage.exportExcel": "Excel をエクスポート",
  "usage.exportToast":
    "{{range}}（{{filters}}）の使用量明細（Excel）をエクスポートしました",
  "usage.exportToastNoFilters":
    "{{range}}の使用量明細（Excel）をエクスポートしました",
  "usage.filter.allSources": "すべてのソース",
  "usage.filter.allEmployees": "すべてのデジタル社員",
  "usage.filter.allModels": "すべてのモデル",
  "usage.filter.bySource": "ソースで絞り込み",
  "usage.filter.byEmployee": "デジタル社員で絞り込み",
  "usage.filter.byModel": "モデルで絞り込み",
  "usage.filter.genericAssistant": "汎用アシスタント",
  "usage.filter.deletedEmployee": "削除済み社員",
  "usage.filter.noProject": "ワークスペース未関連",
  "usage.view.chart": "グラフ",
  "usage.view.table": "表",

  // ---------------------------------------------------------------------------
  // 指標 / ドロワー / 構成
  // ---------------------------------------------------------------------------
  "usage.metric.overviewAria": "期間概要",
  "usage.metric.bucketAria": "期間指標",
  "usage.metric.drawerAria": "使用量明細",
  "usage.metric.bucketTitle": "期間の使用量明細",
  "usage.metric.drawerSubtitle": "{{title}} · ローカルタイムゾーン",
  "usage.metric.totalTokens": "総消費",
  "usage.metric.cost": "費用",
  "usage.metric.turns": "ターン",
  "usage.metric.sessions": "セッション",
  "usage.metric.turnsHero": "会話ターン数",
  "usage.metric.avgPerTurn": "1 ターン平均",
  "usage.metric.activeSessions": "アクティブセッション",
  "usage.hero.totalLabel": "{{range}}の総消費",
  "usage.hero.peakHour": "時間帯ピーク",
  "usage.hero.cacheReadShare": "キャッシュ読み込み比率",
  "usage.hero.dailyAvg": "日平均",
  "usage.hero.peak": "ピーク",
  "usage.breakdown.tokenTitle": "トークン構成",
  "usage.breakdown.sourceTitle": "ソース構成",
  "usage.breakdown.note":
    "使用量は Agent の終了行の報告に基づきます。費用は CLI の報告値を優先し、未報告時はモデル単価から推定します。",
  "usage.listSeparator": "、",

  //時間帯ヒートマップ
  // ---------------------------------------------------------------------------
  "usage.heatmap.title": "時間帯分布",
  "usage.heatmap.subtitle": "曜日 × 24 時間（00–23 時）のトークン密度",
  "usage.heatmap.aria":
    "曜日・時間帯別の使用量ヒートマップ、ピーク {{max}}、合計 {{total}}",
  "usage.heatmap.hint": "色が明るいほどその時間帯の使用量が大きいことを示します",
  "usage.heatmap.cellTitle": "{{weekday}} {{range}} · {{value}}",
  "usage.heatmap.noUsage": "使用量なし",

  // ---------------------------------------------------------------------------
  // セッション Top ランキング / ランキングカード
  // ---------------------------------------------------------------------------
  "usage.topSessions.title": "セッション Top ランキング",
  "usage.topSessions.subtitle": "期間内のトークン総量で並べ替え",
  "usage.topSessions.empty":
    "現在のフィルターに一致するセッションデータはありません",
  "usage.topSessions.note": "費用は期間内のそのセッションの合計です",
  "usage.rank.sortByTokens": "期間内のトークン総量で並べ替え",
  "usage.rank.source.title": "ソース分布",
  "usage.rank.source.subtitle": "会話 / ワークフロー / Issues",
  "usage.rank.source.empty":
    "現在のフィルターに一致するソースデータはありません",
  "usage.rank.employee.title": "デジタル社員の使用量",
  "usage.rank.employee.empty":
    "現在のフィルターに一致する社員データはありません",
  "usage.rank.model.title": "モデル分布",
  "usage.rank.model.empty":
    "現在のフィルターに一致するモデルデータはありません",
  "usage.rank.project.title": "ワークスペースの使用量",
  "usage.rank.project.empty":
    "現在のフィルターに一致するワークスペースデータはありません",
  "usage.note.currentFilter": "現在のフィルター · {{label}}",
  "usage.note.primary": "主要 · {{label}} {{pct}}",
  "usage.note.highest": "最高 · {{label}} {{pct}}",

  // ---------------------------------------------------------------------------
  // グラフ / 表ビュー / 構成カード
  // ---------------------------------------------------------------------------
  "usage.chart.titleHour": "1 時間ごとのトークン消費",
  "usage.chart.titleWeek": "週ごとのトークン消費",
  "usage.chart.titleDay": "日ごとのトークン消費",
  "usage.chart.subtitle":
    "トークン種別で積み上げ · バーをクリックして明細を表示",
  "usage.chart.srSummary":
    "{{granularity}}のトークン消費グラフ、データポイント {{count}} 件、最大 {{max}}。左右の方向キーで各バー間を移動し、Enter キーでその時間帯の明細を表示できます。または表ビューに切り替えて各項目を読み取ることもできます。",
  "usage.chart.ariaLabel": "{{granularity}}のトークン消費棒グラフ",
  "usage.chart.barAria": "{{title}}、{{tokens}} トークン、{{cost}}",
  "usage.chart.turns": "{{count}} ターン",
  "usage.table.time": "時間",
  "usage.table.total": "合計",
  "usage.table.cost": "費用",
  "usage.table.rowAria":
    "{{title}}、{{tokens}} トークン、{{cost}}、明細を表示",
  "usage.composition.title": "トークン構成",
  "usage.composition.subtitle": "各タイプの期間総消費に対する割合",
  "usage.composition.ariaItem": "{{name}} {{pct}}",
  "usage.cacheHitRate": "キャッシュヒット率",

  // ---------------------------------------------------------------------------
  // 読み込み / 空状態 / エラー
  // ---------------------------------------------------------------------------
  "usage.loading": "使用量台帳を読み込み中",
  "usage.empty.filteredTitle":
    "現在のフィルターに一致する使用量記録はありません",
  "usage.empty.title": "使用量データはまだありません",
  "usage.empty.filteredDesc":
    "時間範囲またはフィルター条件を変更してみてください。",
  "usage.empty.desc":
    "会話を開始するか、ワークフローや Issue を実行すると、ここに集計が始まります。アップグレード前の履歴セッションは遡って補完されません。",
  "usage.clearFilters": "フィルターをクリア",
  "usage.refreshFailed": "更新に失敗しました：{{error}}",

  // ---------------------------------------------------------------------------
  // Excel エクスポート
  // ---------------------------------------------------------------------------
  "usage.workbook.sheetName": "使用量明細",
  "usage.workbook.total": "合計",
  "usage.workbook.costUsd": "費用（USD）",
  "usage.workbook.turns": "ターン",
  "usage.workbook.sessions": "セッション",
  "usage.workbook.weekday": "曜日",
  "usage.workbook.title": "Nova 使用量統計",
  "usage.workbook.meta":
    "期間：{{range}}　フィルター：{{filters}}　エクスポート日時：{{time}}",
  "usage.workbook.all": "すべて",
};
