import type { chat as zh } from "../zh-CN/chat.ts";

/** chat namespace dictionary (Russian) */
export const chat: Record<keyof typeof zh, string> = {
  // ---------------------------------------------------------------------------
  // Common
  // ---------------------------------------------------------------------------
  "chat.common.imagePlaceholder": "[Изображение]",
  "chat.common.imageAlt": "Изображение",
  "chat.common.listSeparator": ", ",
  "chat.settings.saveFailed": "Не удалось сохранить настройки",

  // ---------------------------------------------------------------------------
  // Weekdays / dates
  // ---------------------------------------------------------------------------
  "chat.weekday.0": "Вс",
  "chat.weekday.1": "Пн",
  "chat.weekday.2": "Вт",
  "chat.weekday.3": "Ср",
  "chat.weekday.4": "Чт",
  "chat.weekday.5": "Пт",
  "chat.weekday.6": "Сб",

  // ---------------------------------------------------------------------------
  // Agent selector
  // ---------------------------------------------------------------------------
  "chat.agentSelector.ready": "Готов",
  "chat.agentSelector.notDetected": "Не обнаружен",
  "chat.agentSelector.detecting": "Обнаружение…",
  "chat.agentSelector.selectAgent": "Выбрать агента",
  "chat.agentSelector.lockedTitle":
    "Сеанс уже начат, поэтому агента нельзя изменить",
  "chat.agentSelector.chooseTitle": "Выберите агента для этого сеанса",
  "chat.agentSelector.menuHint": "Выберите агента для нового сеанса",
  "chat.agentSelector.empty": "Доступные агенты не обнаружены",
  "chat.agentSelector.notInstalled": "Не установлен",
  "chat.agentNotInstalled.title": "Agent CLI не обнаружен",
  "chat.agentNotInstalled.desc": "Командная строка агента не установлена или не обнаружена. Установите её перед отправкой сообщений.",
  "chat.agentNotInstalled.action": "Установить",
  "chat.agentSelector.configHint":
    "Модель, разрешения и другие параметры запуска наследуются из настроек агента",

  // ---------------------------------------------------------------------------
  // Message list
  // ---------------------------------------------------------------------------
  "chat.messages.loadingEarlier": "Загрузка предыдущих сообщений…",
  "chat.messages.loadEarlierFailed": "Не удалось загрузить, нажмите для повтора",
  "chat.messages.loadEarlier": "Загрузить предыдущие сообщения",
  "chat.messages.followDefaultModel": "Использовать модель по умолчанию",
  "chat.messages.historyRestoring": "Восстановление истории…",
  "chat.messages.historyLoadFailed": "Не удалось загрузить историю",
  "chat.messages.emptyMessage": "(Пустое сообщение)",
  "chat.messages.creatingSession": "Создание сеанса и отправка…",
  "chat.messages.editTitle": "Вернуть в поле ввода для редактирования",
  "chat.messages.editAria": "Редактировать это сообщение",
  "chat.messages.edit": "Редактировать",
  "chat.messages.copyMessageTitle": "Скопировать это сообщение",
  "chat.messages.copyAnswerTitle": "Скопировать весь ответ",
  "chat.messages.regenerateRunning":
    "Текущий сеанс выполняется; повторите генерацию после его завершения",
  "chat.messages.regenerateTitle": "Сгенерировать этот ответ заново",
  "chat.messages.regenerate": "Сгенерировать заново",
  "chat.messages.copyFailedManual": "Не удалось скопировать, выделите текст вручную",
  "chat.messages.copied": "Скопировано",
  "chat.messages.copy": "Копировать",
  "chat.messages.running": "Выполняется",
  "chat.messages.expandAnswer": "Развернуть полный ответ (символов: {{count}})",
  "chat.messages.collapseAnswer": "Свернуть ответ",
  "chat.messages.errorCopied": "Текст ошибки скопирован",
  "chat.messages.copyFailed": "Не удалось скопировать",
  "chat.messages.retryTurn": "Повторить этот раунд",
  "chat.messages.copyError": "Скопировать текст ошибки",

  // ---------------------------------------------------------------------------
  // Empty conversation starters
  // ---------------------------------------------------------------------------
  "chat.empty.suggestion.workspace.label": "Изучить эту рабочую область",
  "chat.empty.suggestion.workspace.description":
    "Посмотреть структуру каталогов и основные модули",
  "chat.empty.suggestion.workspace.prompt":
    "Просмотрите текущую рабочую область и опишите структуру проекта и основные модули.",
  "chat.empty.suggestion.requirement.label": "Декомпозировать требование",
  "chat.empty.suggestion.requirement.description":
    "Разбить требование на выполнимые задачи",
  "chat.empty.suggestion.requirement.prompt":
    "У меня есть требование. Помогите разбить его на выполнимые задачи разработки.",
  "chat.empty.suggestion.weekly.label": "Написать еженедельный отчёт",
  "chat.empty.suggestion.weekly.description":
    "Обобщить последние коммиты и изменения",
  "chat.empty.suggestion.weekly.prompt":
    "На основе моей недавней работы помогите написать еженедельный отчёт за эту неделю.",
  "chat.empty.suggestion.troubleshoot.label": "Разобраться в проблеме",
  "chat.empty.suggestion.troubleshoot.description":
    "Найти причину по логам и ошибкам",
  "chat.empty.suggestion.troubleshoot.prompt":
    "Помогите разобраться в проблеме. Сначала задайте мне несколько ключевых вопросов.",
  "chat.empty.title": "Начните с задачи",
  "chat.empty.subtitleProject":
    "Начните работу в «{{name}}». Опишите задачу; агент будет работать в этом каталоге, когда потребуется чтение или запись файлов.",
  "chat.empty.subtitleNoProject":
    "Опишите задачу; привяжите рабочую область рядом с полем ввода, чтобы агент мог читать и записывать локальные файлы.",
  "chat.empty.noWorkspace": "Рабочая область не привязана",
  "chat.empty.shortcutHint":
    "Enter — отправить · Shift + Enter — новая строка · @ — сослаться на контент",
  "chat.empty.shortcutHintGroup":
    "Enter — отправить · Shift + Enter — новая строка · @ — назначить участника · # — сослаться на контент",

  // ---------------------------------------------------------------------------
  // Center tabs
  // ---------------------------------------------------------------------------
  "chat.tabs.terminalName": "Терминал {{index}}",
  "chat.tabs.closeTerminalTitleSingle": "Закрыть этот терминал?",
  "chat.tabs.closeTerminalTitleMany": "Закрыть эти терминалы ({{count}})?",
  "chat.tabs.closeTerminalMessage":
    "Выполняющиеся команды будут завершены, а несохранённые взаимодействия нельзя будет восстановить.",
  "chat.tabs.closeTerminalConfirm": "Закрыть терминал",
  "chat.tabs.chat": "Чат",
  "chat.tabs.unsaved": "Не сохранено",
  "chat.tabs.unsavedTitle": "Есть несохранённые изменения",
  "chat.tabs.closeTabNamed": "Закрыть {{name}}",
  "chat.tabs.renameTerminal": "Переименовать терминал",
  "chat.tabs.exited": "Завершён",
  "chat.tabs.running": "Выполняется",
  "chat.tabs.exitedTooltip": "Терминал завершён ({{code}})",
  "chat.tabs.runningTooltip": "Терминал выполняется",
  "chat.tabs.newTerminal": "Новый терминал",
  "chat.tabs.close": "Закрыть",
  "chat.tabs.closeOthers": "Закрыть другие",
  "chat.tabs.closeLeft": "Закрыть слева",
  "chat.tabs.closeRight": "Закрыть справа",
  "chat.tabs.closeAll": "Закрыть все",

  // ---------------------------------------------------------------------------
  // Composer
  // ---------------------------------------------------------------------------
  "chat.composer.images.maxCount":
    "Достигнут предел в {{max}} изображений на сообщение. Удалите часть изображений и повторите попытку",
  "chat.composer.images.countTrimmed":
    "Сообщение может содержать не более {{max}} изображений; ещё {{skipped}} не были прикреплены",
  "chat.composer.images.totalSizeExceeded":
    "Общий размер изображений превышает 20 МБ; часть изображений не была прикреплена. Сожмите их или отправляйте частями",
  "chat.composer.images.processingWait":
    "Изображения всё ещё обрабатываются. Дождитесь завершения перед отправкой",
  "chat.composer.images.processing": "Обработка изображений…",
  "chat.composer.dropPathUnavailable":
    "Не удалось прочитать путь к файлу. Привяжите рабочую область перед перетаскиванием",
  "chat.composer.shortcut.send": "Отправить сообщение",
  "chat.composer.shortcut.newline": "Новая строка",
  "chat.composer.shortcut.pasteImage": "Вставить изображение",
  "chat.composer.shortcut.reference": "Сослаться на файл / навык / базу знаний",
  "chat.composer.shortcut.dragFile": "Перетащить файл",
  "chat.composer.shortcut.addFileReference": "Добавить как ссылку на файл",
  "chat.composer.shortcut.history": "Просмотреть отправленные сообщения",
  "chat.composer.shortcut.stopWhenEmpty": "Остановить раунд при пустом вводе",
  "chat.composer.shortcut.allowPermission": "Разрешить доступ инструмента",
  "chat.composer.shortcut.denyPermission": "Запретить доступ инструмента",
  "chat.composer.shortcut.commandPalette": "Открыть палитру команд",
  "chat.composer.placeholder": "Опишите задачу",
  "chat.composer.unsavedDraftLabel": "Неотправленный черновик в поле ввода",
  "chat.composer.showWorkspaceFiles": "Показать файлы рабочей области",
  "chat.composer.dropHint": "Отпустите, чтобы добавить изображения или файлы",
  "chat.composer.queue.title": "Очередь",
  "chat.composer.queue.stopping": "Остановка текущего раунда…",
  "chat.composer.queue.autoSendAfterTurn": "Будет отправлено автоматически после этого раунда",
  "chat.composer.queue.paused": "Приостановлено",
  "chat.composer.queue.sendNextTitle": "Отправить следующее сообщение из очереди сейчас",
  "chat.composer.queue.resume": "Возобновить отправку",
  "chat.composer.queue.remove": "Удалить из очереди",
  "chat.composer.removeReferenceAria": "Удалить ссылку {{name}}",
  "chat.composer.pendingImageAlt": "Изображение к отправке",
  "chat.composer.removeImage": "Удалить изображение",
  "chat.composer.inputAria": "Поле ввода сообщения",
  "chat.composer.shortcutsTitle": "Горячие клавиши ввода",
  "chat.composer.shortcutsHeading": "Горячие клавиши",
  "chat.composer.send.imagesProcessing": "Изображения обрабатываются…",
  "chat.composer.send.stopping":
    "Текущий раунд останавливается; сообщение будет поставлено в очередь",
  "chat.composer.send.queueHint":
    "Добавить в очередь и отправить автоматически после этого раунда",
  "chat.composer.send.send": "Отправить",
  "chat.composer.send.queueAria": "Поставить сообщение в очередь",
  "chat.composer.send.sendAria": "Отправить сообщение",
  "chat.composer.send.queue": "В очередь",
  "chat.composer.stop.waitingPrevious": "Ожидание завершения предыдущего раунда",
  "chat.composer.stop.title": "Остановить этот раунд (сообщения в очереди будут приостановлены)",
  "chat.composer.stop.aria": "Остановить выполнение",
  "chat.composer.stop.stopping": "Остановка…",
  "chat.composer.stop.stop": "Остановить",

  // ---------------------------------------------------------------------------
  // Scroll
  // ---------------------------------------------------------------------------
  "chat.scroll.toBottom": "Вниз",

  // ---------------------------------------------------------------------------
  // Context gauge
  // ---------------------------------------------------------------------------
  "chat.context.ariaValue":
    "Использование контекста {{percent}}% ({{used}} / {{max}} токенов)",
  "chat.context.ariaLabel": "Использование окна контекста",
  "chat.context.title": "Контекст: {{used}} / {{max}} токенов ({{percent}}%)",
  "chat.context.startNewSession": "Предложить начать новый сеанс",
  "chat.context.window": "Окно контекста",
  "chat.context.turn": "Этот раунд",
  "chat.context.inputValue": "Ввод: {{tokens}}",
  "chat.context.cacheValue": "Кэш: {{tokens}}",
  "chat.context.sessionTotal": "Итого за сеанс",
  "chat.context.sessionTotalValue": "{{tokens}} токенов · раундов: {{turns}}",
  "chat.context.cost": "Стоимость",

  // ---------------------------------------------------------------------------
  // Digital employee selector
  // ---------------------------------------------------------------------------
  "chat.employee.fallbackRole": "Цифровой сотрудник",
  "chat.employee.loading": "Участник",
  "chat.employee.removed": "Участник удалён",
  "chat.selector.runningSwitchHint":
    "Текущий раунд выполняется; изменения вступят в силу со следующего раунда",
  "chat.selector.navHint": "↑↓ — выбор",

  // ---------------------------------------------------------------------------
  // @ / # mention popup
  // ---------------------------------------------------------------------------
  "chat.mention.category.file.label": "Файлы",
  "chat.mention.category.file.description":
    "Файлы в рабочей области или выбор с этого компьютера",
  "chat.mention.category.session.label": "Сеансы",
  "chat.mention.category.session.description":
    "Сослаться на полный диалог другого сеанса",
  "chat.mention.category.tool.label": "Инструменты",
  "chat.mention.category.tool.description": "Подключённые сервисы MCP",
  "chat.mention.category.skill.label": "Навыки",
  "chat.mention.category.skill.description": "Установленные навыки",
  "chat.mention.category.prompt.label": "Промпты",
  "chat.mention.category.prompt.description": "Многоразовые шаблоны промптов",
  "chat.mention.category.knowledge.label": "База знаний",
  "chat.mention.category.knowledge.description": "Документы локальной базы знаний",
  "chat.mention.session.dateTime": "{{month}}/{{day}} {{time}}",
  "chat.mention.session.detail": "Сообщений: {{count}} · {{time}}",
  "chat.mention.defaultAliasAssistant": "ассистент",
  "chat.mention.defaultAliasDefault": "по умолчанию",
  "chat.mention.action.pickExternalFiles": "Сослаться на внешние файлы",
  "chat.mention.action.pickExternalFilesDetail":
    "Выбрать с этого компьютера; поддерживается множественный выбор",
  "chat.mention.untitledSession": "Сеанс без названия",
  "chat.mention.mcpFallbackDetail": "Сервис MCP",
  "chat.mention.prompt.useMcp": "Используйте инструменты сервиса MCP «{{name}}».",
  "chat.mention.prompt.useSkill": "Используйте навык «{{name}}».",
  "chat.mention.prompt.useKnowledge":
    "Обратитесь к базе знаний «{{name}}» (каталог: {{path}}).",
  "chat.mention.prompt.useSession":
    "Прочитайте исходный файл стенограммы (JSONL) другого сеанса и используйте его как контекст для этого диалога: @{{path}}",
  "chat.mention.knowledgeDetail": "Файлов: {{count}} · {{path}}",
  "chat.mention.empty.employeeFiltered": "Подходящих цифровых сотрудников нет",
  "chat.mention.empty.categoryFiltered": "Подходящих типов ссылок нет",
  "chat.mention.empty.categoryItemFiltered": "Нет подходящих элементов: {{label}}",
  "chat.mention.empty.fileLoadFailed": "Не удалось загрузить список файлов: {{error}}",
  "chat.mention.empty.noFiles": "В рабочей области нет файлов для ссылки",
  "chat.mention.empty.bindWorkspace":
    "Привяжите рабочую область, чтобы ссылаться на файлы",
  "chat.mention.empty.noSessions": "Нет других сеансов для ссылки",
  "chat.mention.empty.noMcp": "Сервисы MCP ещё не подключены",
  "chat.mention.empty.noSkills": "Установленных доступных навыков пока нет",
  "chat.mention.empty.noPrompts": "Библиотека промптов пуста",
  "chat.mention.empty.noKnowledge": "Базы знаний ещё не созданы",
  "chat.mention.header.chooseCategory": "Выберите тип ссылки",
  "chat.mention.header.chooseEntry": "Выберите элемент ссылки",
  "chat.mention.error.sessionFileNotFound":
    "Не удалось найти исходный файл стенограммы для этого сеанса. Возможно, он ещё не начался или был удалён",
  "chat.mention.backTitle": "Назад на один уровень",
  "chat.mention.loading": "Загрузка...",

  // ---------------------------------------------------------------------------
  // Model selector
  // ---------------------------------------------------------------------------
  "chat.model.error.loadAgentConfigFailed": "Не удалось прочитать настройки агента",
  "chat.model.followDefault": "Как у агента по умолчанию",
  "chat.model.defaultLabel": "Модель по умолчанию",
  "chat.model.sessionTitle":
    "Модель сеанса: {{value}} (не записывается обратно в settings.json)",
  "chat.model.followDefaultTitle": "Использовать модель агента по умолчанию",
  "chat.model.followDefaultTitleWithName":
    "Использовать модель агента по умолчанию: {{name}}",
  "chat.model.sessionMenuHeader": "Модель для этого сеанса",
  "chat.model.listHeader": "Модель",
  "chat.effort.panelHeader": "Усилие",
  "chat.model.error.listFailed": "Не удалось получить список моделей: {{error}}",
  "chat.model.loadingList": "Получение списка моделей…",
  "chat.model.currentNotInList":
    "Сейчас используется: {{value}} (нет в списке доступных)",
  "chat.model.noModels": "Текущая конечная точка не вернула список моделей",
  "chat.model.modelIdPlaceholder": "ID модели",
  "chat.model.useCustom": "Использовать другой ID модели…",

  // ---------------------------------------------------------------------------
  // Tool permissions
  // ---------------------------------------------------------------------------
  "chat.permissionPrompt.inputTruncated": "… (обрезано)",
  "chat.permissionPrompt.title": "Требуется разрешение",
  "chat.permissionPrompt.morePending": "ещё {{count}}",
  "chat.permissionPrompt.hideInput": "Скрыть ввод",
  "chat.permissionPrompt.showInput": "Показать ввод",
  "chat.permissionPrompt.denyTitle":
    "Отклонить этот вызов инструмента (Ctrl+Backspace)",
  "chat.permissionPrompt.deny": "Отклонить",
  "chat.permissionPrompt.allowTitle":
    "Разрешить этот вызов инструмента (Ctrl+Enter)",
  "chat.permissionPrompt.retryAllow": "Повторить разрешение",
  "chat.permissionPrompt.allow": "Разрешить",
  "chat.permissionPrompt.deliveryError":
    "Ответ о разрешении не доставлен: {{error}}. Запрос всё ещё активен; нажмите кнопку, чтобы повторить.",
  "chat.permissionPrompt.error.notDelivered":
    "Ответ о разрешении не доставлен: {{message}}. Повторите попытку",
  "chat.permissionPrompt.denyMessage":
    "Пользователь отклонил этот вызов инструмента в Nova",
  "chat.permissionPrompt.error.notAccepted":
    "Главный процесс не принял этот ответ о разрешении",
  "chat.permissionPrompt.askTitle": "Вопрос к вам",
  "chat.permissionPrompt.askMultiSelect": "Выберите один или несколько вариантов",
  "chat.permissionPrompt.askCustom": "Другое (введите свой вариант)",
  "chat.permissionPrompt.askCustomPlaceholder": "Введите ответ…",
  "chat.permissionPrompt.askSubmit": "Отправить ответ",
  "chat.permissionPrompt.askSkip": "Пропустить",
  "chat.permissionPrompt.askProgress": "Вопрос {{current}} из {{total}}",
  "chat.permissionPrompt.askAnswered": "Отвечено {{index}}",
  "chat.permissionPrompt.askUnanswered": "(без ответа)",
  "chat.permissionPrompt.askNext": "Далее",
  "chat.permissionPrompt.askSkipTitle":
    "Пропустить вопрос; модели будет сообщено, что ответ не получен",

  // ---------------------------------------------------------------------------
  // Permission modes
  // ---------------------------------------------------------------------------
  "chat.permission.default.description":
    "Автоматически разрешать операции только на чтение; спрашивать перед записью",
  "chat.permission.auto.description":
    "Автоматически оценивать риск; для высокорисковых действий всё равно спрашивать",
  "chat.permission.acceptEdits.description":
    "Автоматически принимать правки файлов; обо всём остальном спрашивать",
  "chat.permission.plan.description":
    "Планирование только на чтение; не изменять файлы",
  "chat.permission.dontAsk.description":
    "Никогда не спрашивать; отклонять всё неавторизованное",
  "chat.permission.bypassPermissions.description":
    "Пропускать все проверки; использовать только в доверенных средах",
  "chat.permission.customDescription": "Пользовательский режим",
  "chat.permission.default.label": "По умолчанию",
  "chat.permission.auto.label": "Авто",
  "chat.permission.acceptEdits.label": "Принимать правки",
  "chat.permission.plan.label": "План",
  "chat.permission.dontAsk.label": "Не спрашивать",
  "chat.permission.bypassPermissions.label": "Пропускать все проверки",
  "chat.permission.customLabel": "Пользовательский режим",
  "chat.permission.bypassConfirmTitle": "Переключиться в режим «Пропускать все проверки»?",
  "chat.permission.bypassConfirmMessage": "В этом режиме вызовы инструментов не запрашивают подтверждение: агент может напрямую изменять файлы и выполнять команды. Используйте только в доверенной среде.",
  "chat.permission.bypassConfirmLabel": "Всё равно переключить",
  "chat.permission.runningSwitchHint":
    "Текущий раунд выполняется; изменения разрешений вступят в силу со следующего раунда",
  "chat.permission.currentTitle":
    "Текущее разрешение: {{label}} · {{description}}",
  "chat.effort.default.label": "По умолчанию",
  "chat.effort.default.description": "Следовать уровню усилия из настроек Agent",
  "chat.effort.low.label": "Низкое",
  "chat.effort.low.description": "Быстрый ответ для простых задач",
  "chat.effort.medium.label": "Среднее",
  "chat.effort.medium.description": "Баланс скорости и глубины",
  "chat.effort.high.label": "Высокое",
  "chat.effort.high.description": "Более глубокие рассуждения для сложных задач",
  "chat.effort.xhigh.label": "Очень высокое",
  "chat.effort.xhigh.description": "Ещё глубже, медленнее",
  "chat.effort.max.label": "Максимум",
  "chat.effort.max.description": "Максимальное усилие, самый медленный",
  "chat.effort.customDescription": "Пользовательский уровень",
  "chat.permission.sessionModeHeader": "Режим разрешений для этого сеанса",
  "chat.permission.newSessionModeHeader":
    "Режим разрешений для новых сеансов (также применяется к будущим новым сеансам)",

  // ---------------------------------------------------------------------------
  // Workspace binding
  // ---------------------------------------------------------------------------
  "chat.project.titleWithCwd":
    "Рабочий каталог: {{cwd}} (переключение сбрасывает контекст ИИ)",
  "chat.project.titleNoProject":
    "Выберите рабочую область для этого сеанса (необязательно)",
  "chat.project.placeholder": "Выберите рабочую область",
  "chat.workspace.emptyHint":
    "Рабочих областей ещё нет. Сначала зарегистрируйте локальный каталог на странице «Рабочие области».",
  "chat.workspace.defaultName": "Без рабочей области",
  "chat.workspace.defaultDetail": "Запуск в каталоге по умолчанию",
  "chat.workspace.manage": "Управление рабочими областями…",
  "chat.workspace.manageDetail": "Добавить / удалить рабочие области",
  "chat.workspace.header": "Выберите рабочую область",
  "chat.workspace.searchPlaceholder": "Поиск рабочих областей",
  "chat.workspace.noMatches": "Подходящих рабочих областей нет",

  // ---------------------------------------------------------------------------
  // Question navigation
  // ---------------------------------------------------------------------------
  "chat.questionNav.ariaLabel": "Навигация по вопросам",
  "chat.questionNav.backToStart": "К началу диалога",
  "chat.questionNav.questionTitle": "Вопрос {{index}}",
  "chat.questionNav.jumpToQuestion": "Перейти к вопросу {{index}}",
  "chat.questionNav.scrollToLatest": "Прокрутить к последнему сообщению",

  // ---------------------------------------------------------------------------
  // Session list
  // ---------------------------------------------------------------------------
  "chat.session.date.withYear": "{{month}}/{{day}}/{{year}}",
  "chat.session.date.withoutYear": "{{month}}/{{day}}",
  "chat.session.defaultTitle": "Новый сеанс",
  "chat.session.group.pinned": "Закреплённые",
  "chat.session.group.today": "Сегодня",
  "chat.session.group.yesterday": "Вчера",
  "chat.session.group.week": "На этой неделе",
  "chat.session.group.earlier": "Ранее",
  "chat.session.discardDraftTitle": "Отменить неотправленный черновик?",
  "chat.session.discardDraftMessage":
    "При запуске нового сеанса текст, изображения и ссылки в поле ввода будут очищены.",
  "chat.session.discardDraftConfirm": "Отменить и создать",
  "chat.session.batchDeleteTitle": "Удалить сеансы ({{count}})?",
  "chat.session.deleteIrreversible": "Это действие нельзя отменить.",
  "chat.session.delete": "Удалить",
  "chat.session.batchDeleted": "Удалено сеансов: {{count}}",
  "chat.session.batchDeleteFailed":
    "Не удалось удалить сеансы ({{count}}). Повторите попытку",
  "chat.session.exported": "Сеанс экспортирован в {{path}}",
  "chat.session.selectedCount": "Выбрано {{selected}} из {{total}}",
  "chat.session.title": "Сеансы",
  "chat.session.deselectAll": "Снять выделение со всех",
  "chat.session.selectAll": "Выбрать все",
  "chat.session.deleting": "Удаление",
  "chat.session.deleteSelected": "Удалить выбранные сеансы ({{count}})",
  "chat.session.exitSelection": "Выйти из режима выбора",
  "chat.session.newSession": "Новый сеанс",
  "chat.session.loadFailed": "Не удалось загрузить список сеансов",
  "chat.session.emptyTitle": "Сеансов пока нет",
  "chat.session.emptyDescription":
    "Введите сообщение справа, чтобы начать. Чтобы читать или записывать локальные файлы, выберите рабочую область рядом с полем ввода.",
  "chat.session.searchPlaceholder": "Поиск по названиям сеансов",
  "chat.session.noMatchesTitle": "Подходящих сеансов нет",
  "chat.session.noMatchesDescription":
    "Ни одно название сеанса не содержит «{{query}}».",
  "chat.session.clearSearch": "Очистить поиск",
  "chat.session.expandGroup": "Развернуть {{label}}",
  "chat.session.collapseGroup": "Свернуть {{label}}",
  "chat.session.pendingPermissionBadge": "Ожидают разрешения: {{count}}",
  "chat.session.runningBadge": "Выполняется: {{count}}",
  "chat.session.deleteTitle": "Удалить сеанс «{{title}}»?",
  "chat.session.renameInputAria": "Название сеанса",
  "chat.session.confirmRenameAria": "Подтвердить переименование",
  "chat.session.messageCount": "Сообщений: {{count}}",
  "chat.session.waitingPermission": "Ожидает разрешения",
  "chat.session.runningLabel": "Выполняется",
  "chat.session.running": "Выполняется",
  "chat.session.queuedCount": "В очереди: {{count}}",
  "chat.session.unpin": "Открепить",
  "chat.session.pin": "Закрепить",
  "chat.session.rename": "Переименовать",
  "chat.session.share": "Экспортировать сеанс",
  "chat.session.multiSelect": "Множественный выбор",
  "chat.session.deleteSession": "Удалить сеанс",
  "chat.session.loadingAria": "Загрузка списка сеансов",
  "chat.session.showMore": "Показать ещё (осталось {{count}})",

  // ---------------------------------------------------------------------------
  // Thinking / tool cards
  // ---------------------------------------------------------------------------
  "chat.thinking.title": "Процесс рассуждения",
  "chat.process.title": "Анализ процесса",
  "chat.process.running": "Анализ",
  "chat.thinking.running": "Размышляет",
  "chat.tool.collapse": "Свернуть",
  "chat.tool.expandAll": "Развернуть все",
  "chat.tool.copiedFull": "Полное содержимое скопировано",
  "chat.tool.copyFull": "Скопировать полное содержимое",
  "chat.tool.status.failed": "Ошибка",
  "chat.tool.status.done": "Готово",
  "chat.tool.status.running": "Выполняется",
  "chat.tool.status.pending": "Не завершено",
  "chat.tool.fileCount": "Файлов: {{count}}",
  "chat.tool.input": "Ввод",
  "chat.tool.error": "Ошибка",
  "chat.tool.output": "Вывод",
  "chat.tool.images": "Изображения",
  "chat.tool.imageAlt": "Изображение результата инструмента {{index}}",
  "chat.subagent.title": "Делегированные агенты",
  "chat.subagent.parallel": "{{count}} параллельно",
  "chat.subagent.main": "Основная сессия",
  "chat.subagent.detail": "Подробнее",
  "chat.subagent.detailTitle": "Ход субагента",
  "chat.subagent.status.running": "Выполняется",
  "chat.subagent.status.completed": "Завершено",
  "chat.subagent.status.stopped": "Остановлено",
  "chat.subagent.status.failed": "Ошибка",
  "chat.subagent.result": "Результат",
  "chat.subagent.prompt": "Задача",
  "chat.subagent.process": "Ход выполнения",
  "chat.subagent.taskType": "Тип агента",
  "chat.subagent.model": "Модель",
  "chat.subagent.agentId": "ID агента",
  "chat.subagent.duration": "Длительность",
  "chat.subagent.loadingTranscript": "Загрузка хода выполнения…",
  "chat.subagent.noTranscript": "Ход выполнения недоступен",
  "chat.subagent.loadFailed": "Не удалось загрузить ход выполнения",
  "chat.subagent.seconds": "{{count}} с",
  "chat.subagent.minutes": "{{minutes}} мин {{seconds}} с",
  "chat.toolDiff.changedFallback": "Изменения",
  "chat.toolDiff.hiddenLines": "… скрыто строк: {{count}}",

  // ---------------------------------------------------------------------------
  // Image attachments
  // ---------------------------------------------------------------------------
  "chat.image.clipboardName": "Изображение из буфера обмена",
  "chat.image.error.readNamed": "Не удалось прочитать изображение «{{name}}»",
  "chat.image.error.encodeFailed": "Не удалось закодировать изображение",
  "chat.image.error.readFailed": "Не удалось прочитать изображение",
  "chat.image.error.unsupportedType":
    "Поддерживаются только изображения PNG / JPEG / WebP / GIF",
  "chat.image.error.invalidDimensions":
    "Недопустимые размеры изображения, отправка невозможна",
  "chat.image.error.canvasUnsupported":
    "Обработка изображений не поддерживается в этой среде",
  "chat.image.error.tooLarge":
    "Изображение слишком большое. Сожмите его перед отправкой",

  // ---------------------------------------------------------------------------
  // Main process session IPC
  // ---------------------------------------------------------------------------
  "chat.session.error.invalidModelId": "Недопустимый ID модели",
  "chat.session.error.unknownAgent": "Неизвестный агент: {{agentId}}",
  "chat.session.error.projectNotFound": "Проект не найден",
  "chat.session.error.titleEmpty": "Название сеанса не может быть пустым",
  "chat.session.error.titleTooLong":
    "Название сеанса не может превышать 120 символов",
  "chat.session.error.sessionNotFound": "Сеанс не найден",
  "chat.session.error.nothingToExport":
    "В этом сеансе пока нет содержимого для экспорта",
  "chat.session.error.cannotSetPermissionMode":
    "В сеансах рабочих процессов / Issue нельзя изменить режим разрешений",
  "chat.session.error.issueCannotSetPermissionMode":
    "В сеансе Issue нельзя изменить режим разрешений",
  "chat.session.error.permissionModeEmpty": "Режим разрешений не может быть пустым",
  "chat.session.error.permissionModeInvalid": "Недопустимый режим разрешений",
  "chat.session.error.cannotSetModel":
    "В сеансах рабочих процессов / Issue нельзя изменить модель",
  "chat.session.error.issueCannotSetModel":
    "В сеансе Issue нельзя изменить модель",
  "chat.session.error.invalidEffortLevel": "Недопустимый уровень усилия: {{value}}",
  "chat.session.error.cannotSetEffort": "В сессиях workflow / Issue нельзя изменить уровень усилия",
  "chat.session.error.issueCannotSetEffort": "В сессиях Issue нельзя изменить уровень усилия",
  "chat.session.error.cannotSwitchWorkspace":
    "В сеансах рабочих процессов / Issue нельзя сменить рабочую область",
  "chat.session.error.importHistoryFailed":
    "Не удалось импортировать историю предыдущего сеанса перед сменой рабочей области: {{error}}",
  "chat.session.error.runningCannotSwitchWorkspace":
    "Сеанс выполняется. Остановите его перед сменой рабочей области",
  "chat.session.marker.switchedWorkspace":
    "Переключено на рабочую область «{{name}}». Диалог выше относится к старому контексту и не используется в новой рабочей области",
  "chat.session.marker.unboundWorkspace":
    "Привязка рабочей области удалена. Следующий диалог будет использовать каталог по умолчанию. Диалог выше относится к старому контексту и не используется в новом контексте",

  // ---------------------------------------------------------------------------
  // Chat store
  // ---------------------------------------------------------------------------
  "chat.store.error.runningSwitchProject":
    "Сеанс выполняется. Остановите его перед сменой проекта",
  "chat.store.toast.workspaceSwitchedQueueCleared":
    "Рабочая область переключена; сообщения в очереди очищены",
  "chat.store.error.pinFailed": "Не удалось сохранить состояние закрепления. Повторите попытку",
  "chat.store.error.deleteFailed":
    "Не удалось удалить; сеанс остаётся в списке",
  "chat.store.error.noAgent":
    "Доступные агенты не обнаружены. Установите агента или выберите его в настройках агента",
  "chat.store.error.noRetrySession": "Нет сеанса, доступного для повтора",
  "chat.store.error.retryWhileRunning":
    "Этот сеанс всё ещё выполняется. Дождитесь завершения текущего раунда перед повтором",
  "chat.store.error.retryReplyNotFound": "Не удалось найти ответ для повтора",
  "chat.store.error.retryUserMessageNotFound":
    "Не удалось найти сообщение пользователя для повтора",
  "chat.store.error.retryImagesUnreadable":
    "Изображения из исходного сообщения невозможно прочитать повторно. Прикрепите их заново и отправьте ещё раз",
  // ---------------------------------------------------------------------------
  // 表情选择器
  // ---------------------------------------------------------------------------
  "chat.emoji.button": "Эмодзи",
  "chat.emoji.title": "Эмодзи",
  "chat.emoji.searchPlaceholder": "Поиск эмодзи",
  "chat.emoji.empty": "Подходящие эмодзи не найдены",
  "chat.emoji.category.smileys": "Смайлики",
  "chat.emoji.category.gestures": "Жесты",
  "chat.emoji.category.symbols": "Сердца и символы",
  "chat.emoji.category.nature": "Животные и природа",
  "chat.emoji.category.foods": "Еда и напитки",
  "chat.emoji.category.activity": "Занятия",
  "chat.emoji.category.objects": "Предметы",
  "chat.mention.button": "Упомянуть участника",
  "chat.mention.referenceButton": "Сослаться на контент",
};
