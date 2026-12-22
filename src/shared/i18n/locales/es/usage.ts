import type { usage as zh } from "../zh-CN/usage.ts";

/** usage namespace dictionary (Spanish) */
export const usage: Record<keyof typeof zh, string> = {
  // ---------------------------------------------------------------------------
  // Range / source / model / granularity / token series
  // ---------------------------------------------------------------------------
  "usage.range.today": "Hoy",
  "usage.range.7d": "Últimos 7 días",
  "usage.range.30d": "Últimos 30 días",
  "usage.range.90d": "Últimos 90 días",
  "usage.range.all": "Todo",
  "usage.range.allTime": "Todo el tiempo",
  "usage.source.chat": "Chat",
  "usage.source.workflow": "Flujo de trabajo",
  "usage.source.automation": "Automatización",
  "usage.source.group": "Equipo digital",
  "usage.model.default": "Modelo predeterminado",
  "usage.granularity.hour": "Por hora",
  "usage.granularity.week": "Semanal",
  "usage.granularity.day": "Diario",
  "usage.series.cacheRead": "Lectura de caché",
  "usage.series.input": "Entrada",
  "usage.series.cacheWrite": "Escritura de caché",
  "usage.series.output": "Salida",
  "usage.bucket.fullDay": "{{day}}/{{month}} · {{weekday}}",

  // ---------------------------------------------------------------------------
  // Header / filters / view
  // ---------------------------------------------------------------------------
  "usage.title": "Estadísticas de uso",
  "usage.subtitle": "Consumo de tokens y costes por rango de tiempo",
  "usage.refresh": "Actualizar datos",
  "usage.exportExcel": "Exportar Excel",
  "usage.exportToast":
    "Se exportaron los detalles de uso de {{range}} ({{filters}}) (Excel)",
  "usage.exportToastNoFilters":
    "Se exportaron los detalles de uso de {{range}} (Excel)",
  "usage.filter.allSources": "Todas las fuentes",
  "usage.filter.allEmployees": "Todos los empleados digitales",
  "usage.filter.allModels": "Todos los modelos",
  "usage.filter.bySource": "Filtrar por fuente",
  "usage.filter.byEmployee": "Filtrar por empleado digital",
  "usage.filter.byModel": "Filtrar por modelo",
  "usage.filter.genericAssistant": "Asistente general",
  "usage.filter.deletedEmployee": "Empleado eliminado",
  "usage.filter.noProject": "Sin espacio de trabajo",
  "usage.view.chart": "Gráfico",
  "usage.view.table": "Tabla",

  // ---------------------------------------------------------------------------
  // Metrics / drawer / breakdown
  // ---------------------------------------------------------------------------
  "usage.metric.overviewAria": "Resumen del período",
  "usage.metric.bucketAria": "Métricas del rango",
  "usage.metric.drawerAria": "Detalles de uso",
  "usage.metric.bucketTitle": "Detalles de uso del rango",
  "usage.metric.drawerSubtitle": "{{title}} · hora local",
  "usage.metric.totalTokens": "Uso total",
  "usage.metric.cost": "Coste",
  "usage.metric.turns": "Turnos",
  "usage.metric.sessions": "Sesiones",
  "usage.metric.turnsHero": "Turnos de conversación",
  "usage.metric.avgPerTurn": "Promedio por turno",
  "usage.metric.activeSessions": "Sesiones activas",
  "usage.hero.totalLabel": "Consumo total ({{range}})",
  "usage.hero.peakHour": "Pico por hora",
  "usage.hero.cacheReadShare": "Cuota de lectura de caché",
  "usage.hero.dailyAvg": "Promedio diario",
  "usage.hero.peak": "Pico",
  "usage.breakdown.tokenTitle": "Desglose de tokens",
  "usage.breakdown.sourceTitle": "Desglose por fuente",
  "usage.breakdown.note":
    "El uso proviene del informe de fin de ejecución del agente; el coste sigue el informe de la CLI y se estima según el precio del modelo cuando no se informa.",
  "usage.listSeparator": ", ",

  // ---------------------------------------------------------------------------
  // Hour heatmap
  // ---------------------------------------------------------------------------
  "usage.heatmap.title": "Distribución por franja horaria",
  "usage.heatmap.subtitle": "Densidad de tokens por día de la semana × 24 horas (00–23)",
  "usage.heatmap.aria":
    "Mapa de calor de uso por día de la semana y hora, pico {{max}}, total {{total}}",
  "usage.heatmap.hint":
    "Un color más brillante significa mayor uso en ese período",
  "usage.heatmap.cellTitle": "{{weekday}} {{range}} · {{value}}",
  "usage.heatmap.noUsage": "Sin uso",

  // ---------------------------------------------------------------------------
  // Top sessions / ranking cards
  // ---------------------------------------------------------------------------
  "usage.topSessions.title": "Sesiones principales",
  "usage.topSessions.subtitle": "Ordenadas por total de tokens en el rango",
  "usage.topSessions.empty": "No hay datos de sesiones con los filtros actuales",
  "usage.topSessions.note": "El coste es el total de la sesión en el rango",
  "usage.rank.sortByTokens": "Ordenado por total de tokens en el rango",
  "usage.rank.source.title": "Uso por fuente",
  "usage.rank.source.subtitle": "Chat / Flujo de trabajo / Automatización",
  "usage.rank.source.empty": "No hay datos de fuentes con los filtros actuales",
  "usage.rank.employee.title": "Uso por empleado digital",
  "usage.rank.employee.empty": "No hay datos de empleados con los filtros actuales",
  "usage.rank.model.title": "Uso por modelo",
  "usage.rank.model.empty": "No hay datos de modelos con los filtros actuales",
  "usage.rank.project.title": "Uso por espacio de trabajo",
  "usage.rank.project.empty": "No hay datos de espacios de trabajo con los filtros actuales",
  "usage.note.currentFilter": "Filtro actual · {{label}}",
  "usage.note.primary": "Principal · {{label}} {{pct}}",
  "usage.note.highest": "Mayor · {{label}} {{pct}}",

  // ---------------------------------------------------------------------------
  // Chart / table view / composition card
  // ---------------------------------------------------------------------------
  "usage.chart.titleHour": "Uso de tokens por hora",
  "usage.chart.titleWeek": "Uso de tokens semanal",
  "usage.chart.titleDay": "Uso de tokens diario",
  "usage.chart.subtitle": "Apilado por tipo de token · Haz clic en una barra para ver detalles",
  "usage.chart.srSummary":
    "Gráfico de uso de tokens ({{granularity}}) con {{count}} puntos de datos, pico {{max}}. Usa las teclas de flecha Izquierda y Derecha para moverte entre las barras, pulsa Enter para ver los detalles de ese período o cambia a la vista de tabla para leer cada valor.",
  "usage.chart.ariaLabel": "Gráfico de barras de uso de tokens ({{granularity}})",
  "usage.chart.barAria": "{{title}}, {{tokens}} tokens, {{cost}}",
  "usage.chart.turns": "{{count}} turnos",
  "usage.table.time": "Hora",
  "usage.table.total": "Total",
  "usage.table.cost": "Coste",
  "usage.table.rowAria":
    "{{title}}, {{tokens}} tokens, {{cost}}, ver detalles",
  "usage.composition.title": "Desglose de tokens",
  "usage.composition.subtitle": "Cuota del total del rango por tipo",
  "usage.composition.ariaItem": "{{name}} {{pct}}",
  "usage.cacheHitRate": "Tasa de aciertos de caché",

  // ---------------------------------------------------------------------------
  // Loading / empty states / errors
  // ---------------------------------------------------------------------------
  "usage.loading": "Cargando registro de uso",
  "usage.empty.filteredTitle": "No hay registros de uso con los filtros actuales",
  "usage.empty.title": "Aún no hay datos de uso",
  "usage.empty.filteredDesc": "Prueba con otro rango de tiempo o filtro.",
  "usage.empty.desc":
    "Inicia un chat, ejecuta un flujo de trabajo o ejecuta una tarea de automatización y el uso se acumulará aquí; las sesiones anteriores a la actualización no se rellenan retroactivamente.",
  "usage.clearFilters": "Borrar filtros",
  "usage.refreshFailed": "Error al actualizar: {{error}}",

  // ---------------------------------------------------------------------------
  // Excel export
  // ---------------------------------------------------------------------------
  "usage.workbook.sheetName": "Detalles de uso",
  "usage.workbook.total": "Total",
  "usage.workbook.costUsd": "Coste (USD)",
  "usage.workbook.turns": "Turnos",
  "usage.workbook.sessions": "Sesiones",
  "usage.workbook.weekday": "Día de la semana",
  "usage.workbook.title": "Estadísticas de uso de Nova",
  "usage.workbook.meta":
    "Rango: {{range}}  Filtros: {{filters}}  Exportado: {{time}}",
  "usage.workbook.all": "Todo",
};
