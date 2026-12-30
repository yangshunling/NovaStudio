import type { shell as zh } from "../zh-CN/shell.ts";

/** shell namespace dictionary (Russian) */
export const shell: Record<keyof typeof zh, string> = {
  "shell.action.close": "Закрыть",
  "shell.action.refresh": "Обновить",
  "shell.action.confirmDelete": "Подтвердить удаление",
  "shell.action.copyCode": "Копировать код",
  "shell.action.copied": "Скопировано",
  "shell.action.expandOptions": "Показать варианты",
  "shell.action.dismissToast": "Закрыть уведомление",
  "shell.action.goManageWorkspaces": "Перейти к управлению рабочими областями",

  "shell.combobox.noMatch": "Нет совпадений",
  "shell.combobox.noMatchFreeText": "Нет совпадений; можно ввести своё значение",
  "shell.select.placeholder": "Выберите",
  "shell.select.empty": "Нет вариантов",
  "shell.noWorkspace.title": "Рабочих областей ещё нет",
  "shell.running": "Выполняется",
  "shell.toggle.enabled": "Включено",
  "shell.toggle.disabled": "Отключено",

  "shell.errorBoundary.title": "В интерфейсе произошла ошибка",
  "shell.errorBoundary.description":
    "Ошибка отрисовки в слое интерфейса. Сеансы и настройки хранятся в главном процессе; перезагрузите приложение для восстановления.",

  "shell.markdown.imageLoadFailed": "Не удалось загрузить изображение: {{target}}",
  "shell.markdown.copyFailed": "Не удалось скопировать. Выделите код и скопируйте вручную.",

  "shell.commandPalette.ariaLabel": "Палитра команд",
  "shell.commandPalette.searchLabel": "Поиск команд или страниц",
  "shell.commandPalette.searchPlaceholder": "Поиск страниц или действий…",
  "shell.commandPalette.listLabel": "Список команд",
  "shell.commandPalette.empty": "Нет подходящих страниц или действий",
  "shell.commandPalette.newSession.label": "Новый сеанс",
  "shell.commandPalette.newSession.hint":
    "Вернуться на страницу чата и установить фокус в поле ввода",
  "shell.commandPalette.openSettings.label": "Открыть настройки",
  "shell.commandPalette.openSettings.hint":
    "Общие / Оформление / О программе и обновления",
  "shell.commandPalette.nav.chat.label": "Сеансы",
  "shell.commandPalette.nav.chat.hint": "Диалоги и история сеансов",
  "shell.commandPalette.nav.todos.label": "Задачи",
  "shell.commandPalette.nav.todos.hint": "Список задач и еженедельные отчёты",
  "shell.commandPalette.nav.workspaces.label": "Рабочая область",
  "shell.commandPalette.nav.workspaces.hint": "Файлы, Git и терминал",
  "shell.commandPalette.nav.workflow.label": "Рабочие процессы",
  "shell.commandPalette.nav.workflow.hint": "Холст и история запусков",
  "shell.commandPalette.nav.triggers.label": "Триггеры",
  "shell.commandPalette.nav.triggers.hint": "Расписания и привязка событий",
  "shell.commandPalette.nav.issues.label": "Issues",
  "shell.commandPalette.nav.issues.hint": "Доска и история выполнения",
  "shell.commandPalette.nav.employees.label": "Цифровые сотрудники",
  "shell.commandPalette.nav.employees.hint":
    "Персона, навыки и привязки возможностей",
  "shell.commandPalette.nav.mcp.label": "MCP",
  "shell.commandPalette.nav.mcp.hint": "Импорт и управление определениями сервисов MCP",
  "shell.commandPalette.nav.skills.label": "SKILL",
  "shell.commandPalette.nav.skills.hint": "Управление файлами навыков",
  "shell.commandPalette.nav.prompts.label": "Промпты",
  "shell.commandPalette.nav.prompts.hint": "Библиотека сохранённых промптов",
  "shell.commandPalette.nav.knowledge.label": "База знаний",
  "shell.commandPalette.nav.knowledge.hint": "Документы и полнотекстовый поиск",
  "shell.commandPalette.nav.agents.label": "Настройки агента",
  "shell.commandPalette.nav.agents.hint": "Модели и параметры запуска",
  "shell.commandPalette.nav.usage.label": "Статистика использования",
  "shell.commandPalette.nav.usage.hint": "Токены и структура затрат",

  "shell.utils.untitled": "Без названия",
  "shell.utils.justNow": "Только что",
  "shell.utils.minutesAgo": "{{count}} мин назад",
  "shell.utils.hoursAgo": "{{count}} ч назад",
  "shell.utils.daysAgo": "{{count}} дн. назад",
  "shell.utils.truncated":
    "{{text}}\n\n… (всего символов: {{count}}, обрезано)",
  "shell.errors.unknown": "Произошла неизвестная ошибка",

  "shell.unsavedGuard.summaryMany":
    "{{count}} мест, включая {{shown}}, содержат несохранённые изменения. При уходе эти правки будут потеряны.",
  "shell.unsavedGuard.summaryOne":
    "{{shown}} содержит несохранённые изменения. При уходе эти правки будут потеряны.",
  "shell.unsavedGuard.currentContent": "Текущие правки",
  "shell.unsavedGuard.title": "Несохранённые изменения",
  "shell.unsavedGuard.confirm": "Отменить и выйти",
  "shell.unsavedGuard.cancel": "Продолжить редактирование",
  "shell.unsavedGuard.saveFailed": "Не удалось сохранить",

  "shell.terminal.defaultName": "Терминал",
  "shell.updater.available":
    "Доступна новая версия v{{version}}. Скачайте её в разделе «Настройки → О программе и обновления».",

  "shell.skin.obsidian.name": "Nova · Обсидиан",
  "shell.skin.obsidian.description":
    "Чисто чёрный OLED, нейтральный графит, синий акцент",
  "shell.skin.obsidian-dark.name": "Nova · Тёмный обсидиан",
  "shell.skin.obsidian-dark.description":
    "Нейтральный графитовый чёрный, матовые задымлённые поверхности, кобальтовый синий",
  "shell.skin.daylight-crystal.name": "Nova · Дневной кристалл",
  "shell.skin.daylight-crystal.description":
    "Холодный сланцево-светлый фон, кобальтовый синий, слоистые мягкие тени",
  "shell.skin.warm-alabaster.name": "Nova · Тёплый алебастр",
  "shell.skin.warm-alabaster.description":
    "Тёплая белая бумага, терракотовый красный, мягкий галерейный свет",

  "shell.fontPreset.system": "Системный по умолчанию",
  "shell.fontPreset.yahei": "Microsoft YaHei",
  "shell.fontPreset.mono": "Моноширинный",
  "shell.fontPreset.sourceHan": "Source Han Sans",
  "shell.fontPreset.simsun": "SimSun",
  "shell.fontPreset.kaiti": "KaiTi",

  "shell.main.contextMenu.copy": "Копировать",
  "shell.main.contextMenu.cut": "Вырезать",
  "shell.main.contextMenu.paste": "Вставить",
  "shell.main.contextMenu.selectAll": "Выделить все",
  "shell.main.trigger.titleRequired": "Необходимо указать название триггера",
  "shell.main.ipc.windowClosedDeny":
    "Окно Nova закрыто, поэтому подтвердить разрешение инструмента не удалось. Вызов инструмента был автоматически отклонён.",
  "shell.main.updater.devDisabled":
    "Проверка обновлений отключена в режиме разработки; она работает в упакованной установке.",
  "shell.main.db.notInitialized": "База данных не инициализирована",
  "shell.main.db.schemaTooNew":
    "Версия схемы базы данных {{version}} новее поддерживаемой версии {{supported}}. Обновите Nova Studio и попробуйте снова.",
  "shell.main.db.unnamedSkill": "Навык без названия",
  "shell.main.db.unnamedMcp": "MCP без названия",
  "shell.main.db.newSessionTitle": "Новый сеанс",
  "shell.main.db.defaultNodeName": "Узел {{index}}",
  "shell.main.attachments.unsupportedImageType":
    "Неподдерживаемый тип изображения: {{mediaType}}",
  "shell.main.attachments.emptyImage": "Содержимое изображения пусто",
  "shell.main.ids.invalid": "Недопустимый ID {{label}}: {{id}}",
  "shell.main.ids.label.session": "сеанс",
  "shell.main.session.unknownAgent": "Неизвестный агент: {{agentId}}",
  "shell.main.session.titlePurpose": "Создание названия сеанса",
  "shell.main.lifecycle.stepTimeout": "Превышено {{ms}} мс",

  "shell.transcript.untitledSession": "Сеанс без названия",
  "shell.transcript.unknownEmployee": "Неизвестный сотрудник",
  "shell.transcript.meta.sessionId": "- ID сеанса: `{{id}}`",
  "shell.transcript.meta.createdAt": "- Создан: {{time}}",
  "shell.transcript.meta.updatedAt": "- Последнее обновление: {{time}}",
  "shell.transcript.meta.cwd": "- Рабочий каталог: `{{path}}`",
  "shell.transcript.meta.agent": "- Агент: {{name}}",
  "shell.transcript.meta.employee": "- Цифровой сотрудник: {{name}}",
  "shell.transcript.meta.messageCount": "- Сообщений: {{count}}",
  "shell.transcript.headerNote":
    "> Экспортировано из Nova Studio, включая полный диалог, рассуждения и вызовы инструментов.",
  "shell.transcript.emptyMessages":
    "_В этом сеансе пока нет сообщений для экспорта._",
  "shell.transcript.defaultFileName": "Экспорт сеанса",
  "shell.transcript.role.user": "Пользователь",
  "shell.transcript.role.system": "Система",
  "shell.transcript.role.assistant": "Ассистент",
  "shell.transcript.role.assistantNamed": "Ассистент · {{name}}",
  "shell.transcript.thinkingSummary": "Рассуждения",
  "shell.transcript.eventError": "> **Ошибка**: {{message}}",
  "shell.transcript.eventWarning": "> **Предупреждение**: {{message}}",
  "shell.transcript.usage":
    "> Использование: ввод {{input}} / вывод {{output}} токенов{{cost}}",
  "shell.transcript.imagesAttached":
    "> Прикреплено изображений: {{count}} (не включены в экспорт).",
  "shell.transcript.noExportableContent":
    "_(В этом сообщении нет содержимого для экспорта)_",
  "shell.transcript.reference.kind.file": "файл",
  "shell.transcript.reference.kind.session": "сеанс",
  "shell.transcript.reference.kind.tool": "инструмент",
  "shell.transcript.reference.kind.skill": "навык",
  "shell.transcript.reference.kind.knowledge": "база знаний",
  "shell.transcript.reference": "> Ссылка — {{kind}}: {{name}}",
  "shell.transcript.toolCall": "**Вызов инструмента · `{{name}}`**",
  "shell.transcript.toolTarget": "Цель: `{{target}}`",
  "shell.transcript.toolResult": "**Результат инструмента · `{{name}}`**{{failed}}",
  "shell.transcript.toolFailed": " (ошибка)",
  "shell.transcript.toolImages":
    "> Инструмент вернул изображений: {{count}} (не включены в экспорт).",
  "shell.transcript.truncated":
    "{{text}}\n… (Слишком длинный текст, обрезано; исходно символов: {{count}})",
  "shell.main.windowNotReady": "Окно не готово",
};
