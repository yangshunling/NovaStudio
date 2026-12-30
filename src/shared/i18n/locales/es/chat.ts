import type { chat as zh } from "../zh-CN/chat.ts";

/** chat namespace dictionary (Spanish) */
export const chat: Record<keyof typeof zh, string> = {
  // ---------------------------------------------------------------------------
  // Common
  // ---------------------------------------------------------------------------
  "chat.common.imagePlaceholder": "[Imagen]",
  "chat.common.imageAlt": "Imagen",
  "chat.common.listSeparator": ", ",
  "chat.settings.saveFailed": "No se pudo guardar la configuración",

  // ---------------------------------------------------------------------------
  // Weekdays / dates
  // ---------------------------------------------------------------------------
  "chat.weekday.0": "Dom",
  "chat.weekday.1": "Lun",
  "chat.weekday.2": "Mar",
  "chat.weekday.3": "Mié",
  "chat.weekday.4": "Jue",
  "chat.weekday.5": "Vie",
  "chat.weekday.6": "Sáb",

  // ---------------------------------------------------------------------------
  // Agent selector
  // ---------------------------------------------------------------------------
  "chat.agentSelector.ready": "Listo",
  "chat.agentSelector.notDetected": "No detectado",
  "chat.agentSelector.detecting": "Detectando…",
  "chat.agentSelector.selectAgent": "Seleccionar Agente",
  "chat.agentSelector.lockedTitle":
    "La sesión ya ha comenzado, así que el Agente no se puede cambiar",
  "chat.agentSelector.chooseTitle": "Selecciona el Agente para esta sesión",
  "chat.agentSelector.menuHint": "Selecciona un Agente para esta nueva sesión",
  "chat.agentSelector.empty": "No se detectó ningún Agente disponible",
  "chat.agentSelector.notInstalled": "No instalado",
  "chat.agentNotInstalled.title": "No se detectó ningún Agent CLI",
  "chat.agentNotInstalled.desc": "No hay ninguna herramienta de línea de comandos de agente instalada o detectada. Instálala antes de enviar mensajes.",
  "chat.agentNotInstalled.action": "Instalar",
  "chat.agentSelector.configHint":
    "El modelo, los permisos y otros ajustes de ejecución se heredan de la Configuración de Agentes",

  // ---------------------------------------------------------------------------
  // Message list
  // ---------------------------------------------------------------------------
  "chat.messages.loadingEarlier": "Cargando mensajes anteriores…",
  "chat.messages.loadEarlierFailed": "No se pudo cargar; haz clic para reintentar",
  "chat.messages.loadEarlier": "Cargar mensajes anteriores",
  "chat.messages.followDefaultModel": "Usar el modelo predeterminado",
  "chat.messages.historyRestoring": "Restaurando el historial…",
  "chat.messages.historyLoadFailed": "No se pudo cargar el historial",
  "chat.messages.emptyMessage": "(Mensaje vacío)",
  "chat.messages.creatingSession": "Creando sesión y enviando…",
  "chat.messages.editTitle": "Devolver al cuadro de entrada para editar",
  "chat.messages.editAria": "Editar este mensaje",
  "chat.messages.edit": "Editar",
  "chat.messages.copyMessageTitle": "Copiar este mensaje",
  "chat.messages.copyAnswerTitle": "Copiar toda la respuesta",
  "chat.messages.regenerateRunning":
    "La sesión actual está en ejecución; vuelve a generar cuando termine",
  "chat.messages.regenerateTitle": "Volver a generar esta respuesta",
  "chat.messages.regenerate": "Regenerar",
  "chat.messages.copyFailedManual": "No se pudo copiar; selecciona el texto manualmente",
  "chat.messages.copied": "Copiado",
  "chat.messages.copy": "Copiar",
  "chat.messages.running": "En ejecución",
  "chat.messages.expandAnswer": "Expandir respuesta completa ({{count}} caracteres)",
  "chat.messages.collapseAnswer": "Contraer respuesta",
  "chat.messages.errorCopied": "Mensaje de error copiado",
  "chat.messages.copyFailed": "No se pudo copiar",
  "chat.messages.retryTurn": "Volver a ejecutar este turno",
  "chat.messages.copyError": "Copiar mensaje de error",

  // ---------------------------------------------------------------------------
  // Empty conversation starters
  // ---------------------------------------------------------------------------
  "chat.empty.suggestion.workspace.label": "Explorar este espacio de trabajo",
  "chat.empty.suggestion.workspace.description":
    "Revisa la estructura de directorios y los módulos principales",
  "chat.empty.suggestion.workspace.prompt":
    "Explora el espacio de trabajo actual y presenta la estructura del proyecto y sus módulos principales.",
  "chat.empty.suggestion.requirement.label": "Desglosar un requisito",
  "chat.empty.suggestion.requirement.description":
    "Divide un requisito en tareas ejecutables",
  "chat.empty.suggestion.requirement.prompt":
    "Tengo un requisito. Ayúdame a desglosarlo en tareas de desarrollo ejecutables.",
  "chat.empty.suggestion.weekly.label": "Escribir un informe semanal",
  "chat.empty.suggestion.weekly.description":
    "Resume los commits y cambios recientes",
  "chat.empty.suggestion.weekly.prompt":
    "Según mi trabajo reciente, ayúdame a escribir el informe semanal de esta semana.",
  "chat.empty.suggestion.troubleshoot.label": "Investigar un problema",
  "chat.empty.suggestion.troubleshoot.description":
    "Encuentra la causa en los registros y errores",
  "chat.empty.suggestion.troubleshoot.prompt":
    "Ayúdame a investigar un problema. Primero hazme algunas preguntas clave.",
  "chat.empty.title": "Empieza con una tarea",
  "chat.empty.subtitleProject":
    "Empieza a trabajar en «{{name}}». Describe la tarea; el Agente la ejecutará en ese directorio cuando necesite leer o escribir archivos.",
  "chat.empty.subtitleNoProject":
    "Describe la tarea; vincula un espacio de trabajo junto al cuadro de entrada para que el Agente pueda leer y escribir archivos locales.",
  "chat.empty.noWorkspace": "Sin espacio de trabajo vinculado",
  "chat.empty.shortcutHint":
    "Enter para enviar · Shift + Enter para nueva línea · @ para referenciar contenido",
  "chat.empty.shortcutHintGroup":
    "Enter para enviar · Shift + Enter para nueva línea · @ para asignar a un miembro · # para referenciar contenido",

  // ---------------------------------------------------------------------------
  // Center tabs
  // ---------------------------------------------------------------------------
  "chat.tabs.terminalName": "Terminal {{index}}",
  "chat.tabs.closeTerminalTitleSingle": "¿Cerrar esta terminal?",
  "chat.tabs.closeTerminalTitleMany": "¿Cerrar estas {{count}} terminales?",
  "chat.tabs.closeTerminalMessage":
    "Los comandos en ejecución se terminarán y las interacciones no guardadas no se podrán recuperar.",
  "chat.tabs.closeTerminalConfirm": "Cerrar terminal",
  "chat.tabs.chat": "Chat",
  "chat.tabs.unsaved": "Sin guardar",
  "chat.tabs.unsavedTitle": "Tiene cambios sin guardar",
  "chat.tabs.closeTabNamed": "Cerrar {{name}}",
  "chat.tabs.renameTerminal": "Cambiar nombre de la terminal",
  "chat.tabs.exited": "Finalizada",
  "chat.tabs.running": "En ejecución",
  "chat.tabs.exitedTooltip": "Terminal finalizada ({{code}})",
  "chat.tabs.runningTooltip": "Terminal en ejecución",
  "chat.tabs.newTerminal": "Nueva terminal",
  "chat.tabs.close": "Cerrar",
  "chat.tabs.closeOthers": "Cerrar las demás",
  "chat.tabs.closeLeft": "Cerrar a la izquierda",
  "chat.tabs.closeRight": "Cerrar a la derecha",
  "chat.tabs.closeAll": "Cerrar todas",

  // ---------------------------------------------------------------------------
  // Composer
  // ---------------------------------------------------------------------------
  "chat.composer.images.maxCount":
    "Se alcanzó el límite de {{max}} imágenes por mensaje. Quita algunas imágenes e inténtalo de nuevo",
  "chat.composer.images.countTrimmed":
    "Un mensaje puede contener como máximo {{max}} imágenes; {{skipped}} más no se adjuntaron",
  "chat.composer.images.totalSizeExceeded":
    "El tamaño total de las imágenes supera 20MB; algunas imágenes no se adjuntaron. Comprímelas o envíalas por lotes",
  "chat.composer.images.processingWait":
    "Las imágenes aún se están procesando. Espera antes de enviar",
  "chat.composer.images.processing": "Procesando imágenes…",
  "chat.composer.dropPathUnavailable":
    "No se puede leer la ruta de este archivo. Vincula un espacio de trabajo antes de arrastrarlo",
  "chat.composer.shortcut.send": "Enviar mensaje",
  "chat.composer.shortcut.newline": "Nueva línea",
  "chat.composer.shortcut.pasteImage": "Pegar imagen",
  "chat.composer.shortcut.reference": "Referenciar un archivo / skill / base de conocimiento",
  "chat.composer.shortcut.dragFile": "Soltar un archivo",
  "chat.composer.shortcut.addFileReference": "Añadir como referencia de archivo",
  "chat.composer.shortcut.history": "Explorar mensajes enviados",
  "chat.composer.shortcut.stopWhenEmpty": "Detener este turno cuando la entrada esté vacía",
  "chat.composer.shortcut.allowPermission": "Permitir permiso de herramienta",
  "chat.composer.shortcut.denyPermission": "Denegar permiso de herramienta",
  "chat.composer.shortcut.commandPalette": "Abrir la paleta de comandos",
  "chat.composer.placeholder": "Describe la tarea",
  "chat.composer.unsavedDraftLabel": "Borrador sin enviar en el cuadro de entrada",
  "chat.composer.showWorkspaceFiles": "Mostrar archivos del espacio de trabajo",
  "chat.composer.dropHint": "Suelta para añadir imágenes o archivos",
  "chat.composer.queue.title": "Cola",
  "chat.composer.queue.stopping": "Deteniendo este turno…",
  "chat.composer.queue.autoSendAfterTurn": "Se enviará automáticamente después de este turno",
  "chat.composer.queue.paused": "En pausa",
  "chat.composer.queue.sendNextTitle": "Enviar ahora el siguiente mensaje en cola",
  "chat.composer.queue.resume": "Reanudar envío",
  "chat.composer.queue.remove": "Quitar de la cola",
  "chat.composer.removeReferenceAria": "Quitar referencia {{name}}",
  "chat.composer.pendingImageAlt": "Imagen para enviar",
  "chat.composer.removeImage": "Quitar imagen",
  "chat.composer.inputAria": "Entrada de mensaje",
  "chat.composer.shortcutsTitle": "Atajos de teclado de entrada",
  "chat.composer.shortcutsHeading": "Atajos de teclado",
  "chat.composer.send.imagesProcessing": "Las imágenes se están procesando…",
  "chat.composer.send.stopping":
    "Este turno se está deteniendo; el mensaje se pondrá en cola",
  "chat.composer.send.queueHint":
    "Añadir a la cola y enviar automáticamente después de este turno",
  "chat.composer.send.send": "Enviar",
  "chat.composer.send.queueAria": "Poner mensaje en cola",
  "chat.composer.send.sendAria": "Enviar mensaje",
  "chat.composer.send.queue": "Encolar",
  "chat.composer.stop.waitingPrevious": "Esperando a que termine el turno anterior",
  "chat.composer.stop.title": "Detener este turno (los mensajes en cola se pausarán)",
  "chat.composer.stop.aria": "Detener ejecución",
  "chat.composer.stop.stopping": "Deteniendo…",
  "chat.composer.stop.stop": "Detener",

  // ---------------------------------------------------------------------------
  // Scroll
  // ---------------------------------------------------------------------------
  "chat.scroll.toBottom": "Volver abajo",

  // ---------------------------------------------------------------------------
  // Context gauge
  // ---------------------------------------------------------------------------
  "chat.context.ariaValue":
    "Uso de contexto {{percent}}% ({{used}} / {{max}} tokens)",
  "chat.context.ariaLabel": "Uso de la ventana de contexto",
  "chat.context.title": "Contexto {{used}} / {{max}} tokens ({{percent}}%)",
  "chat.context.startNewSession": "Sugerir iniciar una nueva sesión",
  "chat.context.window": "Ventana de contexto",
  "chat.context.turn": "Este turno",
  "chat.context.inputValue": "{{tokens}} entrada",
  "chat.context.cacheValue": "{{tokens}} caché",
  "chat.context.sessionTotal": "Total de la sesión",
  "chat.context.sessionTotalValue": "{{tokens}} tokens · {{turns}} turnos",
  "chat.context.cost": "Coste",

  // ---------------------------------------------------------------------------
  // Digital employee selector
  // ---------------------------------------------------------------------------
  "chat.employee.fallbackRole": "Empleado digital",
  "chat.employee.loading": "Miembro",
  "chat.employee.removed": "Miembro eliminado",
  "chat.selector.runningSwitchHint":
    "Este turno está en ejecución; los cambios se aplicarán en el siguiente turno",
  "chat.selector.navHint": "↑↓ para seleccionar",

  // ---------------------------------------------------------------------------
  // @ / # mention popup
 // ---------------------------------------------------------------------------
  "chat.mention.category.file.label": "Archivos",
  "chat.mention.category.file.description":
    "Archivos del espacio de trabajo o elige desde este ordenador",
  "chat.mention.category.session.label": "Sesiones",
  "chat.mention.category.session.description":
    "Referenciar la conversación completa de otra sesión",
  "chat.mention.category.tool.label": "Herramientas",
  "chat.mention.category.tool.description": "Servicios MCP conectados",
  "chat.mention.category.skill.label": "Skills",
  "chat.mention.category.skill.description": "Skills instalados",
  "chat.mention.category.prompt.label": "Prompts",
  "chat.mention.category.prompt.description": "Plantillas de prompt reutilizables",
  "chat.mention.category.knowledge.label": "Base de conocimiento",
  "chat.mention.category.knowledge.description": "Documentos locales de la base de conocimiento",
  "chat.mention.session.dateTime": "{{day}}/{{month}} {{time}}",
  "chat.mention.session.detail": "{{count}} mensajes · {{time}}",
  "chat.mention.defaultAliasAssistant": "asistente",
  "chat.mention.defaultAliasDefault": "predeterminado",
  "chat.mention.action.pickExternalFiles": "Referenciar archivos externos",
  "chat.mention.action.pickExternalFilesDetail":
    "Elige desde este ordenador; se admite selección múltiple",
  "chat.mention.untitledSession": "Sesión sin título",
  "chat.mention.mcpFallbackDetail": "Servicio MCP",
  "chat.mention.prompt.useMcp": "Usa las herramientas del servicio MCP «{{name}}».",
  "chat.mention.prompt.useSkill": "Usa el skill «{{name}}».",
  "chat.mention.prompt.useKnowledge":
    "Consulta la base de conocimiento «{{name}}» (directorio: {{path}}).",
  "chat.mention.prompt.useSession":
    "Lee el archivo de transcripción original (JSONL) de otra sesión y úsalo como contexto de esta conversación: @{{path}}",
  "chat.mention.knowledgeDetail": "{{count}} archivos · {{path}}",
  "chat.mention.empty.employeeFiltered": "No hay empleados digitales coincidentes",
  "chat.mention.empty.categoryFiltered": "No hay tipos de referencia coincidentes",
  "chat.mention.empty.categoryItemFiltered": "No hay coincidencias de {{label}}",
  "chat.mention.empty.fileLoadFailed": "No se pudo cargar la lista de archivos: {{error}}",
  "chat.mention.empty.noFiles": "No hay archivos que referenciar en el espacio de trabajo",
  "chat.mention.empty.bindWorkspace":
    "Vincula un espacio de trabajo para referenciar archivos",
  "chat.mention.empty.noSessions": "No hay otras sesiones que referenciar",
  "chat.mention.empty.noMcp": "Aún no hay servicios MCP conectados",
  "chat.mention.empty.noSkills": "Aún no hay skills instalados",
  "chat.mention.empty.noPrompts": "La biblioteca de prompts está vacía",
  "chat.mention.empty.noKnowledge": "Aún no se ha creado ninguna base de conocimiento",
  "chat.mention.header.chooseCategory": "Elige el tipo de referencia",
  "chat.mention.header.chooseEntry": "Elige el elemento de referencia",
  "chat.mention.error.sessionFileNotFound":
    "No se encontró el archivo de transcripción original de esta sesión. Puede que aún no haya comenzado o que se haya limpiado",
  "chat.mention.backTitle": "Volver un nivel",
  "chat.mention.loading": "Cargando...",

  // ---------------------------------------------------------------------------
  // Model selector
  // ---------------------------------------------------------------------------
  "chat.model.error.loadAgentConfigFailed": "No se pudo leer la configuración del Agente",
  "chat.model.followDefault": "Seguir el predeterminado del Agente",
  "chat.model.defaultLabel": "Modelo predeterminado",
  "chat.model.sessionTitle":
    "Modelo de la sesión: {{value}} (no se guarda en settings.json)",
  "chat.model.followDefaultTitle": "Seguir el modelo predeterminado del Agente",
  "chat.model.followDefaultTitleWithName":
    "Seguir el modelo predeterminado del Agente: {{name}}",
  "chat.model.sessionMenuHeader": "Modelo para esta sesión",
  "chat.model.listHeader": "Modelo",
  "chat.effort.panelHeader": "Esfuerzo",
  "chat.model.error.listFailed": "No se pudo obtener la lista de modelos: {{error}}",
  "chat.model.loadingList": "Obteniendo la lista de modelos…",
  "chat.model.currentNotInList":
    "En uso: {{value}} (no está en la lista disponible)",
  "chat.model.noModels": "El punto de conexión actual no devolvió una lista de modelos",
  "chat.model.modelIdPlaceholder": "ID del modelo",
  "chat.model.useCustom": "Usar otro ID de modelo…",

  // ---------------------------------------------------------------------------
  // Tool permissions
  // ---------------------------------------------------------------------------
  "chat.permissionPrompt.inputTruncated": "… (truncado)",
  "chat.permissionPrompt.title": "Se requiere permiso",
  "chat.permissionPrompt.morePending": "{{count}} más",
  "chat.permissionPrompt.hideInput": "Ocultar entrada",
  "chat.permissionPrompt.showInput": "Mostrar entrada",
  "chat.permissionPrompt.denyTitle":
    "Denegar esta llamada a herramienta (Ctrl+Backspace)",
  "chat.permissionPrompt.deny": "Denegar",
  "chat.permissionPrompt.allowTitle":
    "Permitir esta llamada a herramienta (Ctrl+Enter)",
  "chat.permissionPrompt.retryAllow": "Reintentar permitir",
  "chat.permissionPrompt.allow": "Permitir",
  "chat.permissionPrompt.deliveryError":
    "La respuesta de permiso no se entregó: {{error}}. La solicitud sigue activa; haz clic en el botón para reintentar.",
  "chat.permissionPrompt.error.notDelivered":
    "La respuesta de permiso no se entregó: {{message}}. Inténtalo de nuevo",
  "chat.permissionPrompt.denyMessage":
    "El usuario denegó esta llamada a herramienta en Nova",
  "chat.permissionPrompt.error.notAccepted":
    "El proceso principal no aceptó esta respuesta de permiso",
  "chat.permissionPrompt.askTitle": "Pregunta para ti",
  "chat.permissionPrompt.askMultiSelect": "Selecciona uno o más",
  "chat.permissionPrompt.askCustom": "Otro (escribe el tuyo)",
  "chat.permissionPrompt.askCustomPlaceholder": "Escribe tu respuesta…",
  "chat.permissionPrompt.askSubmit": "Enviar respuesta",
  "chat.permissionPrompt.askSkip": "Omitir",
  "chat.permissionPrompt.askProgress": "Pregunta {{current}} de {{total}}",
  "chat.permissionPrompt.askAnswered": "Respondida {{index}}",
  "chat.permissionPrompt.askUnanswered": "(sin respuesta)",
  "chat.permissionPrompt.askNext": "Siguiente",
  "chat.permissionPrompt.askSkipTitle":
    "Omitir la pregunta; se indicará al modelo que quedó sin responder",

  // ---------------------------------------------------------------------------
  // Permission modes
  // ---------------------------------------------------------------------------
  "chat.permission.default.description":
    "Permite automáticamente operaciones de solo lectura; pregunta antes de escribir",
  "chat.permission.auto.description":
    "Evalúa el riesgo automáticamente; aun así pregunta ante acciones de alto riesgo",
  "chat.permission.acceptEdits.description":
    "Acepta automáticamente las ediciones de archivos; pregunta por todo lo demás",
  "chat.permission.plan.description":
    "Planificación de solo lectura; no modifica archivos",
  "chat.permission.dontAsk.description":
    "Nunca pregunta; deniega todo lo no autorizado",
  "chat.permission.bypassPermissions.description":
    "Omite todas las comprobaciones; úsalo solo en entornos de confianza",
  "chat.permission.customDescription": "Modo personalizado",
  "chat.permission.default.label": "Predeterminado",
  "chat.permission.auto.label": "Automático",
  "chat.permission.acceptEdits.label": "Aceptar ediciones",
  "chat.permission.plan.label": "Plan",
  "chat.permission.dontAsk.label": "No preguntar",
  "chat.permission.bypassPermissions.label": "Omitir todas las comprobaciones",
  "chat.permission.customLabel": "Modo personalizado",
  "chat.permission.bypassConfirmTitle": "¿Cambiar a «Omitir todas las comprobaciones»?",
  "chat.permission.bypassConfirmMessage": "Las llamadas a herramientas ya no pedirán confirmación; el agente podrá modificar archivos o ejecutar comandos directamente. Úsalo solo en un entorno de confianza.",
  "chat.permission.bypassConfirmLabel": "Cambiar de todos modos",
  "chat.permission.runningSwitchHint":
    "Este turno está en ejecución; los cambios de permiso se aplicarán en el siguiente turno",
  "chat.permission.currentTitle":
    "Permiso actual: {{label}} · {{description}}",
  "chat.effort.default.label": "Predeterminado",
  "chat.effort.default.description": "Sigue el nivel de esfuerzo predeterminado del Agent",
  "chat.effort.low.label": "Bajo",
  "chat.effort.low.description": "Respuesta más rápida para tareas simples",
  "chat.effort.medium.label": "Medio",
  "chat.effort.medium.description": "Equilibrio entre velocidad y profundidad",
  "chat.effort.high.label": "Alto",
  "chat.effort.high.description": "Razonamiento más profundo para tareas complejas",
  "chat.effort.xhigh.label": "Muy alto",
  "chat.effort.xhigh.description": "Razonamiento más profundo, más lento",
  "chat.effort.max.label": "Máximo",
  "chat.effort.max.description": "Máxima intensidad, más lento",
  "chat.effort.customDescription": "Nivel personalizado",
  "chat.permission.sessionModeHeader": "Modo de permiso para esta sesión",
  "chat.permission.newSessionModeHeader":
    "Modo de permiso para nuevas sesiones (también se aplica a futuras sesiones nuevas)",

  // ---------------------------------------------------------------------------
  // Workspace binding
  // ---------------------------------------------------------------------------
  "chat.project.titleWithCwd":
    "Directorio de trabajo: {{cwd}} (cambiarlo reinicia el contexto de la IA)",
  "chat.project.titleNoProject":
    "Elige un espacio de trabajo para esta sesión (opcional)",
  "chat.project.placeholder": "Elegir espacio de trabajo",
  "chat.workspace.emptyHint":
    "Aún no hay espacios de trabajo. Registra primero un directorio local en la página Espacios de trabajo.",
  "chat.workspace.defaultName": "Sin espacio de trabajo",
  "chat.workspace.defaultDetail": "Ejecutar en el directorio predeterminado",
  "chat.workspace.manage": "Gestionar espacios de trabajo…",
  "chat.workspace.manageDetail": "Añadir / quitar espacios de trabajo",
  "chat.workspace.header": "Elige espacio de trabajo",
  "chat.workspace.searchPlaceholder": "Buscar espacios de trabajo",
  "chat.workspace.noMatches": "No hay espacios de trabajo coincidentes",

  // ---------------------------------------------------------------------------
  // Question navigation
  // ---------------------------------------------------------------------------
  "chat.questionNav.ariaLabel": "Navegación de preguntas",
  "chat.questionNav.backToStart": "Volver al inicio de la conversación",
  "chat.questionNav.questionTitle": "Pregunta {{index}}",
  "chat.questionNav.jumpToQuestion": "Ir a la pregunta {{index}}",
  "chat.questionNav.scrollToLatest": "Desplazarse al mensaje más reciente",

  // ---------------------------------------------------------------------------
  // Session list
  // ---------------------------------------------------------------------------
  "chat.session.date.withYear": "{{day}}/{{month}}/{{year}}",
  "chat.session.date.withoutYear": "{{day}}/{{month}}",
  "chat.session.defaultTitle": "Nueva sesión",
  "chat.session.group.pinned": "Fijadas",
  "chat.session.group.today": "Hoy",
  "chat.session.group.yesterday": "Ayer",
  "chat.session.group.week": "Esta semana",
  "chat.session.group.earlier": "Anteriores",
  "chat.session.discardDraftTitle": "¿Descartar el borrador sin enviar?",
  "chat.session.discardDraftMessage":
    "Iniciar una nueva sesión borra el texto, las imágenes y las referencias del cuadro de entrada.",
  "chat.session.discardDraftConfirm": "Descartar y crear",
  "chat.session.batchDeleteTitle": "¿Eliminar {{count}} sesiones?",
  "chat.session.deleteIrreversible": "Esta acción no se puede deshacer.",
  "chat.session.delete": "Eliminar",
  "chat.session.batchDeleted": "Se eliminaron {{count}} sesiones",
  "chat.session.batchDeleteFailed":
    "No se pudieron eliminar {{count}} sesiones. Inténtalo de nuevo",
  "chat.session.exported": "Sesión exportada a {{path}}",
  "chat.session.selectedCount": "{{selected}} de {{total}} seleccionadas",
  "chat.session.title": "Sesiones",
  "chat.session.deselectAll": "Deseleccionar todo",
  "chat.session.selectAll": "Seleccionar todo",
  "chat.session.deleting": "Eliminando",
  "chat.session.deleteSelected": "Eliminar {{count}} sesiones seleccionadas",
  "chat.session.exitSelection": "Salir de la selección",
  "chat.session.newSession": "Nueva sesión",
  "chat.session.loadFailed": "No se pudo cargar la lista de sesiones",
  "chat.session.emptyTitle": "Aún no hay sesiones",
  "chat.session.emptyDescription":
    "Escribe un mensaje a la derecha para empezar. Para leer o escribir archivos locales, elige un espacio de trabajo junto al cuadro de entrada.",
  "chat.session.searchPlaceholder": "Buscar títulos de sesión",
  "chat.session.noMatchesTitle": "No hay sesiones coincidentes",
  "chat.session.noMatchesDescription":
    "Ningún título de sesión contiene «{{query}}».",
  "chat.session.clearSearch": "Borrar búsqueda",
  "chat.session.expandGroup": "Expandir {{label}}",
  "chat.session.collapseGroup": "Contraer {{label}}",
  "chat.session.pendingPermissionBadge": "{{count}} esperando permiso",
  "chat.session.runningBadge": "{{count}} en ejecución",
  "chat.session.deleteTitle": "¿Eliminar la sesión «{{title}}»?",
  "chat.session.renameInputAria": "Título de la sesión",
  "chat.session.confirmRenameAria": "Confirmar cambio de nombre",
  "chat.session.messageCount": "{{count}} mensajes",
  "chat.session.waitingPermission": "Esperando permiso",
  "chat.session.runningLabel": "En ejecución",
  "chat.session.running": "En ejecución",
  "chat.session.queuedCount": "{{count}} en cola",
  "chat.session.unpin": "Desfijar",
  "chat.session.pin": "Fijar",
  "chat.session.rename": "Cambiar nombre",
  "chat.session.share": "Exportar sesión",
  "chat.session.multiSelect": "Selección múltiple",
  "chat.session.deleteSession": "Eliminar sesión",
  "chat.session.loadingAria": "Cargando lista de sesiones",
  "chat.session.showMore": "Mostrar más (quedan {{count}})",

  // ---------------------------------------------------------------------------
  // Thinking / tool cards
  // ---------------------------------------------------------------------------
  "chat.thinking.title": "Proceso de pensamiento",
  "chat.process.title": "Análisis del proceso",
  "chat.process.running": "Analizando",
  "chat.thinking.running": "Pensando",
  "chat.tool.collapse": "Contraer",
  "chat.tool.expandAll": "Expandir todo",
  "chat.tool.copiedFull": "Contenido completo copiado",
  "chat.tool.copyFull": "Copiar contenido completo",
  "chat.tool.status.failed": "Fallido",
  "chat.tool.status.done": "Hecho",
  "chat.tool.status.running": "En curso",
  "chat.tool.status.pending": "No completado",
  "chat.tool.fileCount": "{{count}} archivos",
  "chat.tool.input": "Entrada",
  "chat.tool.error": "Error",
  "chat.tool.output": "Salida",
  "chat.tool.images": "Imágenes",
  "chat.tool.imageAlt": "Imagen de salida de la herramienta {{index}}",
  "chat.subagent.title": "Agentes delegados",
  "chat.subagent.parallel": "{{count}} en ejecución paralela",
  "chat.subagent.main": "Sesión principal",
  "chat.subagent.detail": "Detalles",
  "chat.subagent.detailTitle": "Ejecución del subagente",
  "chat.subagent.status.running": "En curso",
  "chat.subagent.status.completed": "Completado",
  "chat.subagent.status.stopped": "Detenido",
  "chat.subagent.status.failed": "Error",
  "chat.subagent.result": "Resultado",
  "chat.subagent.prompt": "Instrucción de la tarea",
  "chat.subagent.process": "Proceso de ejecución",
  "chat.subagent.taskType": "Tipo de agente",
  "chat.subagent.model": "Modelo",
  "chat.subagent.agentId": "ID del agente",
  "chat.subagent.duration": "Duración",
  "chat.subagent.loadingTranscript": "Cargando el proceso de ejecución…",
  "chat.subagent.noTranscript": "No hay proceso de ejecución disponible",
  "chat.subagent.loadFailed": "No se pudo cargar el proceso de ejecución",
  "chat.subagent.seconds": "{{count}} s",
  "chat.subagent.minutes": "{{minutes}} min {{seconds}} s",
  "chat.toolDiff.changedFallback": "Cambios",
  "chat.toolDiff.hiddenLines": "… {{count}} líneas ocultas",

  // ---------------------------------------------------------------------------
  // Image attachments
  // ---------------------------------------------------------------------------
  "chat.image.clipboardName": "Imagen del portapapeles",
  "chat.image.error.readNamed": "No se puede leer la imagen «{{name}}»",
  "chat.image.error.encodeFailed": "No se pudo codificar la imagen",
  "chat.image.error.readFailed": "No se pudo leer la imagen",
  "chat.image.error.unsupportedType":
    "Solo se admiten imágenes PNG / JPEG / WebP / GIF",
  "chat.image.error.invalidDimensions":
    "Las dimensiones de la imagen no son válidas y no se pueden enviar",
  "chat.image.error.canvasUnsupported":
    "El procesamiento de imágenes no es compatible con este entorno",
  "chat.image.error.tooLarge":
    "La imagen es demasiado grande. Comprímela antes de enviarla",

  // ---------------------------------------------------------------------------
  // Main process session IPC
  // ---------------------------------------------------------------------------
  "chat.session.error.invalidModelId": "ID de modelo no válido",
  "chat.session.error.unknownAgent": "Agente desconocido: {{agentId}}",
  "chat.session.error.projectNotFound": "Proyecto no encontrado",
  "chat.session.error.titleEmpty": "El título de la sesión no puede estar vacío",
  "chat.session.error.titleTooLong":
    "El título de la sesión no puede superar los 120 caracteres",
  "chat.session.error.sessionNotFound": "Sesión no encontrada",
  "chat.session.error.nothingToExport":
    "Esta sesión aún no tiene contenido para exportar",
  "chat.session.error.cannotSetPermissionMode":
    "Las sesiones de flujo de trabajo / Issue no pueden cambiar el modo de permiso",
  "chat.session.error.issueCannotSetPermissionMode":
    "La sesión de Issue no puede cambiar el modo de permiso",
  "chat.session.error.permissionModeEmpty": "El modo de permiso no puede estar vacío",
  "chat.session.error.permissionModeInvalid": "Modo de permiso no válido",
  "chat.session.error.cannotSetModel":
    "Las sesiones de flujo de trabajo / Issue no pueden cambiar el modelo",
  "chat.session.error.issueCannotSetModel":
    "La sesión de Issue no puede cambiar el modelo",
  "chat.session.error.invalidEffortLevel": "Nivel de esfuerzo no válido: {{value}}",
  "chat.session.error.cannotSetEffort": "Las sesiones de flujo / Issue no pueden cambiar el nivel de esfuerzo",
  "chat.session.error.issueCannotSetEffort": "Las sesiones de Issue no pueden cambiar el nivel de esfuerzo",
  "chat.session.error.cannotSwitchWorkspace":
    "Las sesiones de flujo de trabajo / Issue no pueden cambiar de espacio de trabajo",
  "chat.session.error.importHistoryFailed":
    "No se pudo importar el historial de la sesión anterior antes de cambiar de espacio de trabajo: {{error}}",
  "chat.session.error.runningCannotSwitchWorkspace":
    "La sesión está en ejecución. Detenla antes de cambiar de espacio de trabajo",
  "chat.session.marker.switchedWorkspace":
    "Cambiado al espacio de trabajo «{{name}}». La conversación anterior pertenece al contexto antiguo y no se usa en el nuevo espacio de trabajo",
  "chat.session.marker.unboundWorkspace":
    "Vinculación del espacio de trabajo eliminada. La conversación futura usa el directorio predeterminado. La conversación anterior pertenece al contexto antiguo y no se usa en el nuevo contexto",

  // ---------------------------------------------------------------------------
  // Chat store
  // ---------------------------------------------------------------------------
  "chat.store.error.runningSwitchProject":
    "La sesión está en ejecución. Detenla antes de cambiar de proyecto",
  "chat.store.toast.workspaceSwitchedQueueCleared":
    "Espacio de trabajo cambiado; los mensajes en cola se borraron",
  "chat.store.error.pinFailed": "No se pudo guardar el estado de fijado. Inténtalo de nuevo",
  "chat.store.error.deleteFailed":
    "Error al eliminar; la sesión permanece en la lista",
  "chat.store.error.noAgent":
    "No se detectó ningún Agente disponible. Instala uno o elígelo en la Configuración de Agentes",
  "chat.store.error.noRetrySession": "No hay sesión disponible para reintentar",
  "chat.store.error.retryWhileRunning":
    "Esta sesión sigue en ejecución. Espera a que termine este turno antes de reintentar",
  "chat.store.error.retryReplyNotFound": "No se encontró la respuesta que se iba a reintentar",
  "chat.store.error.retryUserMessageNotFound":
    "No se encontró el mensaje del usuario que se iba a reintentar",
  "chat.store.error.retryImagesUnreadable":
    "Las imágenes del mensaje original no se pueden volver a leer. Vuelve a adjuntarlas y envíalo de nuevo",
  // ---------------------------------------------------------------------------
  // 表情选择器
  // ---------------------------------------------------------------------------
  "chat.emoji.button": "Emoji",
  "chat.emoji.title": "Emoji",
  "chat.emoji.searchPlaceholder": "Buscar emoji",
  "chat.emoji.empty": "No se encontraron emojis",
  "chat.emoji.category.smileys": "Caras",
  "chat.emoji.category.gestures": "Gestos",
  "chat.emoji.category.symbols": "Corazones y símbolos",
  "chat.emoji.category.nature": "Animales y naturaleza",
  "chat.emoji.category.foods": "Comida y bebida",
  "chat.emoji.category.activity": "Actividades",
  "chat.emoji.category.objects": "Objetos",
  "chat.mention.button": "Mencionar a un miembro",
  "chat.mention.referenceButton": "Referenciar contenido",
};
