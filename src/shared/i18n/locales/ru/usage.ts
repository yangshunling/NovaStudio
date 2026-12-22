import type { usage as zh } from "../zh-CN/usage.ts";

/** usage namespace dictionary (Russian) */
export const usage: Record<keyof typeof zh, string> = {
  // ---------------------------------------------------------------------------
  // Range / source / model / granularity / token series
  // ---------------------------------------------------------------------------
  "usage.range.today": "Сегодня",
  "usage.range.7d": "Последние 7 дней",
  "usage.range.30d": "Последние 30 дней",
  "usage.range.90d": "Последние 90 дней",
  "usage.range.all": "Все",
  "usage.range.allTime": "За всё время",
  "usage.source.chat": "Чат",
  "usage.source.workflow": "Рабочий процесс",
  "usage.source.automation": "Автоматизация",
  "usage.source.group": "Цифровая команда",
  "usage.model.default": "Модель по умолчанию",
  "usage.granularity.hour": "По часам",
  "usage.granularity.week": "По неделям",
  "usage.granularity.day": "По дням",
  "usage.series.cacheRead": "Чтение кэша",
  "usage.series.input": "Ввод",
  "usage.series.cacheWrite": "Запись кэша",
  "usage.series.output": "Вывод",
  "usage.bucket.fullDay": "{{month}}/{{day}} · {{weekday}}",

  // ---------------------------------------------------------------------------
  // Header / filters / view
  // ---------------------------------------------------------------------------
  "usage.title": "Статистика использования",
  "usage.subtitle": "Потребление токенов и стоимость по временным диапазонам",
  "usage.refresh": "Обновить данные",
  "usage.exportExcel": "Экспорт в Excel",
  "usage.exportToast":
    "Экспортированы детали использования за {{range}} ({{filters}}) (Excel)",
  "usage.exportToastNoFilters":
    "Экспортированы детали использования за {{range}} (Excel)",
  "usage.filter.allSources": "Все источники",
  "usage.filter.allEmployees": "Все цифровые сотрудники",
  "usage.filter.allModels": "Все модели",
  "usage.filter.bySource": "Фильтр по источнику",
  "usage.filter.byEmployee": "Фильтр по цифровому сотруднику",
  "usage.filter.byModel": "Фильтр по модели",
  "usage.filter.genericAssistant": "Общий ассистент",
   "usage.filter.deletedEmployee": "Удалённый сотрудник",
  "usage.filter.noProject": "Без рабочей области",
  "usage.view.chart": "График",
  "usage.view.table": "Таблица",

  // ---------------------------------------------------------------------------
  // Metrics / drawer / breakdown
  // ---------------------------------------------------------------------------
  "usage.metric.overviewAria": "Обзор за период",
  "usage.metric.bucketAria": "Показатели диапазона",
  "usage.metric.drawerAria": "Детали использования",
  "usage.metric.bucketTitle": "Детали использования за диапазон",
  "usage.metric.drawerSubtitle": "{{title}} · местное время",
  "usage.metric.totalTokens": "Общее использование",
  "usage.metric.cost": "Стоимость",
  "usage.metric.turns": "Раунды",
  "usage.metric.sessions": "Сеансы",
  "usage.metric.turnsHero": "Раунды диалога",
  "usage.metric.avgPerTurn": "В среднем за раунд",
  "usage.metric.activeSessions": "Активные сеансы",
  "usage.hero.totalLabel": "Общее потребление ({{range}})",
  "usage.hero.peakHour": "Пик по часам",
  "usage.hero.cacheReadShare": "Доля чтения кэша",
  "usage.hero.dailyAvg": "Среднее за день",
  "usage.hero.peak": "Пик",
  "usage.breakdown.tokenTitle": "Структура токенов",
  "usage.breakdown.sourceTitle": "Структура источников",
  "usage.breakdown.note":
    "Данные использования поступают из итогового отчёта агента; стоимость берётся из отчёта CLI, а при его отсутствии оценивается по ценам моделей.",
  "usage.listSeparator": ", ",

  // ---------------------------------------------------------------------------
  // Hour heatmap
  // ---------------------------------------------------------------------------
  "usage.heatmap.title": "Распределение по времени суток",
  "usage.heatmap.subtitle": "Плотность токенов по дням недели × 24 часа (00–23)",
  "usage.heatmap.aria":
    "Тепловая карта использования по дням недели и часам, пик {{max}}, всего {{total}}",
  "usage.heatmap.hint":
    "Более яркий цвет означает большее использование в этот период",
  "usage.heatmap.cellTitle": "{{weekday}} {{range}} · {{value}}",
  "usage.heatmap.noUsage": "Нет использования",

  // ---------------------------------------------------------------------------
  // Top sessions / ranking cards
  // ---------------------------------------------------------------------------
  "usage.topSessions.title": "Топ сеансов",
  "usage.topSessions.subtitle": "Сортировка по общему числу токенов за период",
  "usage.topSessions.empty": "Нет данных о сеансах при текущих фильтрах",
  "usage.topSessions.note": "Стоимость — сумма по сеансу за период",
  "usage.rank.sortByTokens": "Сортировка по общему числу токенов за период",
  "usage.rank.source.title": "Использование по источникам",
  "usage.rank.source.subtitle": "Чат / Рабочий процесс / Автоматизация",
  "usage.rank.source.empty": "Нет данных об источниках при текущих фильтрах",
  "usage.rank.employee.title": "Использование по цифровым сотрудникам",
  "usage.rank.employee.empty": "Нет данных о сотрудниках при текущих фильтрах",
  "usage.rank.model.title": "Использование по моделям",
  "usage.rank.model.empty": "Нет данных о моделях при текущих фильтрах",
  "usage.rank.project.title": "Использование по рабочим областям",
  "usage.rank.project.empty": "Нет данных о рабочих областях при текущих фильтрах",
  "usage.note.currentFilter": "Текущий фильтр · {{label}}",
  "usage.note.primary": "Лидер · {{label}} {{pct}}",
  "usage.note.highest": "Максимум · {{label}} {{pct}}",

  // ---------------------------------------------------------------------------
  // Chart / table view / composition card
  // ---------------------------------------------------------------------------
  "usage.chart.titleHour": "Почасовое потребление токенов",
  "usage.chart.titleWeek": "Еженедельное потребление токенов",
  "usage.chart.titleDay": "Ежедневное потребление токенов",
  "usage.chart.subtitle": "С накоплением по типам токенов · Нажмите на столбец для деталей",
  "usage.chart.srSummary":
    "График потребления токенов ({{granularity}}), точек данных: {{count}}, пик {{max}}. Используйте клавиши со стрелками влево и вправо для перехода между столбцами, нажмите Enter для просмотра деталей за период или переключитесь на табличное представление, чтобы прочитать каждое значение.",
  "usage.chart.ariaLabel": "Столбчатая диаграмма потребления токенов ({{granularity}})",
  "usage.chart.barAria": "{{title}}, токенов: {{tokens}}, {{cost}}",
  "usage.chart.turns": "Раундов: {{count}}",
  "usage.table.time": "Время",
  "usage.table.total": "Всего",
  "usage.table.cost": "Стоимость",
  "usage.table.rowAria":
    "{{title}}, токенов: {{tokens}}, {{cost}}, просмотреть детали",
  "usage.composition.title": "Структура токенов",
  "usage.composition.subtitle": "Доля каждого типа в общем потреблении за период",
  "usage.composition.ariaItem": "{{name}} {{pct}}",
  "usage.cacheHitRate": "Доля попаданий в кэш",

  // ---------------------------------------------------------------------------
  // Loading / empty states / errors
  // ---------------------------------------------------------------------------
  "usage.loading": "Загрузка журнала использования",
  "usage.empty.filteredTitle": "Нет записей об использовании при текущих фильтрах",
  "usage.empty.title": "Данных об использовании пока нет",
  "usage.empty.filteredDesc": "Попробуйте другой временной диапазон или фильтр.",
  "usage.empty.desc":
    "Начните чат, запустите рабочий процесс или задачу автоматизации — и использование начнёт накапливаться здесь; сеансы, созданные до обновления, не восстанавливаются.",
  "usage.clearFilters": "Сбросить фильтры",
  "usage.refreshFailed": "Ошибка обновления: {{error}}",

  // ---------------------------------------------------------------------------
  // Excel export
  // ---------------------------------------------------------------------------
  "usage.workbook.sheetName": "Детали использования",
  "usage.workbook.total": "Всего",
  "usage.workbook.costUsd": "Стоимость (USD)",
  "usage.workbook.turns": "Раунды",
  "usage.workbook.sessions": "Сеансы",
  "usage.workbook.weekday": "День недели",
  "usage.workbook.title": "Статистика использования Nova",
  "usage.workbook.meta":
    "Диапазон: {{range}}  Фильтры: {{filters}}  Экспортировано: {{time}}",
  "usage.workbook.all": "Все",
};
