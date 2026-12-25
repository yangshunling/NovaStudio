import type { usage as zh } from "../zh-CN/usage.ts";

/** usage dictionary (ko) */
export const usage: Record<keyof typeof zh, string> = {
  // ---------------------------------------------------------------------------
  // 시간 범위 / 출처 / 모델 / 집계 단위 / 토큰 유형
  // ---------------------------------------------------------------------------
  "usage.range.today": "오늘",
  "usage.range.7d": "최근 7일",
  "usage.range.30d": "최근 30일",
  "usage.range.90d": "최근 90일",
  "usage.range.all": "전체",
  "usage.range.allTime": "전체 기간",
  "usage.source.chat": "대화",
  "usage.source.workflow": "워크플로",
  "usage.source.issue": "Issues",
  "usage.source.group": "디지털 팀",
  "usage.model.default": "기본 모델",
  "usage.granularity.hour": "시간별",
  "usage.granularity.week": "주별",
  "usage.granularity.day": "일별",
  "usage.series.cacheRead": "캐시 읽기",
  "usage.series.input": "입력",
  "usage.series.cacheWrite": "캐시 쓰기",
  "usage.series.output": "출력",
  "usage.bucket.fullDay": "{{month}}월 {{day}}일 · {{weekday}}",

  // ---------------------------------------------------------------------------
  // 페이지 헤더 / 필터 / 보기
  // ---------------------------------------------------------------------------
  "usage.title": "사용량 통계",
  "usage.subtitle": "구간별 토큰 소비와 비용",
  "usage.refresh": "데이터 새로 고침",
  "usage.exportExcel": "Excel로 내보내기",
  "usage.exportToast":
    "{{range}} ({{filters}}) 사용량 상세 내역을 내보냈습니다(Excel)",
  "usage.exportToastNoFilters":
    "{{range}} 사용량 상세 내역을 내보냈습니다(Excel)",
  "usage.filter.allSources": "전체 출처",
  "usage.filter.allEmployees": "전체 디지털 직원",
  "usage.filter.allModels": "전체 모델",
  "usage.filter.bySource": "출처별 필터",
  "usage.filter.byEmployee": "디지털 직원별 필터",
  "usage.filter.byModel": "모델별 필터",
  "usage.filter.genericAssistant": "범용 어시스턴트",
  "usage.filter.deletedEmployee": "삭제된 직원",
  "usage.filter.noProject": "연결된 워크스페이스 없음",
  "usage.view.chart": "차트",
  "usage.view.table": "표",

  // ---------------------------------------------------------------------------
  // 지표 / 드로어 / 구성
  // ---------------------------------------------------------------------------
  "usage.metric.overviewAria": "기간 개요",
  "usage.metric.bucketAria": "구간 지표",
  "usage.metric.drawerAria": "사용량 상세",
  "usage.metric.bucketTitle": "구간 사용량 상세",
  "usage.metric.drawerSubtitle": "{{title}} · 로컬 시간대",
  "usage.metric.totalTokens": "총 소비",
  "usage.metric.cost": "비용",
  "usage.metric.turns": "턴",
  "usage.metric.sessions": "세션",
  "usage.metric.turnsHero": "대화 턴",
  "usage.metric.avgPerTurn": "턴당 평균",
  "usage.metric.activeSessions": "활성 세션",
  "usage.hero.totalLabel": "{{range}} 총 소비",
  "usage.hero.peakHour": "시간대 피크",
  "usage.hero.cacheReadShare": "캐시 읽기 비중",
  "usage.hero.dailyAvg": "일평균",
  "usage.hero.peak": "피크",
  "usage.breakdown.tokenTitle": "토큰 구성",
  "usage.breakdown.sourceTitle": "출처 구성",
  "usage.breakdown.note":
    "사용량은 Agent 종료 보고에서 가져오며, 비용은 CLI 보고 값을 기준으로 하고 보고되지 않으면 모델 단가로 추정합니다.",
  "usage.listSeparator": ", ",

  // ---------------------------------------------------------------------------
  // 시간대 히트맵
  // ---------------------------------------------------------------------------
  "usage.heatmap.title": "시간대 분포",
  "usage.heatmap.subtitle": "요일 × 24시간(00–23시) 토큰 밀도",
  "usage.heatmap.aria":
    "요일별 시간대 사용량 히트맵, 피크 {{max}}, 합계 {{total}}",
  "usage.heatmap.hint": "색이 밝을수록 해당 시간대 사용량이 큽니다",
  "usage.heatmap.cellTitle": "{{weekday}} {{range}} · {{value}}",
  "usage.heatmap.noUsage": "사용량 없음",

  // ---------------------------------------------------------------------------
  // 세션 Top 랭킹 / 순위 카드
  // ---------------------------------------------------------------------------
  "usage.topSessions.title": "세션 Top 랭킹",
  "usage.topSessions.subtitle": "구간 토큰 총량 순",
  "usage.topSessions.empty": "현재 필터에 세션 데이터가 없습니다",
   "usage.topSessions.note": "비용은 해당 세션의 구간 내 합계입니다",
  "usage.rank.sortByTokens": "구간 토큰 총량순 정렬",
  "usage.rank.source.title": "출처 분포",
  "usage.rank.source.subtitle": "대화 / 워크플로 / Issues",
  "usage.rank.source.empty": "현재 필터에 출처 데이터가 없습니다",
  "usage.rank.employee.title": "디지털 직원 사용량",
  "usage.rank.employee.empty": "현재 필터에 직원 데이터가 없습니다",
  "usage.rank.model.title": "모델 분포",
  "usage.rank.model.empty": "현재 필터에 모델 데이터가 없습니다",
  "usage.rank.project.title": "워크스페이스 사용량",
  "usage.rank.project.empty": "현재 필터에 워크스페이스 데이터가 없습니다",
  "usage.note.currentFilter": "현재 필터 · {{label}}",
  "usage.note.primary": "주요 · {{label}} {{pct}}",
  "usage.note.highest": "최고 · {{label}} {{pct}}",

  // ---------------------------------------------------------------------------
  // 차트 / 표 보기 / 구성 카드
  // ---------------------------------------------------------------------------
  "usage.chart.titleHour": "시간별 토큰 소비",
  "usage.chart.titleWeek": "주별 토큰 소비",
  "usage.chart.titleDay": "일별 토큰 소비",
  "usage.chart.subtitle": "토큰 유형별 누적 · 막대를 클릭하면 상세 내역 표시",
  "usage.chart.srSummary":
    "{{granularity}} 토큰 소비 차트, 데이터 포인트 {{count}}개, 최고 {{max}}. 좌우 방향키로 막대 간 이동하고 Enter를 눌러 해당 시간대 상세 내역을 보거나 표 보기로 전환해 항목별로 읽을 수 있습니다.",
  "usage.chart.ariaLabel": "{{granularity}} 토큰 소비 막대 차트",
  "usage.chart.barAria": "{{title}}, {{tokens}} tokens, {{cost}}",
  "usage.chart.turns": "{{count}} 턴",
  "usage.table.time": "시간",
  "usage.table.total": "합계",
  "usage.table.cost": "비용",
  "usage.table.rowAria": "{{title}}, {{tokens}} tokens, {{cost}}, 상세 보기",
  "usage.composition.title": "토큰 구성",
  "usage.composition.subtitle": "구간 총 소비 중 유형별 비중",
   "usage.composition.ariaItem": "{{name}} {{pct}}",
  "usage.cacheHitRate": "캐시 적중률",

  // ---------------------------------------------------------------------------
  // 로딩 / 빈 상태 / 오류
  // ---------------------------------------------------------------------------
  "usage.loading": "사용량 원장을 읽는 중",
  "usage.empty.filteredTitle": "현재 필터에 사용량 기록이 없습니다",
  "usage.empty.title": "아직 사용량 데이터가 없습니다",
  "usage.empty.filteredDesc": "다른 시간 범위나 필터 조건을 시도해 보세요.",
  "usage.empty.desc":
    "대화를 시작하거나 워크플로 또는 Issue를 실행하면 여기에 누적되기 시작합니다. 업그레이드 전 세션 기록은 소급되지 않습니다.",
  "usage.clearFilters": "필터 지우기",
  "usage.refreshFailed": "새로 고침 실패: {{error}}",

  // ---------------------------------------------------------------------------
  // Excel 내보내기
  // ---------------------------------------------------------------------------
  "usage.workbook.sheetName": "사용량 상세",
  "usage.workbook.total": "합계",
  "usage.workbook.costUsd": "비용(USD)",
  "usage.workbook.turns": "턴",
  "usage.workbook.sessions": "세션",
  "usage.workbook.weekday": "요일",
  "usage.workbook.title": "Nova 사용량 통계",
  "usage.workbook.meta":
    "구간: {{range}}　필터: {{filters}}　내보낸 시간: {{time}}",
  "usage.workbook.all": "전체",
};
