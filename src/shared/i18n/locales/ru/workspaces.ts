import type { workspaces as zh } from "../zh-CN/workspaces.ts";

/** workspaces namespace dictionary (Russian) */
export const workspaces: Record<keyof typeof zh, string> = {
  "workspaces.common.folder": "Папка",
  "workspaces.common.file": "Файл",

  "workspaces.git.status.untracked": "Не отслеживается",
  "workspaces.git.status.added": "Добавлен",
  "workspaces.git.status.modified": "Изменён",
  "workspaces.git.status.deleted": "Удалён",
  "workspaces.git.status.renamed": "Переименован",
  "workspaces.git.status.copied": "Скопирован",
  "workspaces.git.status.conflicted": "Конфликт",
  "workspaces.git.status.changed": "Тип изменён",

  "workspaces.git.operation.merge": "Слияние",
  "workspaces.git.operation.rebase": "Перебазирование",
  "workspaces.git.operation.cherryPick": "Выборочное применение коммитов",
  "workspaces.git.operation.revert": "Откат",
  "workspaces.git.operation.bisect": "Бинарный поиск (bisect)",
  "workspaces.git.operation.applying": "Применение патча",

  "workspaces.git.errors.notInstalled": "Команда Git не найдена",
  "workspaces.git.errors.notRepo": "Эта рабочая область не является репозиторием Git",
  "workspaces.git.errors.cannotLocateRepo": "Не удалось найти репозиторий Git",
  "workspaces.git.errors.workspaceOutsideRepo":
    "Рабочая область находится вне каталога репозитория",
  "workspaces.git.errors.statusReadFailed": "Не удалось прочитать статус Git",
  "workspaces.git.errors.invalidCommitHash": "Недопустимый хеш коммита",
  "workspaces.git.errors.commitDiffReadFailed":
    "Не удалось прочитать различия файлов для этого коммита",
  "workspaces.git.errors.diffTruncated": "… (различия слишком большие, усечены)",
  "workspaces.git.errors.diffReadFailed": "Не удалось прочитать различия",
  "workspaces.git.errors.stagedDiffReadFailed":
    "Не удалось прочитать проиндексированные различия",
  "workspaces.git.errors.discardInProgress":
    "Продолжите или прервите текущую операцию Git, прежде чем отменять изменения",
  "workspaces.git.errors.statusChanged":
    "Статус файла изменился. Обновите и повторите попытку.",
  "workspaces.git.errors.fileConflicted":
    "В «{{path}}» есть конфликты. Сначала разрешите их.",
  "workspaces.git.errors.renameOriginalMissing":
    "Не удалось определить исходный путь переименования. Обновите и повторите попытку.",
  "workspaces.git.errors.discardFailed": "Не удалось отменить изменения",
  "workspaces.git.errors.operationFailed": "Операция Git не выполнена",
  "workspaces.git.errors.commitMessageEmpty":
    "Сообщение коммита не может быть пустым",
  "workspaces.git.errors.commitFailed":
    "Коммит не выполнен. Проверьте, есть ли проиндексированные изменения.",
  "workspaces.git.errors.detachedPush":
    "Нельзя выполнить push в состоянии отсоединённого HEAD",
  "workspaces.git.errors.pushFailed": "Push не выполнен",
  "workspaces.git.errors.remoteListReadFailed": "Не удалось прочитать удалённые репозитории",
  "workspaces.git.errors.noRemote": "Для этого репозитория не настроен удалённый репозиторий",
  "workspaces.git.errors.noUpstream":
    "У текущей ветки нет upstream. Выполните push один раз, чтобы настроить его.",
  "workspaces.git.errors.pullFailed": "Pull не выполнен",
  "workspaces.git.errors.noOperationInProgress":
    "Сейчас нет выполняющейся операции Git",
  "workspaces.git.errors.bisectNoContinue":
    "Bisect не поддерживает продолжение. Отметьте коммиты как good / bad или прервите и начните заново.",
  "workspaces.git.errors.continueFailed": "Не удалось продолжить операцию",
  "workspaces.git.errors.abortFailed": "Не удалось прервать операцию",
  "workspaces.git.errors.checkoutFailed":
    "Не удалось переключить ветку (возможно, есть незакоммиченные изменения)",
  "workspaces.git.errors.createBranchFailed": "Не удалось создать ветку",
  "workspaces.git.errors.initFailed": "Не удалось инициализировать Git",
  "workspaces.git.errors.invalidPath": "Недопустимый путь к файлу",
  "workspaces.git.errors.pathMustBeRelative":
    "Путь к файлу должен быть относительным к рабочей области",
  "workspaces.git.errors.pathOutsideWorkspace":
    "Путь к файлу находится вне рабочей области",
  "workspaces.git.errors.invalidRemote": "Недопустимое имя удалённого репозитория",
  "workspaces.git.errors.branchNameEmpty": "Имя ветки не может быть пустым",
  "workspaces.git.errors.branchNameInvalid": "Недопустимое имя ветки",
  "workspaces.git.errors.unresolvedConflicts":
    "Разрешите оставшиеся конфликты перед созданием сообщения коммита",
  "workspaces.git.errors.noStagedChanges": "Нет проиндексированных изменений",
  "workspaces.git.errors.promptTruncated": "… (усечено)",
  "workspaces.git.errors.emptyCommitMessage":
    "Модель не вернула допустимое сообщение коммита. Повторите попытку.",
  "workspaces.git.message.providerName": "Создание сообщения коммита",
  "workspaces.git.message.changeFallback": "Изменено",

  "workspaces.files.errors.notRegularFile": "Целевой объект не является обычным файлом",
  "workspaces.files.errors.previewTooLarge":
    "Файл слишком большой, предпросмотр не создан",
  "workspaces.files.errors.missingPath": "Отсутствует путь к файлу",
  "workspaces.files.errors.externallyModified":
    "Файл был изменён извне. Прочитайте его снова, прежде чем решать, перезаписывать ли его.",
  "workspaces.files.errors.editTooLarge":
    "Файлы размером более 2 МБ нельзя полностью редактировать в Nova. Откройте их в системном приложении.",
  "workspaces.files.errors.binaryNotEditable":
    "Двоичные файлы нельзя редактировать",
  "workspaces.files.errors.writeTooLarge":
    "Файлы размером более 10 МБ нельзя сохранить в Nova",
  "workspaces.files.errors.notLocalImage": "Не является локальным путём к изображению",
  "workspaces.files.errors.emptyImagePath": "Путь к изображению пуст",
  "workspaces.files.errors.imageTooLarge":
    "Изображение слишком большое для встраивания в предпросмотр",
  "workspaces.files.errors.unsupportedImage": "Неподдерживаемый формат изображения",
  "workspaces.files.errors.projectMissing":
    "Проект не существует или для него не настроен рабочий каталог",
  "workspaces.files.errors.pathOutsideProject":
    "Путь к файлу находится вне каталога проекта",
  "workspaces.files.errors.notFound": "Файл не найден",
  "workspaces.files.errors.noPermissionRead":
    "Нет доступа на чтение этого файла",
  "workspaces.files.errors.readFailed": "Не удалось прочитать файл",
  "workspaces.files.errors.notFoundDeleted":
    "Файл не найден; возможно, он был удалён",
  "workspaces.files.errors.noPermissionWrite":
    "Нет доступа на сохранение этого файла",
  "workspaces.files.errors.busy":
    "Файл используется другой программой. Повторите попытку позже.",
  "workspaces.files.errors.writeFailed": "Не удалось сохранить файл",

  "workspaces.errors.workspaceNotFound": "Рабочая область не найдена",
  "workspaces.errors.deleteRootForbidden":
    "Нельзя удалить корневой каталог рабочей области",
  "workspaces.errors.fileGone": "Файл или папка больше не существует",
  "workspaces.errors.deleteFailed": "Не удалось удалить {{target}}: {{error}}",
  "workspaces.errors.projectNameEmpty": "Имя рабочей области не может быть пустым",
  "workspaces.errors.projectDirInvalid":
    "Каталог рабочей области не существует или не является папкой",
  "workspaces.errors.projectDuplicateDir":
    "Этот каталог уже является рабочей областью «{{name}}»",
  "workspaces.errors.projectReorderInvalid":
    "Недопустимые параметры порядка рабочих областей",
  "workspaces.errors.projectActiveRuns":
    "В этой рабочей области есть работающие рабочие процессы. Сначала остановите их.",
  "workspaces.errors.projectDeletingTaskCancelled":
    "Рабочая область удаляется; задача отменена",

  "workspaces.dialog.pickDirectory": "Выберите папку проекта",
  "workspaces.dialog.pickExternalFiles": "Сослаться на внешние файлы",

  "workspaces.terminal.errors.cwdMissing":
    "Рабочий каталог терминала не указан",
  "workspaces.terminal.errors.cwdNotWorkspace":
    "Рабочий каталог терминала не принадлежит ни одной зарегистрированной рабочей области",
  "workspaces.terminal.errors.invalidId": "Недопустимый идентификатор терминала",
  "workspaces.terminal.errors.limit":
    "Достигнут предел открытых терминалов ({{count}})",
  "workspaces.terminal.errors.cwdNotFound":
    "Рабочий каталог терминала не существует: {{cwd}}",

  "workspaces.viewer.errors.portNotFound":
    "Не удалось определить порт службы просмотра",
  "workspaces.viewer.errors.containerMissing": "Контейнер просмотрщика отсутствует",
  "workspaces.viewer.errors.previewFailed": "Ошибка предпросмотра",
  "workspaces.viewer.errors.missingSource": "Отсутствует URL файла",
  "workspaces.viewer.errors.unsupportedSource": "Неподдерживаемый URL файла",
  "workspaces.viewer.title": "Предпросмотр документа",

  "workspaces.fileDirty.label": "Файл «{{name}}»",
  "workspaces.fileDirty.fallbackLabel": "Изменения файла",
  "workspaces.fileDirty.saveFailed": "Не удалось сохранить файл",
  "workspaces.fileDirty.draftExpired":
    "Черновик файла устарел. Вернитесь к файлу и повторите попытку.",
  "workspaces.fileDirty.untitled": "Файл без названия",

  "workspaces.switch.running":
    "Текущий сеанс выполняется. Дождитесь завершения этого хода, прежде чем переключать рабочие области.",
  "workspaces.switch.title": "Переключить рабочую область?",
  "workspaces.switch.message":
    "После переключения ИИ начнёт новый контекст беседы и больше не будет помнить, о чём шла речь.\nСтарый разговор останется в сеансе и будет помечен как исключённый из текущего контекста.",
  "workspaces.switch.confirm": "Переключить и сбросить контекст",

  "workspaces.fileChange.saveTitle": "Сохранить изменения в «{{name}}»?",
  "workspaces.fileChange.multiTitle": "Несохранённые изменения в файлах: {{count}}",
  "workspaces.fileChange.description":
    "Эти изменения не сохранены. Несохранённое содержимое будет потеряно после закрытия или переключения.",
  "workspaces.fileChange.cannotSaveInline": " (нельзя сохранить напрямую)",
  "workspaces.fileChange.name": "«{{name}}»",
  "workspaces.fileChange.blocked":
    "{{names}} нельзя сохранить напрямую. Сначала отмените и обработайте их в редакторе.",
  "workspaces.fileChange.discard": "Не сохранять",
  "workspaces.fileChange.saveAndClose": "Сохранить и закрыть",

  "workspaces.filePreview.openExternalFailed":
    "Не удалось открыть файл в системном приложении",
  "workspaces.filePreview.revealFailed":
    "Не удалось показать файл в папке",
  "workspaces.filePreview.reloadedDisk": "Содержимое перезагружено с диска",
  "workspaces.filePreview.saved": "{{name}} сохранён",
  "workspaces.filePreview.truncatedSuffix": " · Усечено",
  "workspaces.filePreview.saving": "Сохранение…",
  "workspaces.filePreview.unsaved": "Не сохранено",
  "workspaces.filePreview.savedState": "Сохранено",
  "workspaces.filePreview.exitEdit": "Выйти из редактирования",
  "workspaces.filePreview.editSource": "Редактировать исходный код",
  "workspaces.filePreview.previewDraft": "Предпросмотр текущего черновика",
  "workspaces.filePreview.split": "Разделить",
  "workspaces.filePreview.splitTitle": "Редактирование слева, предпросмотр в реальном времени справа",
  "workspaces.filePreview.previewHtml": "Предпросмотр HTML-страницы",
  "workspaces.filePreview.previewSvg": "Предпросмотр SVG-изображения",
  "workspaces.filePreview.previewMarkdown": "Предпросмотр Markdown",
  "workspaces.filePreview.viewSourceHtml": "Просмотреть исходный код HTML",
  "workspaces.filePreview.viewSourceSvg": "Просмотреть исходный код SVG",
  "workspaces.filePreview.viewSourceMarkdown": "Просмотреть исходный код Markdown",
  "workspaces.filePreview.reread": "Перезагрузить файл",
  "workspaces.filePreview.revealInFolder": "Показать в папке",
  "workspaces.filePreview.openExternal": "Открыть в приложении по умолчанию",
  "workspaces.filePreview.closePreview": "Закрыть предпросмотр",
  "workspaces.filePreview.externalModifiedSaveCancelled":
    "Файл на диске был изменён извне. Сохранение отменено, внешнее содержимое не перезаписано.",
  "workspaces.filePreview.externalModified":
    "Файл на диске был изменён извне.",
  "workspaces.filePreview.reloadDiscard": "Перезагрузить (отменить мои изменения)",
  "workspaces.filePreview.keepOverwrite": "Оставить мои изменения и перезаписать",
  "workspaces.filePreview.truncatedBanner":
    "Файл большой, поэтому показаны только первые 2 МБ. Откройте его в приложении по умолчанию, чтобы увидеть полное содержимое.",
  "workspaces.filePreview.loadingFile": "Чтение файла",
  "workspaces.filePreview.openFailed": "Не удалось открыть файл",
  "workspaces.filePreview.editContent": "Редактировать содержимое",
  "workspaces.filePreview.ctrlSSave": "Ctrl+S для сохранения",
  "workspaces.filePreview.mediaPlayFailed": "Не удалось воспроизвести: {{kind}}",
  "workspaces.filePreview.mediaAudio": "аудио",
  "workspaces.filePreview.mediaVideo": "видео",
  "workspaces.filePreview.mediaCodecHint":
    "Chromium может не поддерживать кодек, используемый в этом файле (например, HEVC / AC-3). Попробуйте воспроизвести его в приложении по умолчанию.",
  "workspaces.filePreview.imageLoadFailed": "Не удалось загрузить изображение",
  "workspaces.filePreview.imageLoadFailedDetail":
    "Изображение может быть повреждено, или протокол предпросмотра временно дал сбой. Повторите попытку или откройте его в приложении по умолчанию.",
  "workspaces.filePreview.officePreviewFailed":
    "Не удалось показать этот документ встроенно",
  "workspaces.filePreview.officeViewerLoadFailedWithError":
    "Не удалось загрузить средство просмотра документов: {{error}}",
  "workspaces.filePreview.officeViewerLoadFailed":
    "Не удалось загрузить средство просмотра документов. Попробуйте открыть его в приложении по умолчанию.",
  "workspaces.filePreview.noBuiltinPreview":
    "Этот тип файлов не поддерживает встроенный предпросмотр",
  "workspaces.filePreview.canOpenExternal":
    "Его можно открыть в приложении по умолчанию",
  "workspaces.filePreview.svgRenderFailed": "Не удалось отобразить SVG",
  "workspaces.filePreview.svgRenderFailedDetail":
    "Исходный код SVG может содержать ошибки. Вернитесь к представлению исходного кода для проверки.",
  "workspaces.filePreview.pdfLoadFailed": "Не удалось загрузить PDF",
  "workspaces.filePreview.pdfLoading": "Загрузка PDF",
  "workspaces.filePreview.pdfFallbackDetail":
    "Средство просмотра документов недоступно; используется встроенное средство просмотра",

  "workspaces.officeViewer.serviceNotStarted":
    "Служба просмотра не запущена",
  "workspaces.officeViewer.loadFailed": "Не удалось загрузить компонент предпросмотра",
  "workspaces.officeViewer.loadTimeout": "Время ожидания загрузки компонента предпросмотра истекло",
  "workspaces.officeViewer.parsing": "Разбор документа",
  "workspaces.officeViewer.unavailable": "Не удалось загрузить средство просмотра документов",

  "workspaces.preview.fontLoadFailed": "Не удалось загрузить шрифт",
  "workspaces.preview.fontLoadFailedDetail":
    "Файл может быть повреждён или использовать формат шрифта, не поддерживаемый Chromium.",
  "workspaces.preview.fontLoading": "Загрузка шрифта…",
  "workspaces.preview.fontLoaded":
    "Шрифт загружен. Вот как он отображается в разных размерах.",
  "workspaces.preview.fontSampleTitle": "Aa Шрифт",
  "workspaces.preview.subtitleCount": "Субтитров: {{count}}",
  "workspaces.preview.subtitleTotal": "Общая длительность {{time}}",
  "workspaces.preview.readFailed": "Не удалось прочитать файл",
  "workspaces.preview.readingHeader": "Чтение заголовка файла…",
  "workspaces.preview.hexTitle": "Шестнадцатеричный предпросмотр",
  "workspaces.preview.hexShown": "Показаны первые {{shown}}",
  "workspaces.preview.hexShownTotal":
    "Показаны первые {{shown}} / всего {{total}}",

  "workspaces.terminal.restarting": "[Перезапуск терминала…]",
  "workspaces.terminal.zoomOut": "Уменьшить шрифт терминала",
  "workspaces.terminal.zoomIn": "Увеличить шрифт терминала",
  "workspaces.terminal.startFailed": "Не удалось запустить",
  "workspaces.terminal.exited": "Терминал завершён ({{code}})",
  "workspaces.terminal.restart": "Перезапустить",
  "workspaces.terminal.startError": "Не удалось запустить терминал: {{error}}",
  "workspaces.terminal.copySelection": "Копировать выделенное",
  "workspaces.terminal.paste": "Вставить",
  "workspaces.terminal.clear": "Очистить",
  "workspaces.terminal.menuZoomIn": "Увеличить шрифт",
  "workspaces.terminal.menuZoomOut": "Уменьшить шрифт",
  "workspaces.terminal.showWorkspaceFiles": "Показать файлы рабочей области",

  "workspaces.list.alreadyExists":
    "Этот каталог уже является рабочей областью «{{name}}»",
  "workspaces.list.createFailed": "Не удалось создать рабочую область",
  "workspaces.list.created": "Рабочая область «{{name}}» создана",
  "workspaces.list.deleteTitle": "Удалить рабочую область «{{name}}»?",
  "workspaces.list.deleteMessage":
    "Следующее в этой рабочей области также будет удалено:\n· Сеансы\n· Рабочие процессы и история их запусков\n· Артефакты .novastudio\n\nСам каталог рабочей области не будет удалён. Это действие нельзя отменить.",
  "workspaces.list.deleted": "Рабочая область «{{name}}» удалена",
  "workspaces.list.dirMissing": "Каталог рабочей области не существует",
  "workspaces.list.title": "Рабочие области",
  "workspaces.list.loading": "Загрузка рабочих областей",
  "workspaces.list.new": "Новая рабочая область",
  "workspaces.list.localDir": "Локальный каталог",
  "workspaces.list.lazyRead": "Загружать по запросу",
  "workspaces.list.searchPlaceholder": "Поиск по имени / пути рабочей области",
  "workspaces.list.filterEmpty": "Нет рабочих областей, соответствующих «{{query}}»",
  "workspaces.list.selectTitle": "Выберите рабочую область",
  "workspaces.list.selectDesc":
    "Выберите каталог слева, чтобы просмотреть файлы и изменения Git.",
  "workspaces.list.openTerminal": "Открыть терминал",
  "workspaces.list.openWorkspace": "Открыть рабочую область",
  "workspaces.list.delete": "Удалить рабочую область",
  "workspaces.list.emptyTitle": "Сначала зарегистрируйте рабочую область",
  "workspaces.list.emptyDesc":
    "Рабочая область — это локальный корневой каталог, например репозиторий кода, папка с данными Excel или каталог базы знаний. После регистрации можно просматривать все файлы, открывать предпросмотр содержимого и выполнять операции Git.",
  "workspaces.list.emptyAction": "Выберите папку",
  "workspaces.list.defaultName": "Новая рабочая область",

  "workspaces.console.filesTab": "Файлы",

  "workspaces.files.referenced": "Указан в поле чата",
  "workspaces.files.revealFailed": "Не удалось показать файл в папке",
  "workspaces.files.deleteTitle": "Удалить {{target}} «{{name}}»?",
  "workspaces.files.deleteDirContents":
    "Папку и всё её содержимое",
  "workspaces.files.deleteMessage":
    "{{path}}\n\n{{target}} будет перемещено в системную корзину. {{dirty}}",
  "workspaces.files.deleteDirtyNote":
    "\n\nПримечание: в {{names}} также есть несохранённые изменения, которые будут потеряны после удаления.",
  "workspaces.files.deleteDirtyNotePanel":
    "\n\nПримечание: в {{names}} также есть несохранённые изменения, и они будут потеряны после удаления.",
  "workspaces.files.deleteDirtyName": "«{{name}}»",
  "workspaces.files.deleteMoreSuffix": " и другие",
  "workspaces.files.deleted": "Удалено: {{name}}",
  "workspaces.files.filterPlaceholder": "Фильтр загруженных файлов",
  "workspaces.files.refreshTree": "Обновить дерево файлов",
  "workspaces.files.loadingDir": "Чтение каталога",
  "workspaces.files.filterEmpty":
    "В загруженных каталогах нет файлов, соответствующих «{{query}}»",
  "workspaces.files.filterTruncated":
    "Показаны первые {{shown}} из {{total}} результатов",
  "workspaces.files.emptyDir": "Пустой каталог",
  "workspaces.files.resizeTreeAria": "Изменить размер дерева файлов",
  "workspaces.files.resizeTreeTitle": "Перетащите, чтобы изменить размер дерева файлов",
  "workspaces.files.emptyPreviewTitle": "Выберите файл слева для предпросмотра",
  "workspaces.files.emptyPreviewDesc":
    "В приложении можно просматривать текст, Markdown, CSV, изображения и PDF; двоичные файлы, такие как документы Office, открываются в системных приложениях.",
  "workspaces.files.treeAria": "Файлы рабочей области",
  "workspaces.files.referenceToInput": "Указать в поле ввода",
  "workspaces.files.revealInFolder": "Показать в папке",
  "workspaces.files.deleteFolder": "Удалить папку",
  "workspaces.files.deleteFile": "Удалить файл",
  "workspaces.files.dirChangeCount": "Файлов изменено: {{count}}",
  "workspaces.files.readFailed": "Не удалось прочитать: {{error}}",
  "workspaces.files.unsaved": "Не сохранено",
  "workspaces.files.unsavedTitle": "Есть несохранённые изменения",
  "workspaces.files.close": "Закрыть",
  "workspaces.files.closeTabAria": "Закрыть {{name}}",
  "workspaces.files.closeAll": "Закрыть все",
  "workspaces.files.closeOthers": "Закрыть остальные",
  "workspaces.files.closeLeft": "Закрыть слева",
  "workspaces.files.closeRight": "Закрыть справа",

  "workspaces.panel.resizeAria": "Изменить размер панели рабочей области",
  "workspaces.panel.resizeTitle":
    "Перетащите, чтобы изменить размер панели рабочей области; двойной щелчок сбрасывает размер",
  "workspaces.panel.hide": "Скрыть файлы рабочей области",
  "workspaces.panel.noWorkspace": "Рабочая область не выбрана",
  "workspaces.panel.openExplorer": "Открыть в проводнике",
  "workspaces.panel.noWorkspaceDesc":
    "Выберите рабочую область, чтобы просмотреть её файлы здесь",
  "workspaces.panel.loading": "Чтение рабочей области",
  "workspaces.panel.loadFailed": "Не удалось прочитать файлы рабочей области",
  "workspaces.panel.empty": "Рабочая область пуста",

  "workspaces.git.switchedTo": "Переключено на {{branch}}",
  "workspaces.git.createdAndSwitched": "Создано и переключено на {{branch}}",
  "workspaces.git.stageFailed": "Не удалось проиндексировать",
  "workspaces.git.unstageFailed": "Не удалось убрать из индекса",
  "workspaces.git.operationInProgressHint":
    "Сначала продолжите или прервите текущую операцию Git",
  "workspaces.git.fileCount": "Файлов: {{count}}",
  "workspaces.git.discardDeleteTitle": "Удалить «{{name}}»?",
  "workspaces.git.discardTitle": "Отменить изменения в «{{name}}»?",
  "workspaces.git.discardDeleteOnly":
    "Файл будет удалён с диска. Это действие нельзя отменить.",
  "workspaces.git.discardMixed":
    "Выбранные неотслеживаемые файлы будут удалены с диска, а остальные изменения будут восстановлены до последнего коммита (HEAD). Это действие нельзя отменить.",
  "workspaces.git.discardTracked":
    "Изменения рабочей области будут восстановлены до последнего коммита (HEAD). Это действие нельзя отменить.",
  "workspaces.git.discardButtonDelete": "Удалить",
  "workspaces.git.discardButtonAndDelete": "Отменить и удалить",
  "workspaces.git.discardButton": "Отменить изменения",
  "workspaces.git.discardFailed": "Не удалось отменить изменения",
  "workspaces.git.discardedFiles": "Удалённые файлы",
  "workspaces.git.discardedChanges": "Отменённые изменения",
  "workspaces.git.continued": "Операция Git продолжена",
  "workspaces.git.bisectEndTitle": "Завершить bisect?",
  "workspaces.git.abortTitle": "Прервать текущую операцию Git?",
  "workspaces.git.bisectEndMessage":
    "Вы вернётесь на ветку, на которой были до начала bisect.",
  "workspaces.git.abortMessage":
    "Разрешённые конфликты и состояние индекса вернутся к моменту до начала операции. Это действие нельзя отменить.",
  "workspaces.git.end": "Завершить",
  "workspaces.git.abort": "Прервать",
  "workspaces.git.bisectEnded": "Bisect завершён",
  "workspaces.git.aborted": "Операция Git прервана",
  "workspaces.git.replaceMessageTitle": "Заменить текущее сообщение коммита?",
  "workspaces.git.replaceMessageBody":
    "Сгенерированное содержимое перезапишет уже введённый текст.",
  "workspaces.git.generateAndReplace": "Создать и заменить",
  "workspaces.git.generateFailed": "Не удалось создать сообщение коммита",
  "workspaces.git.commitFailedToast": "Коммит не выполнен",
  "workspaces.git.committed": "Коммит создан",
  "workspaces.git.pushed": "Отправлено в удалённый репозиторий",
  "workspaces.git.pulled": "Получены обновления из удалённого репозитория",
  "workspaces.git.initialized": "Репозиторий Git инициализирован",
  "workspaces.git.notDetectedTitle": "Git не обнаружен",
  "workspaces.git.notRepoTitle":
    "Эта рабочая область ещё не является репозиторием Git",
  "workspaces.git.initDesc":
    "После инициализации здесь можно просматривать изменения, переключать ветки и создавать коммиты.",
  "workspaces.git.initButton": "Инициализировать репозиторий Git",
  "workspaces.git.currentBranch": "{{branch}} (текущая)",
  "workspaces.git.bisectHint":
    "Отмечайте коммиты как good / bad в терминале или прервите, чтобы вернуться к началу.",
  "workspaces.git.conflictHint":
    "Разрешите конфликты и продолжите или прервите эту операцию.",
  "workspaces.git.continueAction": "Продолжить",
  "workspaces.git.switchBranch": "Переключить ветку",
  "workspaces.git.noBranches": "Веток пока нет",
  "workspaces.git.stageSelectedTitle":
    "Проиндексировать выбранные файлы ({{count}})",
  "workspaces.git.addToStage": "Индексировать",
  "workspaces.git.unstageSelectedTitle":
    "Убрать из индекса выбранные файлы ({{count}})",
  "workspaces.git.unstage": "Убрать из индекса",
  "workspaces.git.discardSelectedTitle":
    "Отменить изменения в выбранных непроиндексированных / неотслеживаемых файлах ({{count}}) (сначала уберите проиндексированные файлы из индекса)",
  "workspaces.git.discardChanges": "Отменить изменения",
  "workspaces.git.newBranchTitleAttr":
    "Создать от текущего HEAD и переключиться на неё",
  "workspaces.git.newBranch": "Новая ветка",
  "workspaces.git.pullTitle": "Получить обновления из удалённого репозитория (только fast-forward)",
  "workspaces.git.pullNoUpstreamTitle":
    "У текущей ветки нет upstream. Сначала выполните push.",
  "workspaces.git.pull": "Получить",
  "workspaces.git.pushTitle": "Отправить локальные коммиты в удалённый репозиторий",
  "workspaces.git.pushUpstreamTitle":
    "Выполнить первый push и настроить отслеживание upstream",
  "workspaces.git.push": "Отправить",
  "workspaces.git.stageAllTitle":
    "Проиндексировать все непроиндексированные и неотслеживаемые файлы",
  "workspaces.git.stageAll": "Индексировать все",
  "workspaces.git.unstageAllTitle": "Убрать все файлы из индекса",
  "workspaces.git.unstageAll": "Убрать все из индекса",
  "workspaces.git.refreshStatus": "Обновить статус Git",
  "workspaces.git.cleanTitle": "Рабочее дерево чисто",
  "workspaces.git.cleanDesc":
    "Нет незакоммиченных изменений. Можно безопасно переключать ветки или создавать коммит.",
  "workspaces.git.groupConflict": "Конфликты",
  "workspaces.git.groupStaged": "Проиндексировано",
  "workspaces.git.groupUnstaged": "Не проиндексировано",
  "workspaces.git.recentCommits": "Последние коммиты",
  "workspaces.git.noCommits": "Коммитов пока нет",
  "workspaces.git.noFirstCommit":
    "В репозитории ещё нет первого коммита",
  "workspaces.git.selectFileForDiff":
    "Выберите изменённый файл слева, чтобы просмотреть различия",
  "workspaces.git.openFile": "Открыть файл",
  "workspaces.git.noChangesTitle": "Нет незакоммиченных изменений",
  "workspaces.git.noChangesDesc":
    "Рабочее дерево чисто. Можно переключать ветки или просматривать последние коммиты слева.",
  "workspaces.git.pickFileTitle": "Выберите изменённый файл",
  "workspaces.git.pickFileDesc":
    "Нажмите на файл слева, чтобы просмотреть различия; отметьте файлы, чтобы проиндексировать, убрать из индекса или отменить изменения.",
  "workspaces.git.binaryTitle": "Двоичный файл",
  "workspaces.git.binaryDesc":
    "Различия нельзя показать в виде текста. Откройте файл в системном приложении.",
  "workspaces.git.noDiffTitle": "Нет различий для отображения",
  "workspaces.git.noDiffDesc":
    "Возможно, файл был удалён или его содержимое не изменилось.",
  "workspaces.git.switchAfterCommit":
    "После коммита автоматически выполнится переключение на {{branch}}.",
  "workspaces.git.generatingMessage":
    "Создание сообщения коммита по проиндексированным различиям…",
  "workspaces.git.commitHintStage":
    "Отметьте файлы слева и нажмите «Индексировать» перед созданием коммита",
  "workspaces.git.commitHintCount": "Будет закоммичено файлов: {{count}}",
  "workspaces.git.commitHintWrite":
    "Введите сообщение коммита для создания коммита",
  "workspaces.git.generateTitleDisabled":
    "Проиндексируйте файлы, чтобы создать сообщение коммита по различиям",
  "workspaces.git.generateTitle":
    "Создать сообщение коммита по проиндексированным различиям",
  "workspaces.git.generateButton": "Создать сообщение коммита",
  "workspaces.git.ctrlEnterTitle": "Ctrl / ⌘ + Enter для создания коммита",
  "workspaces.git.commitButton": "Закоммитить",
  "workspaces.git.switchDialogMessage":
    "Есть незакоммиченные изменения ({{count}}). При прямом переключении они перейдут в новую ветку; если они конфликтуют с целевой веткой, Git откажет в переключении.",
  "workspaces.git.commitThenSwitch": "Закоммитить и переключить",
  "workspaces.git.stillSwitch": "Всё равно переключить",
  "workspaces.git.newBranchDesc":
    "Новая ветка будет создана от текущего HEAD и сразу переключена на неё.",
  "workspaces.git.branchNameLabel": "Имя ветки",
  "workspaces.git.createAndSwitch": "Создать и переключить",
  "workspaces.git.selectGroupOff": "Снять выбор группы",
  "workspaces.git.selectGroupOn": "Выбрать группу",
  "workspaces.git.selectFileOff": "Снять выбор",
  "workspaces.git.selectFileOn": "Выбрать этот файл",
  "workspaces.git.markResolvedTitle": "Отметить как разрешённый (git add)",
  "workspaces.git.markResolvedAria": "Отметить как разрешённый",
  "workspaces.git.outgoingChanges": "Исходящие изменения",
  "workspaces.git.unpushed": "Не отправлено",
  "workspaces.git.pushedBadge": "Отправлено",
  "workspaces.git.authorLabel": "Автор:",
  "workspaces.git.timeLabel": "Время:",
  "workspaces.git.hashLabel": "Хеш:",
  "workspaces.git.loadingFiles": "Загрузка файлов…",
  "workspaces.git.noCommitFiles": "В этом коммите нет изменений файлов",
  "workspaces.git.commitFileTitle":
    "{{title}} · Просмотреть изменения этого файла в данном коммите",
  "workspaces.git.diffLines": "Строк: {{count}}",
  "workspaces.git.diffMetaOnly":
    "В этом файле есть только изменения метаданных, такие как режим или переименование; различий кода для отображения нет.",
  "workspaces.git.diffTruncated":
    "Файл слишком большой; показана только первая часть.",
  "workspaces.git.commitPlaceholder": "Опишите это изменение…",
};
