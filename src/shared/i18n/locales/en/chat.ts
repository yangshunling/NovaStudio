import type { chat as zh } from "../zh-CN/chat.ts";

/** chat namespace dictionary (English) */
export const chat: Record<keyof typeof zh, string> = {
  // ---------------------------------------------------------------------------
  // Common
  // ---------------------------------------------------------------------------
  "chat.common.imagePlaceholder": "[Image]",
  "chat.common.imageAlt": "Image",
  "chat.common.listSeparator": ", ",
  "chat.settings.saveFailed": "Failed to save settings",

  // ---------------------------------------------------------------------------
  // Weekdays / dates
  // ---------------------------------------------------------------------------
  "chat.weekday.0": "Sun",
  "chat.weekday.1": "Mon",
  "chat.weekday.2": "Tue",
  "chat.weekday.3": "Wed",
  "chat.weekday.4": "Thu",
  "chat.weekday.5": "Fri",
  "chat.weekday.6": "Sat",

  // ---------------------------------------------------------------------------
  // Agent selector
  // ---------------------------------------------------------------------------
  "chat.agentSelector.ready": "Ready",
  "chat.agentSelector.notDetected": "Not detected",
  "chat.agentSelector.detecting": "Detecting…",
  "chat.agentSelector.selectAgent": "Select Agent",
  "chat.agentSelector.lockedTitle":
    "The session has started, so the Agent cannot be changed",
  "chat.agentSelector.chooseTitle": "Select the Agent for this session",
  "chat.agentSelector.menuHint": "Select an Agent for this new session",
  "chat.agentSelector.empty": "No available Agent detected",
  "chat.agentSelector.notInstalled": "Not installed",
  "chat.agentNotInstalled.title": "No Agent CLI detected",
  "chat.agentNotInstalled.desc": "No agent command-line tool is installed or detected. Install one before sending messages.",
  "chat.agentNotInstalled.action": "Install",
  "chat.agentSelector.configHint":
    "Model, permissions, and other runtime settings are inherited from Agent Settings",

  // ---------------------------------------------------------------------------
  // Message list
  // ---------------------------------------------------------------------------
  "chat.messages.loadingEarlier": "Loading earlier messages…",
  "chat.messages.loadEarlierFailed": "Failed to load, click to retry",
  "chat.messages.loadEarlier": "Load earlier messages",
  "chat.messages.followDefaultModel": "Use default model",
  "chat.messages.historyRestoring": "Restoring history…",
  "chat.messages.historyLoadFailed": "Failed to load history",
  "chat.messages.emptyMessage": "(Empty message)",
  "chat.messages.creatingSession": "Creating session and sending…",
  "chat.messages.editTitle": "Put back in the input box to edit",
  "chat.messages.editAria": "Edit this message",
  "chat.messages.edit": "Edit",
  "chat.messages.copyMessageTitle": "Copy this message",
  "chat.messages.copyAnswerTitle": "Copy the whole answer",
  "chat.messages.regenerateRunning":
    "The current session is running; regenerate after it finishes",
  "chat.messages.regenerateTitle": "Regenerate this answer",
  "chat.messages.regenerate": "Regenerate",
  "chat.messages.copyFailedManual": "Copy failed, please select the text manually",
  "chat.messages.copied": "Copied",
  "chat.messages.copy": "Copy",
  "chat.messages.running": "Running",
  "chat.messages.expandAnswer": "Expand full answer ({{count}} characters)",
  "chat.messages.collapseAnswer": "Collapse answer",
  "chat.messages.errorCopied": "Error message copied",
  "chat.messages.copyFailed": "Copy failed",
  "chat.messages.retryTurn": "Re-run this turn",
  "chat.messages.copyError": "Copy error message",

  // ---------------------------------------------------------------------------
  // Empty conversation starters
  // ---------------------------------------------------------------------------
  "chat.empty.suggestion.workspace.label": "Explore this workspace",
  "chat.empty.suggestion.workspace.description":
    "Look at the directory structure and main modules",
  "chat.empty.suggestion.workspace.prompt":
    "Browse the current workspace and introduce the project structure and main modules.",
  "chat.empty.suggestion.requirement.label": "Break down a requirement",
  "chat.empty.suggestion.requirement.description":
    "Split a requirement into executable tasks",
  "chat.empty.suggestion.requirement.prompt":
    "I have a requirement. Help me break it down into executable development tasks.",
  "chat.empty.suggestion.weekly.label": "Write a weekly report",
  "chat.empty.suggestion.weekly.description":
    "Summarize recent commits and changes",
  "chat.empty.suggestion.weekly.prompt":
    "Based on my recent work, help me write a weekly report for this week.",
  "chat.empty.suggestion.troubleshoot.label": "Investigate an issue",
  "chat.empty.suggestion.troubleshoot.description":
    "Find the cause in logs and errors",
  "chat.empty.suggestion.troubleshoot.prompt":
    "Help me investigate an issue. Ask me a few key questions first.",
  "chat.empty.title": "Start with a task",
  "chat.empty.subtitleProject":
    "Start working in “{{name}}”. Describe the task; the Agent will execute in that directory when it needs to read or write files.",
  "chat.empty.subtitleNoProject":
    "Describe the task; bind a workspace next to the input box so the Agent can read and write local files.",
  "chat.empty.noWorkspace": "No workspace bound",
  "chat.empty.shortcutHint":
    "Enter to send · Shift + Enter for newline · @ to reference content",
  "chat.empty.shortcutHintGroup":
    "Enter to send · Shift + Enter for newline · @ to assign a member · # to reference content",

  // ---------------------------------------------------------------------------
  // Center tabs
  // ---------------------------------------------------------------------------
  "chat.tabs.terminalName": "Terminal {{index}}",
  "chat.tabs.closeTerminalTitleSingle": "Close this terminal?",
  "chat.tabs.closeTerminalTitleMany": "Close these {{count}} terminals?",
  "chat.tabs.closeTerminalMessage":
    "Running commands will be terminated and unsaved interactions cannot be recovered.",
  "chat.tabs.closeTerminalConfirm": "Close terminal",
  "chat.tabs.chat": "Chat",
  "chat.tabs.unsaved": "Unsaved",
  "chat.tabs.unsavedTitle": "Has unsaved changes",
  "chat.tabs.closeTabNamed": "Close {{name}}",
  "chat.tabs.renameTerminal": "Rename terminal",
  "chat.tabs.exited": "Exited",
  "chat.tabs.running": "Running",
  "chat.tabs.exitedTooltip": "Terminal exited ({{code}})",
  "chat.tabs.runningTooltip": "Terminal running",
  "chat.tabs.newTerminal": "New terminal",
  "chat.tabs.close": "Close",
  "chat.tabs.closeOthers": "Close others",
  "chat.tabs.closeLeft": "Close left",
  "chat.tabs.closeRight": "Close right",
  "chat.tabs.closeAll": "Close all",

  // ---------------------------------------------------------------------------
  // Composer
  // ---------------------------------------------------------------------------
  "chat.composer.images.maxCount":
    "Reached the limit of {{max}} images per message. Remove some images and try again",
  "chat.composer.images.countTrimmed":
    "A message can contain at most {{max}} images; {{skipped}} others were not attached",
  "chat.composer.images.totalSizeExceeded":
    "Total image size exceeds 20MB; some images were not attached. Compress them or send in batches",
  "chat.composer.images.processingWait":
    "Images are still being processed. Please wait before sending",
  "chat.composer.images.processing": "Processing images…",
  "chat.composer.dropPathUnavailable":
    "Cannot read this file's path. Bind a workspace before dragging it in",
  "chat.composer.shortcut.send": "Send message",
  "chat.composer.shortcut.newline": "New line",
  "chat.composer.shortcut.pasteImage": "Paste image",
  "chat.composer.shortcut.reference": "Reference a file / skill / knowledge base",
  "chat.composer.shortcut.dragFile": "Drop a file",
  "chat.composer.shortcut.addFileReference": "Add as a file reference",
  "chat.composer.shortcut.history": "Browse sent messages",
  "chat.composer.shortcut.stopWhenEmpty": "Stop this turn when input is empty",
  "chat.composer.shortcut.allowPermission": "Allow tool permission",
  "chat.composer.shortcut.denyPermission": "Deny tool permission",
  "chat.composer.shortcut.commandPalette": "Open command palette",
  "chat.composer.placeholder": "Describe the task",
  "chat.composer.unsavedDraftLabel": "Unsent draft in the input box",
  "chat.composer.showWorkspaceFiles": "Show workspace files",
  "chat.composer.dropHint": "Release to add images or files",
  "chat.composer.queue.title": "Queue",
  "chat.composer.queue.stopping": "Stopping this turn…",
  "chat.composer.queue.autoSendAfterTurn": "Will send automatically after this turn",
  "chat.composer.queue.paused": "Paused",
  "chat.composer.queue.sendNextTitle": "Send the next queued message now",
  "chat.composer.queue.resume": "Resume sending",
  "chat.composer.queue.remove": "Remove from queue",
  "chat.composer.removeReferenceAria": "Remove reference {{name}}",
  "chat.composer.pendingImageAlt": "Image to send",
  "chat.composer.removeImage": "Remove image",
  "chat.composer.inputAria": "Message input",
  "chat.composer.shortcutsTitle": "Input keyboard shortcuts",
  "chat.composer.shortcutsHeading": "Keyboard shortcuts",
  "chat.composer.send.imagesProcessing": "Images are being processed…",
  "chat.composer.send.stopping":
    "This turn is stopping; the message will be queued",
  "chat.composer.send.queueHint":
    "Add to queue and send automatically after this turn",
  "chat.composer.send.send": "Send",
  "chat.composer.send.queueAria": "Queue message",
  "chat.composer.send.sendAria": "Send message",
  "chat.composer.send.queue": "Queue",
  "chat.composer.stop.waitingPrevious": "Waiting for the previous turn to wrap up",
  "chat.composer.stop.title": "Stop this turn (queued messages will be paused)",
  "chat.composer.stop.aria": "Stop running",
  "chat.composer.stop.stopping": "Stopping…",
  "chat.composer.stop.stop": "Stop",

  // ---------------------------------------------------------------------------
  // Scroll
  // ---------------------------------------------------------------------------
  "chat.scroll.toBottom": "Back to bottom",

  // ---------------------------------------------------------------------------
  // Context gauge
  // ---------------------------------------------------------------------------
  "chat.context.ariaValue":
    "Context usage {{percent}}% ({{used}} / {{max}} tokens)",
  "chat.context.ariaLabel": "Context window usage",
  "chat.context.title": "Context {{used}} / {{max}} tokens ({{percent}}%)",
  "chat.context.startNewSession": "Suggest starting a new session",
  "chat.context.window": "Context window",
  "chat.context.turn": "This turn",
  "chat.context.inputValue": "{{tokens}} input",
  "chat.context.cacheValue": "{{tokens}} cache",
  "chat.context.sessionTotal": "Session total",
  "chat.context.sessionTotalValue": "{{tokens}} tokens · {{turns}} turns",
  "chat.context.cost": "Cost",

  // ---------------------------------------------------------------------------
  // Digital employee selector
  // ---------------------------------------------------------------------------
  "chat.employee.fallbackRole": "Digital employee",
  "chat.employee.loading": "Member",
  "chat.employee.removed": "Removed member",
  "chat.selector.runningSwitchHint":
    "This turn is running; changes take effect from the next turn",
  "chat.selector.navHint": "↑↓ to select",

  // ---------------------------------------------------------------------------
  // @ / # mention popup
  // ---------------------------------------------------------------------------
  "chat.mention.category.file.label": "Files",
  "chat.mention.category.file.description":
    "Files in the workspace, or pick from this computer",
  "chat.mention.category.session.label": "Sessions",
  "chat.mention.category.session.description":
    "Reference another session's full conversation",
  "chat.mention.category.tool.label": "Tools",
  "chat.mention.category.tool.description": "Connected MCP services",
  "chat.mention.category.skill.label": "Skills",
  "chat.mention.category.skill.description": "Installed skills",
  "chat.mention.category.prompt.label": "Prompts",
  "chat.mention.category.prompt.description": "Reusable prompt templates",
  "chat.mention.category.knowledge.label": "Knowledge Base",
  "chat.mention.category.knowledge.description": "Local knowledge base documents",
  "chat.mention.session.dateTime": "{{month}}/{{day}} {{time}}",
  "chat.mention.session.detail": "{{count}} messages · {{time}}",
  "chat.mention.defaultAliasAssistant": "assistant",
  "chat.mention.defaultAliasDefault": "default",
  "chat.mention.action.pickExternalFiles": "Reference external files",
  "chat.mention.action.pickExternalFilesDetail":
    "Pick from this computer; multiple selection supported",
  "chat.mention.untitledSession": "Untitled session",
  "chat.mention.mcpFallbackDetail": "MCP service",
  "chat.mention.prompt.useMcp": "Use the tools in MCP service “{{name}}”.",
  "chat.mention.prompt.useSkill": "Use the skill “{{name}}”.",
  "chat.mention.prompt.useKnowledge":
    "Refer to the knowledge base “{{name}}” (directory: {{path}}).",
  "chat.mention.prompt.useSession":
    "Read the raw transcript file (JSONL) of another session and use it as context for this conversation: @{{path}}",
  "chat.mention.knowledgeDetail": "{{count}} files · {{path}}",
  "chat.mention.empty.employeeFiltered": "No matching digital employees",
  "chat.mention.empty.categoryFiltered": "No matching reference types",
  "chat.mention.empty.categoryItemFiltered": "No matching {{label}}",
  "chat.mention.empty.fileLoadFailed": "Failed to load file list: {{error}}",
  "chat.mention.empty.noFiles": "No files to reference in the workspace",
  "chat.mention.empty.bindWorkspace":
    "Bind a workspace to reference files",
  "chat.mention.empty.noSessions": "No other sessions to reference",
  "chat.mention.empty.noMcp": "No MCP services connected yet",
  "chat.mention.empty.noSkills": "No available skills installed yet",
  "chat.mention.empty.noPrompts": "The prompt library is empty",
  "chat.mention.empty.noKnowledge": "No knowledge bases created yet",
  "chat.mention.header.chooseCategory": "Choose reference type",
  "chat.mention.header.chooseEntry": "Choose reference item",
  "chat.mention.error.sessionFileNotFound":
    "Could not find the raw transcript file for this session. It may not have started yet or may have been cleaned up",
  "chat.mention.backTitle": "Back one level",
  "chat.mention.loading": "Loading...",

  // ---------------------------------------------------------------------------
  // Model selector
  // ---------------------------------------------------------------------------
  "chat.model.error.loadAgentConfigFailed": "Failed to read Agent settings",
  "chat.model.followDefault": "Follow Agent default",
  "chat.model.defaultLabel": "Default model",
  "chat.model.sessionTitle":
    "Session model: {{value}} (not written back to settings.json)",
  "chat.model.followDefaultTitle": "Follow the Agent default model",
  "chat.model.followDefaultTitleWithName":
    "Follow the Agent default model: {{name}}",
  "chat.model.sessionMenuHeader": "Model for this session",
  "chat.model.listHeader": "Model",
  "chat.effort.panelHeader": "Effort",
  "chat.model.error.listFailed": "Failed to fetch model list: {{error}}",
  "chat.model.loadingList": "Fetching model list…",
  "chat.model.currentNotInList":
    "Currently using: {{value}} (not in the available list)",
  "chat.model.noModels": "The current endpoint did not return a model list",
  "chat.model.modelIdPlaceholder": "Model ID",
  "chat.model.useCustom": "Use another model ID…",

  // ---------------------------------------------------------------------------
  // Tool permissions
  // ---------------------------------------------------------------------------
  "chat.permissionPrompt.inputTruncated": "… (truncated)",
  "chat.permissionPrompt.title": "Permission required",
  "chat.permissionPrompt.morePending": "{{count}} more",
  "chat.permissionPrompt.hideInput": "Hide input",
  "chat.permissionPrompt.showInput": "Show input",
  "chat.permissionPrompt.denyTitle":
    "Deny this tool call (Ctrl+Backspace)",
  "chat.permissionPrompt.deny": "Deny",
  "chat.permissionPrompt.allowTitle":
    "Allow this tool call (Ctrl+Enter)",
  "chat.permissionPrompt.retryAllow": "Retry allow",
  "chat.permissionPrompt.allow": "Allow",
  "chat.permissionPrompt.deliveryError":
    "Permission response not delivered: {{error}}. The request is still active; click the button to retry.",
  "chat.permissionPrompt.error.notDelivered":
    "Permission response not delivered: {{message}}. Please try again",
  "chat.permissionPrompt.denyMessage":
    "The user denied this tool call in Nova",
  "chat.permissionPrompt.error.notAccepted":
    "The main process did not accept this permission response",
  "chat.permissionPrompt.askTitle": "Question for you",
  "chat.permissionPrompt.askMultiSelect": "Select one or more",
  "chat.permissionPrompt.askCustom": "Other (type your own)",
  "chat.permissionPrompt.askCustomPlaceholder": "Type your answer…",
  "chat.permissionPrompt.askSubmit": "Submit answer",
  "chat.permissionPrompt.askSkip": "Skip",
  "chat.permissionPrompt.askProgress": "Question {{current}} of {{total}}",
  "chat.permissionPrompt.askAnswered": "Answered {{index}}",
  "chat.permissionPrompt.askUnanswered": "(unanswered)",
  "chat.permissionPrompt.askNext": "Next",
  "chat.permissionPrompt.askSkipTitle":
    "Skip the question; the model will be told it went unanswered",

  // ---------------------------------------------------------------------------
  // Permission modes
  // ---------------------------------------------------------------------------
  "chat.permission.default.description":
    "Auto-allow read-only operations; ask before writes",
  "chat.permission.auto.description":
    "Assess risk automatically; still ask for high-risk actions",
  "chat.permission.acceptEdits.description":
    "Auto-accept file edits; ask for everything else",
  "chat.permission.plan.description":
    "Read-only planning; do not modify files",
  "chat.permission.dontAsk.description":
    "Never ask; deny anything not authorized",
  "chat.permission.bypassPermissions.description":
    "Skip all checks; use only in trusted environments",
  "chat.permission.customDescription": "Custom mode",
  "chat.permission.default.label": "Default",
  "chat.permission.auto.label": "Auto",
  "chat.permission.acceptEdits.label": "Accept edits",
  "chat.permission.plan.label": "Plan",
  "chat.permission.dontAsk.label": "Don't ask",
  "chat.permission.bypassPermissions.label": "Bypass all checks",
  "chat.permission.customLabel": "Custom mode",
  "chat.permission.bypassConfirmTitle": "Switch to “Bypass all checks”?",
  "chat.permission.bypassConfirmMessage": "Tool calls will no longer ask for confirmation; the agent can modify files or run commands directly. Use this only in a trusted environment.",
  "chat.permission.bypassConfirmLabel": "Switch anyway",
  "chat.permission.runningSwitchHint":
    "This turn is running; permission changes take effect from the next turn",
  "chat.permission.currentTitle":
    "Current permission: {{label}} · {{description}}",
  "chat.effort.default.label": "Default",
  "chat.effort.default.description": "Follow the Agent default effort level",
  "chat.effort.low.label": "Low",
  "chat.effort.low.description": "Fastest response for simple tasks",
  "chat.effort.medium.label": "Medium",
  "chat.effort.medium.description": "Balanced speed and depth",
  "chat.effort.high.label": "High",
  "chat.effort.high.description": "Deeper reasoning for complex tasks",
  "chat.effort.xhigh.label": "XHigh",
  "chat.effort.xhigh.description": "Deeper reasoning, slower",
  "chat.effort.max.label": "Max",
  "chat.effort.max.description": "Maximum effort, slowest",
  "chat.effort.customDescription": "Custom level",
  "chat.permission.sessionModeHeader": "Permission mode for this session",
  "chat.permission.newSessionModeHeader":
    "Permission mode for new sessions (also applies to future new sessions)",

  // ---------------------------------------------------------------------------
  // Workspace binding
  // ---------------------------------------------------------------------------
  "chat.project.titleWithCwd":
    "Working directory: {{cwd}} (switching resets the AI context)",
  "chat.project.titleNoProject":
    "Choose a workspace for this session (optional)",
  "chat.project.placeholder": "Choose workspace",
  "chat.workspace.emptyHint":
    "No workspaces yet. Register a local directory on the Workspaces page first.",
  "chat.workspace.defaultName": "No workspace",
  "chat.workspace.defaultDetail": "Run in the default directory",
  "chat.workspace.manage": "Manage workspaces…",
  "chat.workspace.manageDetail": "Add / remove workspaces",
  "chat.workspace.header": "Choose workspace",
  "chat.workspace.searchPlaceholder": "Search workspaces",
  "chat.workspace.noMatches": "No matching workspaces",

  // ---------------------------------------------------------------------------
  // Question navigation
  // ---------------------------------------------------------------------------
  "chat.questionNav.ariaLabel": "Question navigation",
  "chat.questionNav.backToStart": "Back to the start of the conversation",
  "chat.questionNav.questionTitle": "Question {{index}}",
  "chat.questionNav.jumpToQuestion": "Jump to question {{index}}",
  "chat.questionNav.scrollToLatest": "Scroll to the latest message",

  // ---------------------------------------------------------------------------
  // Session list
  // ---------------------------------------------------------------------------
  "chat.session.date.withYear": "{{month}}/{{day}}/{{year}}",
  "chat.session.date.withoutYear": "{{month}}/{{day}}",
  "chat.session.defaultTitle": "New session",
  "chat.session.group.pinned": "Pinned",
  "chat.session.group.today": "Today",
  "chat.session.group.yesterday": "Yesterday",
  "chat.session.group.week": "This week",
  "chat.session.group.earlier": "Earlier",
  "chat.session.discardDraftTitle": "Discard unsent draft?",
  "chat.session.discardDraftMessage":
    "Starting a new session clears the text, images, and references in the input box.",
  "chat.session.discardDraftConfirm": "Discard and create",
  "chat.session.batchDeleteTitle": "Delete {{count}} sessions?",
  "chat.session.deleteIrreversible": "This action cannot be undone.",
  "chat.session.delete": "Delete",
  "chat.session.batchDeleted": "Deleted {{count}} sessions",
  "chat.session.batchDeleteFailed":
    "Failed to delete {{count}} sessions. Please try again",
  "chat.session.exported": "Session exported to {{path}}",
  "chat.session.selectedCount": "{{selected}} of {{total}} selected",
  "chat.session.title": "Sessions",
  "chat.session.deselectAll": "Deselect all",
  "chat.session.selectAll": "Select all",
  "chat.session.deleting": "Deleting",
  "chat.session.deleteSelected": "Delete {{count}} selected sessions",
  "chat.session.exitSelection": "Exit selection",
  "chat.session.newSession": "New session",
  "chat.session.loadFailed": "Failed to load session list",
  "chat.session.emptyTitle": "No sessions yet",
  "chat.session.emptyDescription":
    "Type a message on the right to start. To read or write local files, choose a workspace next to the input box.",
  "chat.session.searchPlaceholder": "Search session titles",
  "chat.session.noMatchesTitle": "No matching sessions",
  "chat.session.noMatchesDescription":
    "No session title contains “{{query}}”.",
  "chat.session.clearSearch": "Clear search",
  "chat.session.expandGroup": "Expand {{label}}",
  "chat.session.collapseGroup": "Collapse {{label}}",
  "chat.session.pendingPermissionBadge": "{{count}} awaiting permission",
  "chat.session.runningBadge": "{{count}} running",
  "chat.session.deleteTitle": "Delete session “{{title}}”?",
  "chat.session.renameInputAria": "Session title",
  "chat.session.confirmRenameAria": "Confirm rename",
  "chat.session.messageCount": "{{count}} messages",
  "chat.session.waitingPermission": "Awaiting permission",
  "chat.session.runningLabel": "Running",
  "chat.session.running": "Running",
  "chat.session.queuedCount": "{{count}} queued",
  "chat.session.unpin": "Unpin",
  "chat.session.pin": "Pin",
  "chat.session.rename": "Rename",
  "chat.session.share": "Export session",
  "chat.session.multiSelect": "Multi-select",
  "chat.session.deleteSession": "Delete session",
  "chat.session.loadingAria": "Loading session list",
  "chat.session.showMore": "Show more ({{count}} remaining)",

  // ---------------------------------------------------------------------------
  // Thinking / tool cards
  // ---------------------------------------------------------------------------
  "chat.thinking.title": "Thinking process",
  "chat.process.title": "Process analysis",
  "chat.process.running": "Analyzing",
  "chat.thinking.running": "Thinking",
  "chat.tool.collapse": "Collapse",
  "chat.tool.expandAll": "Expand all",
  "chat.tool.copiedFull": "Full content copied",
  "chat.tool.copyFull": "Copy full content",
  "chat.tool.status.failed": "Failed",
  "chat.tool.status.done": "Done",
  "chat.tool.status.running": "In progress",
  "chat.tool.status.pending": "Not completed",
  "chat.tool.fileCount": "{{count}} files",
  "chat.tool.input": "Input",
  "chat.tool.error": "Error",
  "chat.tool.output": "Output",
  "chat.tool.images": "Images",
  "chat.tool.imageAlt": "Tool output image {{index}}",
  "chat.subagent.title": "Delegated agents",
  "chat.subagent.parallel": "{{count}} running in parallel",
  "chat.subagent.main": "Main session",
  "chat.subagent.detail": "Details",
  "chat.subagent.detailTitle": "Subagent run",
  "chat.subagent.status.running": "Running",
  "chat.subagent.status.completed": "Completed",
  "chat.subagent.status.stopped": "Stopped",
  "chat.subagent.status.failed": "Failed",
  "chat.subagent.result": "Result",
  "chat.subagent.prompt": "Task prompt",
  "chat.subagent.process": "Execution",
  "chat.subagent.taskType": "Agent type",
  "chat.subagent.model": "Model",
  "chat.subagent.agentId": "Agent ID",
  "chat.subagent.duration": "Duration",
  "chat.subagent.loadingTranscript": "Loading execution trace…",
  "chat.subagent.noTranscript": "No execution trace available",
  "chat.subagent.loadFailed": "Failed to load execution trace",
  "chat.subagent.seconds": "{{count}}s",
  "chat.subagent.minutes": "{{minutes}}m {{seconds}}s",
  "chat.toolDiff.changedFallback": "Changes",
  "chat.toolDiff.hiddenLines": "… {{count}} lines hidden",

  // ---------------------------------------------------------------------------
  // Image attachments
  // ---------------------------------------------------------------------------
  "chat.image.clipboardName": "Clipboard image",
  "chat.image.error.readNamed": "Cannot read image “{{name}}”",
  "chat.image.error.encodeFailed": "Failed to encode image",
  "chat.image.error.readFailed": "Failed to read image",
  "chat.image.error.unsupportedType":
    "Only PNG / JPEG / WebP / GIF images are supported",
  "chat.image.error.invalidDimensions":
    "Image dimensions are invalid and cannot be sent",
  "chat.image.error.canvasUnsupported":
    "Image processing is not supported in this environment",
  "chat.image.error.tooLarge":
    "Image is too large. Compress it before sending",

  // ---------------------------------------------------------------------------
  // Main process session IPC
  // ---------------------------------------------------------------------------
  "chat.session.error.invalidModelId": "Invalid model ID",
  "chat.session.error.unknownAgent": "Unknown Agent: {{agentId}}",
  "chat.session.error.projectNotFound": "Project not found",
  "chat.session.error.titleEmpty": "Session title cannot be empty",
  "chat.session.error.titleTooLong":
    "Session title cannot exceed 120 characters",
  "chat.session.error.sessionNotFound": "Session not found",
  "chat.session.error.nothingToExport":
    "This session has no content to export yet",
  "chat.session.error.cannotSetPermissionMode":
    "Workflow / issue sessions cannot change permission mode",
  "chat.session.error.issueCannotSetPermissionMode":
    "Issue sessions cannot change permission mode",
  "chat.session.error.permissionModeEmpty": "Permission mode cannot be empty",
  "chat.session.error.permissionModeInvalid": "Invalid permission mode",
  "chat.session.error.cannotSetModel":
    "Workflow / issue sessions cannot change the model",
  "chat.session.error.issueCannotSetModel":
    "Issue sessions cannot change the model",
  "chat.session.error.invalidEffortLevel": "Invalid effort level: {{value}}",
  "chat.session.error.cannotSetEffort": "Workflow / Issue sessions cannot change effort level",
  "chat.session.error.issueCannotSetEffort": "Issue sessions cannot change effort level",
  "chat.session.error.cannotSwitchWorkspace":
    "Workflow / issue sessions cannot switch workspaces",
  "chat.session.error.importHistoryFailed":
    "Failed to import previous session history before switching workspaces: {{error}}",
  "chat.session.error.runningCannotSwitchWorkspace":
    "Session is running. Stop it before switching workspaces",
  "chat.session.marker.switchedWorkspace":
    "Switched to workspace “{{name}}”. The conversation above is from the old context and is not used in the new workspace",
  "chat.session.marker.unboundWorkspace":
    "Workspace binding removed. Future conversation uses the default directory. The conversation above is from the old context and is not used in the new context",

  // ---------------------------------------------------------------------------
  // Chat store
  // ---------------------------------------------------------------------------
  "chat.store.error.runningSwitchProject":
    "Session is running. Stop it before switching projects",
  "chat.store.toast.workspaceSwitchedQueueCleared":
    "Workspace switched; queued messages were cleared",
  "chat.store.error.pinFailed": "Failed to save pin state. Please try again",
  "chat.store.error.deleteFailed":
    "Delete failed; the session remains in the list",
  "chat.store.error.noAgent":
    "No available Agent detected. Install one or choose one in Agent Settings",
  "chat.store.error.noRetrySession": "No session available to retry",
  "chat.store.error.retryWhileRunning":
    "This session is still running. Wait for this turn to finish before retrying",
  "chat.store.error.retryReplyNotFound": "Could not find the reply to retry",
  "chat.store.error.retryUserMessageNotFound":
    "Could not find the user message to retry",
  "chat.store.error.retryImagesUnreadable":
    "Images in the original message cannot be read again. Re-attach them and send again",
  // ---------------------------------------------------------------------------
  // 表情选择器
  // ---------------------------------------------------------------------------
  "chat.emoji.button": "Emoji",
  "chat.emoji.title": "Emoji",
  "chat.emoji.searchPlaceholder": "Search emoji",
  "chat.emoji.empty": "No matching emoji",
  "chat.emoji.category.smileys": "Smileys",
  "chat.emoji.category.gestures": "Gestures",
  "chat.emoji.category.symbols": "Hearts & symbols",
  "chat.emoji.category.nature": "Animals & nature",
  "chat.emoji.category.foods": "Food & drink",
  "chat.emoji.category.activity": "Activities",
  "chat.emoji.category.objects": "Objects",
  "chat.mention.button": "Mention a member",
  "chat.mention.referenceButton": "Reference content",
};
