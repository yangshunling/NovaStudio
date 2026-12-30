import type { shell as zh } from "../zh-CN/shell.ts";

/** shell namespace dictionary (English) */
export const shell: Record<keyof typeof zh, string> = {
  "shell.action.close": "Close",
  "shell.action.refresh": "Refresh",
  "shell.action.confirmDelete": "Confirm delete",
  "shell.action.copyCode": "Copy code",
  "shell.action.copied": "Copied",
  "shell.action.expandOptions": "Show options",
  "shell.action.dismissToast": "Dismiss notification",
  "shell.action.goManageWorkspaces": "Manage workspaces",

  "shell.combobox.noMatch": "No matches",
  "shell.combobox.noMatchFreeText": "No matches; you can type a custom value",
  "shell.select.placeholder": "Select",
  "shell.select.empty": "No options",
  "shell.noWorkspace.title": "No workspaces yet",
  "shell.running": "Running",
  "shell.toggle.enabled": "Enabled",
  "shell.toggle.disabled": "Disabled",

  "shell.errorBoundary.title": "Something went wrong in the interface",
  "shell.errorBoundary.description":
    "A rendering error occurred in the interface layer. Sessions and settings are kept in the main process; reload to recover.",

  "shell.markdown.imageLoadFailed": "Image failed to load: {{target}}",
  "shell.markdown.copyFailed": "Copy failed. Select the code and copy it manually.",

  "shell.commandPalette.ariaLabel": "Command palette",
  "shell.commandPalette.searchLabel": "Search commands or pages",
  "shell.commandPalette.searchPlaceholder": "Search pages or actions…",
  "shell.commandPalette.listLabel": "Command list",
  "shell.commandPalette.empty": "No matching pages or actions",
  "shell.commandPalette.newSession.label": "New session",
  "shell.commandPalette.newSession.hint":
    "Go back to the chat page and focus the input",
  "shell.commandPalette.openSettings.label": "Open settings",
  "shell.commandPalette.openSettings.hint":
    "General / Appearance / About & Updates",
  "shell.commandPalette.nav.chat.label": "Sessions",
  "shell.commandPalette.nav.chat.hint": "Conversations and session history",
  "shell.commandPalette.nav.todos.label": "To-dos",
  "shell.commandPalette.nav.todos.hint": "Task list and weekly reports",
  "shell.commandPalette.nav.workspaces.label": "Workspace",
  "shell.commandPalette.nav.workspaces.hint": "Files, Git, and terminal",
  "shell.commandPalette.nav.workflow.label": "Workflows",
  "shell.commandPalette.nav.workflow.hint": "Canvas and run history",
  "shell.commandPalette.nav.triggers.label": "Triggers",
  "shell.commandPalette.nav.triggers.hint": "Schedules and event bindings",
  "shell.commandPalette.nav.issues.label": "Issues",
  "shell.commandPalette.nav.issues.hint": "Board and execution history",
  "shell.commandPalette.nav.employees.label": "Digital Employees",
  "shell.commandPalette.nav.employees.hint":
    "Persona, skills, and capability bindings",
  "shell.commandPalette.nav.mcp.label": "MCP",
  "shell.commandPalette.nav.mcp.hint": "Import and manage MCP service definitions",
  "shell.commandPalette.nav.skills.label": "SKILL",
  "shell.commandPalette.nav.skills.hint": "Skill file management",
  "shell.commandPalette.nav.prompts.label": "Prompts",
  "shell.commandPalette.nav.prompts.hint": "Saved prompt library",
  "shell.commandPalette.nav.knowledge.label": "Knowledge Base",
  "shell.commandPalette.nav.knowledge.hint": "Documents and full-text search",
  "shell.commandPalette.nav.agents.label": "Agent Config",
  "shell.commandPalette.nav.agents.hint": "Models and runtime settings",
  "shell.commandPalette.nav.usage.label": "Usage",
  "shell.commandPalette.nav.usage.hint": "Tokens and cost breakdown",

  "shell.utils.untitled": "Untitled",
  "shell.utils.justNow": "Just now",
  "shell.utils.minutesAgo": "{{count}} min ago",
  "shell.utils.hoursAgo": "{{count}} h ago",
  "shell.utils.daysAgo": "{{count}} d ago",
  "shell.utils.truncated":
    "{{text}}\n\n… ({{count}} characters total, truncated)",
  "shell.errors.unknown": "An unknown error occurred",

  "shell.unsavedGuard.summaryMany":
    "{{count}} places including {{shown}} have unsaved changes. Leaving will lose these edits.",
  "shell.unsavedGuard.summaryOne":
    "{{shown}} has unsaved changes. Leaving will lose these edits.",
  "shell.unsavedGuard.currentContent": "Current edits",
  "shell.unsavedGuard.title": "Unsaved changes",
  "shell.unsavedGuard.confirm": "Discard and leave",
  "shell.unsavedGuard.cancel": "Keep editing",
  "shell.unsavedGuard.saveFailed": "Save failed",

  "shell.terminal.defaultName": "Terminal",
  "shell.updater.available":
    "New version v{{version}} available. Download it in Settings → About & Updates.",

  "shell.skin.obsidian.name": "Nova · Obsidian",
  "shell.skin.obsidian.description":
    "Pure-black OLED, neutral graphite, blue accent",
  "shell.skin.obsidian-dark.name": "Nova · Obsidian Dark",
  "shell.skin.obsidian-dark.description":
    "Neutral graphite black, smoked matte surfaces, cobalt blue accent",
  "shell.skin.daylight-crystal.name": "Nova · Daylight Crystal",
  "shell.skin.daylight-crystal.description":
    "Cool slate daylight, cobalt blue, layered soft shadows",
  "shell.skin.warm-alabaster.name": "Nova · Warm Alabaster",
  "shell.skin.warm-alabaster.description":
    "Warm white paper, terracotta red, gallery soft light",

  "shell.fontPreset.system": "System default",
  "shell.fontPreset.yahei": "Microsoft YaHei",
  "shell.fontPreset.mono": "Monospace",
  "shell.fontPreset.sourceHan": "Source Han Sans",
  "shell.fontPreset.simsun": "SimSun",
  "shell.fontPreset.kaiti": "KaiTi",

  "shell.main.contextMenu.copy": "Copy",
  "shell.main.contextMenu.cut": "Cut",
  "shell.main.contextMenu.paste": "Paste",
  "shell.main.contextMenu.selectAll": "Select All",
  "shell.main.trigger.titleRequired": "Trigger title is required",
  "shell.main.ipc.windowClosedDeny":
    "The Nova window has been closed, so tool approval could not be confirmed. The tool call was denied automatically.",
  "shell.main.updater.devDisabled":
    "Update checks are disabled in development mode; they work in a packaged install.",
  "shell.main.db.notInitialized": "Database is not initialized",
  "shell.main.db.schemaTooNew":
    "Database schema version {{version}} is newer than the supported version {{supported}}. Please upgrade Nova Studio and try again.",
  "shell.main.db.unnamedSkill": "Untitled skill",
  "shell.main.db.unnamedMcp": "Untitled MCP",
  "shell.main.db.newSessionTitle": "New session",
  "shell.main.db.defaultNodeName": "Node {{index}}",
  "shell.main.attachments.unsupportedImageType":
    "Unsupported image type: {{mediaType}}",
  "shell.main.attachments.emptyImage": "Image content is empty",
  "shell.main.ids.invalid": "Invalid {{label}} id: {{id}}",
  "shell.main.ids.label.session": "session",
  "shell.main.session.unknownAgent": "Unknown Agent: {{agentId}}",
  "shell.main.session.titlePurpose": "Generate session title",
  "shell.main.lifecycle.stepTimeout": "Exceeded {{ms}}ms",

  "shell.transcript.untitledSession": "Untitled session",
  "shell.transcript.unknownEmployee": "Unknown employee",
  "shell.transcript.meta.sessionId": "- Session ID: `{{id}}`",
  "shell.transcript.meta.createdAt": "- Created: {{time}}",
  "shell.transcript.meta.updatedAt": "- Last updated: {{time}}",
  "shell.transcript.meta.cwd": "- Working directory: `{{path}}`",
  "shell.transcript.meta.agent": "- Agent: {{name}}",
  "shell.transcript.meta.employee": "- Digital employee: {{name}}",
  "shell.transcript.meta.messageCount": "- Messages: {{count}}",
  "shell.transcript.headerNote":
    "> Exported by Nova Studio, including the full conversation, reasoning, and tool calls.",
  "shell.transcript.emptyMessages":
    "_This session has no messages to export yet._",
  "shell.transcript.defaultFileName": "Session export",
  "shell.transcript.role.user": "User",
  "shell.transcript.role.system": "System",
  "shell.transcript.role.assistant": "Assistant",
  "shell.transcript.role.assistantNamed": "Assistant · {{name}}",
  "shell.transcript.thinkingSummary": "Reasoning",
  "shell.transcript.eventError": "> **Error**: {{message}}",
  "shell.transcript.eventWarning": "> **Warning**: {{message}}",
  "shell.transcript.usage":
    "> Usage: input {{input}} / output {{output}} tokens{{cost}}",
  "shell.transcript.imagesAttached":
    "> {{count}} images attached (not included in the export).",
  "shell.transcript.noExportableContent":
    "_(No exportable content in this message)_",
  "shell.transcript.reference.kind.file": "file",
  "shell.transcript.reference.kind.session": "session",
  "shell.transcript.reference.kind.tool": "tool",
  "shell.transcript.reference.kind.skill": "skill",
  "shell.transcript.reference.kind.knowledge": "knowledge base",
  "shell.transcript.reference": "> Referenced {{kind}}: {{name}}",
  "shell.transcript.toolCall": "**Tool call · `{{name}}`**",
  "shell.transcript.toolTarget": "Target: `{{target}}`",
  "shell.transcript.toolResult": "**Tool result · `{{name}}`**{{failed}}",
  "shell.transcript.toolFailed": " (failed)",
  "shell.transcript.toolImages":
    "> Tool returned {{count}} images (not included in the export).",
  "shell.transcript.truncated":
    "{{text}}\n… (Content too long, truncated; original {{count}} characters)",
  "shell.main.windowNotReady": "Window is not ready",
};
