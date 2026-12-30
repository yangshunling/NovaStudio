import type { shell as zh } from "../zh-CN/shell.ts";

/** shell namespace dictionary (Spanish) */
export const shell: Record<keyof typeof zh, string> = {
  "shell.action.close": "Cerrar",
  "shell.action.refresh": "Actualizar",
  "shell.action.confirmDelete": "Confirmar eliminación",
  "shell.action.copyCode": "Copiar código",
  "shell.action.copied": "Copiado",
  "shell.action.expandOptions": "Mostrar opciones",
  "shell.action.dismissToast": "Descartar notificación",
  "shell.action.goManageWorkspaces": "Gestionar espacios de trabajo",

  "shell.combobox.noMatch": "Sin coincidencias",
  "shell.combobox.noMatchFreeText": "Sin coincidencias; puedes escribir un valor personalizado",
  "shell.select.placeholder": "Seleccionar",
  "shell.select.empty": "Sin opciones",
  "shell.noWorkspace.title": "Aún no hay espacios de trabajo",
  "shell.running": "En ejecución",
  "shell.toggle.enabled": "Habilitado",
  "shell.toggle.disabled": "Deshabilitado",

  "shell.errorBoundary.title": "Algo salió mal en la interfaz",
  "shell.errorBoundary.description":
    "Se produjo un error de renderizado en la capa de interfaz. Las sesiones y la configuración se conservan en el proceso principal; recarga para recuperarte.",

  "shell.markdown.imageLoadFailed": "No se pudo cargar la imagen: {{target}}",
  "shell.markdown.copyFailed": "No se pudo copiar. Selecciona el código y cópialo manualmente.",

  "shell.commandPalette.ariaLabel": "Paleta de comandos",
  "shell.commandPalette.searchLabel": "Buscar comandos o páginas",
  "shell.commandPalette.searchPlaceholder": "Buscar páginas o acciones…",
  "shell.commandPalette.listLabel": "Lista de comandos",
  "shell.commandPalette.empty": "No hay páginas o acciones coincidentes",
  "shell.commandPalette.newSession.label": "Nueva sesión",
  "shell.commandPalette.newSession.hint":
    "Volver a la página de chat y enfocar el cuadro de entrada",
  "shell.commandPalette.openSettings.label": "Abrir configuración",
  "shell.commandPalette.openSettings.hint":
    "General / Apariencia / Acerca de y actualizaciones",
  "shell.commandPalette.nav.chat.label": "Sesiones",
  "shell.commandPalette.nav.chat.hint": "Conversaciones e historial de sesiones",
  "shell.commandPalette.nav.todos.label": "Tareas pendientes",
  "shell.commandPalette.nav.todos.hint": "Lista de tareas e informes semanales",
  "shell.commandPalette.nav.workspaces.label": "Espacio de trabajo",
  "shell.commandPalette.nav.workspaces.hint": "Archivos, Git y terminal",
  "shell.commandPalette.nav.workflow.label": "Flujos de trabajo",
  "shell.commandPalette.nav.workflow.hint": "Lienzo e historial de ejecuciones",
  "shell.commandPalette.nav.triggers.label": "Disparadores",
  "shell.commandPalette.nav.triggers.hint": "Programaciones y vinculaciones de eventos",
  "shell.commandPalette.nav.issues.label": "Issues",
  "shell.commandPalette.nav.issues.hint": "Tablero e historial de ejecuciones",
  "shell.commandPalette.nav.employees.label": "Empleados digitales",
  "shell.commandPalette.nav.employees.hint":
    "Personalidad, skills y vinculaciones de capacidades",
  "shell.commandPalette.nav.mcp.label": "MCP",
  "shell.commandPalette.nav.mcp.hint": "Importar y gestionar definiciones de servicios MCP",
  "shell.commandPalette.nav.skills.label": "SKILL",
  "shell.commandPalette.nav.skills.hint": "Gestión de archivos de skill",
  "shell.commandPalette.nav.prompts.label": "Prompts",
  "shell.commandPalette.nav.prompts.hint": "Biblioteca de prompts guardados",
  "shell.commandPalette.nav.knowledge.label": "Base de conocimiento",
  "shell.commandPalette.nav.knowledge.hint": "Documentos y búsqueda de texto completo",
  "shell.commandPalette.nav.agents.label": "Configuración de Agentes",
  "shell.commandPalette.nav.agents.hint": "Modelos y ajustes de ejecución",
  "shell.commandPalette.nav.usage.label": "Uso",
  "shell.commandPalette.nav.usage.hint": "Desglose de tokens y costes",

  "shell.utils.untitled": "Sin título",
  "shell.utils.justNow": "Ahora mismo",
  "shell.utils.minutesAgo": "hace {{count}} min",
  "shell.utils.hoursAgo": "hace {{count}} h",
  "shell.utils.daysAgo": "hace {{count}} d",
  "shell.utils.truncated":
    "{{text}}\n\n… ({{count}} caracteres en total, truncado)",
  "shell.errors.unknown": "Se produjo un error desconocido",

  "shell.unsavedGuard.summaryMany":
    "{{count}} lugares, incluido {{shown}}, tienen cambios sin guardar. Salir perderá estas ediciones.",
  "shell.unsavedGuard.summaryOne":
    "{{shown}} tiene cambios sin guardar. Salir perderá estas ediciones.",
  "shell.unsavedGuard.currentContent": "Edición actual",
  "shell.unsavedGuard.title": "Cambios sin guardar",
  "shell.unsavedGuard.confirm": "Descartar y salir",
  "shell.unsavedGuard.cancel": "Seguir editando",
  "shell.unsavedGuard.saveFailed": "Error al guardar",

  "shell.terminal.defaultName": "Terminal",
  "shell.updater.available":
    "Nueva versión v{{version}} disponible. Descárgala en Configuración → Acerca de y actualizaciones.",

  "shell.skin.obsidian.name": "Nova · Obsidiana",
  "shell.skin.obsidian.description":
    "OLED negro puro, grafito neutro, acento azul",
  "shell.skin.obsidian-dark.name": "Nova · Obsidiana Oscura",
  "shell.skin.obsidian-dark.description":
    "Negro grafito neutro, superficies ahumadas mate, acento azul cobalto",
  "shell.skin.daylight-crystal.name": "Nova · Cristal Diurno",
  "shell.skin.daylight-crystal.description":
    "Luz fría de pizarra, azul cobalto, sombras suaves en capas",
  "shell.skin.warm-alabaster.name": "Nova · Alabastro Cálido",
  "shell.skin.warm-alabaster.description":
    "Papel blanco cálido, rojo terracota, luz suave de galería",

  "shell.fontPreset.system": "Predeterminada del sistema",
  "shell.fontPreset.yahei": "Microsoft YaHei",
  "shell.fontPreset.mono": "Monoespaciada",
  "shell.fontPreset.sourceHan": "Source Han Sans",
  "shell.fontPreset.simsun": "SimSun",
  "shell.fontPreset.kaiti": "KaiTi",

  "shell.main.contextMenu.copy": "Copiar",
  "shell.main.contextMenu.cut": "Cortar",
  "shell.main.contextMenu.paste": "Pegar",
  "shell.main.contextMenu.selectAll": "Seleccionar todo",
  "shell.main.trigger.titleRequired": "El título del disparador es obligatorio",
  "shell.main.ipc.windowClosedDeny":
    "La ventana de Nova se ha cerrado, así que no se pudo confirmar la aprobación de la herramienta. La llamada a la herramienta se denegó automáticamente.",
  "shell.main.updater.devDisabled":
    "Las comprobaciones de actualización están deshabilitadas en modo de desarrollo; funcionan en una instalación empaquetada.",
  "shell.main.db.notInitialized": "La base de datos no está inicializada",
  "shell.main.db.schemaTooNew":
    "La versión del esquema de la base de datos {{version}} es más reciente que la versión compatible {{supported}}. Actualice Nova Studio e inténtelo de nuevo.",
  "shell.main.db.unnamedSkill": "Skill sin título",
  "shell.main.db.unnamedMcp": "MCP sin título",
  "shell.main.db.newSessionTitle": "Nueva sesión",
  "shell.main.db.defaultNodeName": "Nodo {{index}}",
  "shell.main.attachments.unsupportedImageType":
    "Tipo de imagen no compatible: {{mediaType}}",
  "shell.main.attachments.emptyImage": "El contenido de la imagen está vacío",
  "shell.main.ids.invalid": "ID no válido de {{label}}: {{id}}",
  "shell.main.ids.label.session": "sesión",
  "shell.main.session.unknownAgent": "Agente desconocido: {{agentId}}",
  "shell.main.session.titlePurpose": "Generar título de sesión",
  "shell.main.lifecycle.stepTimeout": "Se superó un tiempo de {{ms}}ms",

  "shell.transcript.untitledSession": "Sesión sin título",
  "shell.transcript.unknownEmployee": "Empleado desconocido",
  "shell.transcript.meta.sessionId": "- ID de sesión: `{{id}}`",
  "shell.transcript.meta.createdAt": "- Creada: {{time}}",
  "shell.transcript.meta.updatedAt": "- Última actualización: {{time}}",
  "shell.transcript.meta.cwd": "- Directorio de trabajo: `{{path}}`",
  "shell.transcript.meta.agent": "- Agente: {{name}}",
  "shell.transcript.meta.employee": "- Empleado digital: {{name}}",
  "shell.transcript.meta.messageCount": "- Mensajes: {{count}}",
  "shell.transcript.headerNote":
    "> Exportado por Nova Studio, incluye la conversación completa, el razonamiento y las llamadas a herramientas.",
  "shell.transcript.emptyMessages":
    "_Esta sesión aún no tiene mensajes para exportar._",
  "shell.transcript.defaultFileName": "Exportación de sesión",
  "shell.transcript.role.user": "Usuario",
  "shell.transcript.role.system": "Sistema",
  "shell.transcript.role.assistant": "Asistente",
  "shell.transcript.role.assistantNamed": "Asistente · {{name}}",
  "shell.transcript.thinkingSummary": "Razonamiento",
  "shell.transcript.eventError": "> **Error**: {{message}}",
  "shell.transcript.eventWarning": "> **Advertencia**: {{message}}",
  "shell.transcript.usage":
    "> Uso: entrada {{input}} / salida {{output}} tokens{{cost}}",
  "shell.transcript.imagesAttached":
    "> {{count}} imágenes adjuntas (no incluidas en la exportación).",
  "shell.transcript.noExportableContent":
    "_(No hay contenido exportable en este mensaje)_",
  "shell.transcript.reference.kind.file": "archivo",
  "shell.transcript.reference.kind.session": "sesión",
  "shell.transcript.reference.kind.tool": "herramienta",
  "shell.transcript.reference.kind.skill": "skill",
  "shell.transcript.reference.kind.knowledge": "base de conocimiento",
  "shell.transcript.reference": "> Referenciado {{kind}}: {{name}}",
  "shell.transcript.toolCall": "**Llamada a herramienta · `{{name}}`**",
  "shell.transcript.toolTarget": "Destino: `{{target}}`",
  "shell.transcript.toolResult": "**Resultado de la herramienta · `{{name}}`**{{failed}}",
  "shell.transcript.toolFailed": " (fallida)",
  "shell.transcript.toolImages":
    "> La herramienta devolvió {{count}} imágenes (no incluidas en la exportación).",
  "shell.transcript.truncated":
    "{{text}}\n… (Contenido demasiado largo, truncado; original {{count}} caracteres)",
  "shell.main.windowNotReady": "La ventana no está lista",
};
