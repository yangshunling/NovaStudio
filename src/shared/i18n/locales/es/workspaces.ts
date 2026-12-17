import type { workspaces as zh } from "../zh-CN/workspaces.ts";

/** workspaces namespace dictionary (Spanish) */
export const workspaces: Record<keyof typeof zh, string> = {
  "workspaces.common.folder": "Carpeta",
  "workspaces.common.file": "Archivo",

  "workspaces.git.status.untracked": "Sin seguimiento",
  "workspaces.git.status.added": "Agregado",
  "workspaces.git.status.modified": "Modificado",
  "workspaces.git.status.deleted": "Eliminado",
  "workspaces.git.status.renamed": "Renombrado",
  "workspaces.git.status.copied": "Copiado",
  "workspaces.git.status.conflicted": "En conflicto",
  "workspaces.git.status.changed": "Tipo cambiado",

  "workspaces.git.operation.merge": "Fusionando",
  "workspaces.git.operation.rebase": "Aplicando rebase",
  "workspaces.git.operation.cherryPick": "Aplicando cherry-pick",
  "workspaces.git.operation.revert": "Revirtiendo",
  "workspaces.git.operation.bisect": "Ejecutando bisect",
  "workspaces.git.operation.applying": "Aplicando parche",

  "workspaces.git.errors.notInstalled": "No se encontró el comando Git",
  "workspaces.git.errors.notRepo": "Este espacio de trabajo no es un repositorio Git",
  "workspaces.git.errors.cannotLocateRepo": "No se puede localizar el repositorio Git",
  "workspaces.git.errors.workspaceOutsideRepo":
    "El espacio de trabajo está fuera del directorio del repositorio",
  "workspaces.git.errors.statusReadFailed": "No se puede leer el estado de Git",
  "workspaces.git.errors.invalidCommitHash": "Hash de commit no válido",
  "workspaces.git.errors.commitDiffReadFailed":
    "No se puede leer el diff de archivos de este commit",
  "workspaces.git.errors.diffTruncated": "… (diff demasiado grande, truncado)",
  "workspaces.git.errors.diffReadFailed": "No se puede leer el diff",
  "workspaces.git.errors.stagedDiffReadFailed":
    "No se puede leer el diff en staging",
  "workspaces.git.errors.discardInProgress":
    "Continúa o cancela la operación Git actual antes de descartar cambios",
  "workspaces.git.errors.statusChanged":
    "El estado del archivo cambió. Actualiza e inténtalo de nuevo.",
  "workspaces.git.errors.fileConflicted":
    "“{{path}}” tiene conflictos. Resuélvelos primero.",
  "workspaces.git.errors.renameOriginalMissing":
    "No se puede determinar la ruta original del renombrado. Actualiza e inténtalo de nuevo.",
  "workspaces.git.errors.discardFailed": "No se pudieron descartar los cambios",
  "workspaces.git.errors.operationFailed": "La operación de Git falló",
  "workspaces.git.errors.commitMessageEmpty":
    "El mensaje de commit no puede estar vacío",
  "workspaces.git.errors.commitFailed":
    "El commit falló. Comprueba si hay cambios preparados (staged).",
  "workspaces.git.errors.detachedPush":
    "No se puede hacer push en estado HEAD separado",
  "workspaces.git.errors.pushFailed": "El push falló",
  "workspaces.git.errors.remoteListReadFailed": "No se pueden leer los remotos",
  "workspaces.git.errors.noRemote": "No hay ningún remoto configurado para este repositorio",
  "workspaces.git.errors.noUpstream":
    "La rama actual no tiene upstream. Haz push una vez para configurarlo.",
  "workspaces.git.errors.pullFailed": "El pull falló",
  "workspaces.git.errors.noOperationInProgress":
    "No hay ninguna operación de Git en curso",
  "workspaces.git.errors.bisectNoContinue":
    "Bisect no admite continuar. Marca los commits como bueno / malo o cancela y vuelve a empezar.",
  "workspaces.git.errors.continueFailed": "No se pudo continuar la operación",
  "workspaces.git.errors.abortFailed": "No se pudo cancelar la operación",
  "workspaces.git.errors.checkoutFailed":
    "No se pudo cambiar de rama (puede haber cambios sin confirmar)",
  "workspaces.git.errors.createBranchFailed": "No se pudo crear la rama",
  "workspaces.git.errors.initFailed": "No se pudo inicializar Git",
  "workspaces.git.errors.invalidPath": "Ruta de archivo no válida",
  "workspaces.git.errors.pathMustBeRelative":
    "La ruta del archivo debe ser relativa al espacio de trabajo",
  "workspaces.git.errors.pathOutsideWorkspace":
    "La ruta del archivo está fuera del espacio de trabajo",
  "workspaces.git.errors.invalidRemote": "Nombre de remoto no válido",
  "workspaces.git.errors.branchNameEmpty": "El nombre de la rama no puede estar vacío",
  "workspaces.git.errors.branchNameInvalid": "Nombre de rama no válido",
  "workspaces.git.errors.unresolvedConflicts":
    "Resuelve los conflictos restantes antes de generar un mensaje de commit",
  "workspaces.git.errors.noStagedChanges": "No hay cambios preparados (staged)",
  "workspaces.git.errors.promptTruncated": "… (truncado)",
  "workspaces.git.errors.emptyCommitMessage":
    "El modelo no devolvió un mensaje de commit válido. Inténtalo de nuevo.",
  "workspaces.git.message.providerName": "Generar mensaje de commit",
  "workspaces.git.message.changeFallback": "Cambiado",

  "workspaces.files.errors.notRegularFile": "El destino no es un archivo normal",
  "workspaces.files.errors.previewTooLarge":
    "El archivo es demasiado grande; no se generó la vista previa",
  "workspaces.files.errors.missingPath": "Falta la ruta del archivo",
  "workspaces.files.errors.externallyModified":
    "El archivo se modificó externamente. Léelo de nuevo antes de decidir si sobrescribirlo.",
  "workspaces.files.errors.editTooLarge":
    "Los archivos de más de 2MB no se pueden editar completos en Nova. Ábrelos con una aplicación del sistema.",
  "workspaces.files.errors.binaryNotEditable":
    "Los archivos binarios no se pueden editar",
  "workspaces.files.errors.writeTooLarge":
    "Los archivos de más de 10MB no se pueden guardar en Nova",
  "workspaces.files.errors.notLocalImage": "No es una ruta de imagen local",
  "workspaces.files.errors.emptyImagePath": "La ruta de la imagen está vacía",
  "workspaces.files.errors.imageTooLarge":
    "La imagen es demasiado grande para incrustarla en la vista previa",
  "workspaces.files.errors.unsupportedImage": "Formato de imagen no compatible",
  "workspaces.files.errors.projectMissing":
    "El proyecto no existe o no tiene un directorio de trabajo configurado",
  "workspaces.files.errors.pathOutsideProject":
    "La ruta del archivo está fuera del directorio del proyecto",
  "workspaces.files.errors.notFound": "Archivo no encontrado",
  "workspaces.files.errors.noPermissionRead":
    "Permiso denegado al leer este archivo",
  "workspaces.files.errors.readFailed": "No se pudo leer el archivo",
  "workspaces.files.errors.notFoundDeleted":
    "Archivo no encontrado; puede que se haya eliminado",
  "workspaces.files.errors.noPermissionWrite":
    "Permiso denegado al guardar este archivo",
  "workspaces.files.errors.busy":
    "El archivo está siendo usado por otro programa. Inténtalo más tarde.",
  "workspaces.files.errors.writeFailed": "No se pudo guardar el archivo",

  "workspaces.errors.workspaceNotFound": "Espacio de trabajo no encontrado",
  "workspaces.errors.deleteRootForbidden":
    "No se puede eliminar el directorio raíz del espacio de trabajo",
  "workspaces.errors.fileGone": "El archivo o la carpeta ya no existe",
  "workspaces.errors.deleteFailed": "No se puede eliminar {{target}}: {{error}}",
  "workspaces.errors.projectNameEmpty": "El nombre del espacio de trabajo no puede estar vacío",
  "workspaces.errors.projectDirInvalid":
    "El directorio del espacio de trabajo no existe o no es una carpeta",
  "workspaces.errors.projectDuplicateDir":
    "Este directorio ya es el espacio de trabajo “{{name}}”",
  "workspaces.errors.projectReorderInvalid":
    "Parámetros de orden de los espacios de trabajo no válidos",
  "workspaces.errors.projectActiveRuns":
    "Este espacio de trabajo tiene flujos de trabajo en ejecución. Detenlos primero.",
  "workspaces.errors.projectDeletingTaskCancelled":
    "El espacio de trabajo se está eliminando; la tarea se canceló",

  "workspaces.dialog.pickDirectory": "Elegir carpeta del proyecto",
  "workspaces.dialog.pickExternalFiles": "Referenciar archivos externos",

  "workspaces.terminal.errors.cwdMissing":
    "No se especificó el directorio de trabajo de la terminal",
  "workspaces.terminal.errors.cwdNotWorkspace":
    "El directorio de trabajo de la terminal no pertenece a ningún espacio de trabajo registrado",
  "workspaces.terminal.errors.invalidId": "ID de terminal no válido",
  "workspaces.terminal.errors.limit":
    "Se alcanzó el límite de terminales abiertas ({{count}})",
  "workspaces.terminal.errors.cwdNotFound":
    "El directorio de trabajo de la terminal no existe: {{cwd}}",

  "workspaces.viewer.errors.portNotFound":
    "No se puede determinar el puerto del servicio de visor",
  "workspaces.viewer.errors.containerMissing": "Falta el contenedor del visor",
  "workspaces.viewer.errors.previewFailed": "La vista previa falló",
  "workspaces.viewer.errors.missingSource": "Falta la URL del archivo",
  "workspaces.viewer.errors.unsupportedSource": "URL de archivo no compatible",
  "workspaces.viewer.title": "Vista previa del documento",

  "workspaces.fileDirty.label": "Archivo “{{name}}”",
  "workspaces.fileDirty.fallbackLabel": "Cambios en el archivo",
  "workspaces.fileDirty.saveFailed": "No se pudo guardar el archivo",
  "workspaces.fileDirty.draftExpired":
    "El borrador del archivo ha caducado. Vuelve al archivo e inténtalo de nuevo.",
  "workspaces.fileDirty.untitled": "Archivo sin título",

  "workspaces.switch.running":
    "La sesión actual está en ejecución. Espera a que termine este turno antes de cambiar de espacio de trabajo.",
  "workspaces.switch.title": "¿Cambiar de espacio de trabajo?",
  "workspaces.switch.message":
    "Después de cambiar, la IA iniciará un nuevo contexto de conversación y ya no recordará lo que se habló.\nLa conversación anterior permanece en la sesión y se marcará como excluida del contexto actual.",
  "workspaces.switch.confirm": "Cambiar y restablecer contexto",

  "workspaces.fileChange.saveTitle": "¿Guardar cambios en “{{name}}”?",
  "workspaces.fileChange.multiTitle": "{{count}} archivos tienen cambios sin guardar",
  "workspaces.fileChange.description":
    "Estos cambios no se han guardado. El contenido sin guardar se perderá al cerrar o cambiar.",
  "workspaces.fileChange.cannotSaveInline": " (no se puede guardar directamente)",
  "workspaces.fileChange.name": "“{{name}}”",
  "workspaces.fileChange.blocked":
    "{{names}} no se pueden guardar directamente. Cancela primero y gestiona los cambios en el editor.",
  "workspaces.fileChange.discard": "No guardar",
  "workspaces.fileChange.saveAndClose": "Guardar y cerrar",

  "workspaces.filePreview.openExternalFailed":
    "No se puede abrir el archivo con la aplicación del sistema",
  "workspaces.filePreview.revealFailed":
    "No se puede mostrar el archivo en la carpeta",
  "workspaces.filePreview.reloadedDisk": "Contenido recargado desde el disco",
  "workspaces.filePreview.saved": "{{name}} guardado",
  "workspaces.filePreview.truncatedSuffix": " · Truncado",
  "workspaces.filePreview.saving": "Guardando…",
  "workspaces.filePreview.unsaved": "Sin guardar",
  "workspaces.filePreview.savedState": "Guardado",
  "workspaces.filePreview.exitEdit": "Salir de la edición",
  "workspaces.filePreview.editSource": "Editar código fuente",
  "workspaces.filePreview.previewDraft": "Previsualizar borrador actual",
  "workspaces.filePreview.split": "Dividir",
  "workspaces.filePreview.splitTitle": "Editar a la izquierda, vista previa en vivo a la derecha",
  "workspaces.filePreview.previewHtml": "Previsualizar página HTML",
  "workspaces.filePreview.previewSvg": "Previsualizar imagen SVG",
  "workspaces.filePreview.previewMarkdown": "Previsualizar Markdown",
  "workspaces.filePreview.viewSourceHtml": "Ver código fuente HTML",
  "workspaces.filePreview.viewSourceSvg": "Ver código fuente SVG",
  "workspaces.filePreview.viewSourceMarkdown": "Ver código fuente Markdown",
  "workspaces.filePreview.reread": "Recargar archivo",
  "workspaces.filePreview.revealInFolder": "Mostrar en carpeta",
  "workspaces.filePreview.openExternal": "Abrir con aplicación predeterminada del sistema",
  "workspaces.filePreview.closePreview": "Cerrar vista previa",
  "workspaces.filePreview.externalModifiedSaveCancelled":
    "El archivo en disco se modificó externamente. Se canceló el guardado y no se sobrescribió el contenido externo.",
  "workspaces.filePreview.externalModified":
    "El archivo en disco se modificó externamente.",
  "workspaces.filePreview.reloadDiscard": "Recargar (descartar mis cambios)",
  "workspaces.filePreview.keepOverwrite": "Conservar mis cambios y sobrescribir",
  "workspaces.filePreview.truncatedBanner":
    "El archivo es grande, por lo que solo se previsualizan los primeros 2MB. Ábrelo con la aplicación predeterminada del sistema para ver el contenido completo.",
  "workspaces.filePreview.loadingFile": "Leyendo archivo",
  "workspaces.filePreview.openFailed": "No se pudo abrir el archivo",
  "workspaces.filePreview.editContent": "Editar contenido",
  "workspaces.filePreview.ctrlSSave": "Ctrl+S para guardar",
  "workspaces.filePreview.mediaPlayFailed": "No se puede reproducir este {{kind}}",
  "workspaces.filePreview.mediaAudio": "audio",
  "workspaces.filePreview.mediaVideo": "vídeo",
  "workspaces.filePreview.mediaCodecHint":
    "Es posible que Chromium no admita el códec usado por este archivo (como HEVC / AC-3). Prueba a reproducirlo con la aplicación predeterminada del sistema.",
  "workspaces.filePreview.imageLoadFailed": "No se pudo cargar la imagen",
  "workspaces.filePreview.imageLoadFailedDetail":
    "La imagen puede estar dañada o el protocolo de vista previa falló temporalmente. Reinténtalo o ábrela con la aplicación predeterminada del sistema.",
  "workspaces.filePreview.officePreviewFailed":
    "No se puede previsualizar este documento en línea",
  "workspaces.filePreview.officeViewerLoadFailedWithError":
    "El visor de documentos no se pudo cargar: {{error}}",
  "workspaces.filePreview.officeViewerLoadFailed":
    "El visor de documentos no se pudo cargar. Prueba a abrirlo con la aplicación predeterminada del sistema.",
  "workspaces.filePreview.noBuiltinPreview":
    "Este tipo de archivo no admite vista previa integrada",
  "workspaces.filePreview.canOpenExternal":
    "Puedes abrirlo con la aplicación predeterminada del sistema",
  "workspaces.filePreview.svgRenderFailed": "No se pudo renderizar el SVG",
  "workspaces.filePreview.svgRenderFailedDetail":
    "El código fuente SVG puede contener errores. Vuelve a la vista de código fuente para revisarlo.",
  "workspaces.filePreview.pdfLoadFailed": "No se pudo cargar el PDF",
  "workspaces.filePreview.pdfLoading": "Cargando PDF",
  "workspaces.filePreview.pdfFallbackDetail":
    "El visor de documentos no está disponible; se usa el visor integrado como alternativa",

  "workspaces.officeViewer.serviceNotStarted":
    "El servicio de visor no está iniciado",
  "workspaces.officeViewer.loadFailed": "No se pudo cargar el componente de vista previa",
  "workspaces.officeViewer.loadTimeout": "Se agotó el tiempo de carga del componente de vista previa",
  "workspaces.officeViewer.parsing": "Analizando documento",
  "workspaces.officeViewer.unavailable": "No se pudo cargar el visor de documentos",

  "workspaces.preview.fontLoadFailed": "No se pudo cargar la fuente",
  "workspaces.preview.fontLoadFailedDetail":
    "El archivo puede estar dañado o usar un formato de fuente que Chromium no admite.",
  "workspaces.preview.fontLoading": "Cargando fuente…",
  "workspaces.preview.fontLoaded":
    "Fuente cargada. Así se ve a distintos tamaños.",
  "workspaces.preview.fontSampleTitle": "Fuente Aa",
  "workspaces.preview.subtitleCount": "{{count}} subtítulos",
  "workspaces.preview.subtitleTotal": "Duración total {{time}}",
  "workspaces.preview.readFailed": "No se pudo leer el archivo",
  "workspaces.preview.readingHeader": "Leyendo encabezado del archivo…",
  "workspaces.preview.hexTitle": "Vista previa hexadecimal",
  "workspaces.preview.hexShown": "Mostrando los primeros {{shown}}",
  "workspaces.preview.hexShownTotal":
    "Mostrando los primeros {{shown}} / {{total}} en total",

  "workspaces.terminal.restarting": "[Reiniciando terminal…]",
  "workspaces.terminal.zoomOut": "Reducir tamaño de fuente de la terminal",
  "workspaces.terminal.zoomIn": "Aumentar tamaño de fuente de la terminal",
  "workspaces.terminal.startFailed": "No se pudo iniciar",
  "workspaces.terminal.exited": "La terminal finalizó ({{code}})",
  "workspaces.terminal.restart": "Reiniciar",
  "workspaces.terminal.startError": "No se pudo iniciar la terminal: {{error}}",
  "workspaces.terminal.copySelection": "Copiar selección",
  "workspaces.terminal.paste": "Pegar",
  "workspaces.terminal.clear": "Limpiar",
  "workspaces.terminal.menuZoomIn": "Aumentar tamaño de fuente",
  "workspaces.terminal.menuZoomOut": "Reducir tamaño de fuente",
  "workspaces.terminal.showWorkspaceFiles": "Mostrar archivos del espacio de trabajo",

  "workspaces.list.alreadyExists":
    "Este directorio ya es el espacio de trabajo “{{name}}”",
  "workspaces.list.createFailed": "No se pudo crear el espacio de trabajo",
  "workspaces.list.created": "Espacio de trabajo “{{name}}” creado",
  "workspaces.list.deleteTitle": "¿Eliminar el espacio de trabajo “{{name}}”?",
  "workspaces.list.deleteMessage":
    "También se eliminará lo siguiente de este espacio de trabajo:\n· Sesiones\n· Flujos de trabajo y su historial de ejecución\n· Artefactos de .novastudio\n\nEl directorio del espacio de trabajo en sí no se eliminará. Esta acción no se puede deshacer.",
  "workspaces.list.deleted": "Espacio de trabajo “{{name}}” eliminado",
  "workspaces.list.dirMissing": "El directorio del espacio de trabajo no existe",
  "workspaces.list.title": "Espacios de trabajo",
  "workspaces.list.loading": "Cargando espacios de trabajo",
  "workspaces.list.new": "Nuevo espacio de trabajo",
  "workspaces.list.localDir": "Directorio local",
  "workspaces.list.lazyRead": "Cargar bajo demanda",
  "workspaces.list.searchPlaceholder": "Buscar nombre / ruta del espacio de trabajo",
  "workspaces.list.filterEmpty": "Ningún espacio de trabajo coincide con “{{query}}”",
  "workspaces.list.selectTitle": "Selecciona un espacio de trabajo",
  "workspaces.list.selectDesc":
    "Elige un directorio a la izquierda para ver archivos y cambios de Git.",
  "workspaces.list.openTerminal": "Abrir terminal",
  "workspaces.list.openWorkspace": "Abrir espacio de trabajo",
  "workspaces.list.delete": "Eliminar espacio de trabajo",
  "workspaces.list.emptyTitle": "Registra primero un espacio de trabajo",
  "workspaces.list.emptyDesc":
    "Un espacio de trabajo es un directorio raíz local, como un repositorio de código, una carpeta de datos de Excel o un directorio de base de conocimiento. Una vez registrado, puedes explorar todos los archivos, previsualizar contenido y ejecutar operaciones de Git.",
  "workspaces.list.emptyAction": "Elegir una carpeta",
  "workspaces.list.defaultName": "Nuevo espacio de trabajo",

  "workspaces.console.filesTab": "Archivos",

  "workspaces.files.referenced": "Referenciado en la entrada del chat",
  "workspaces.files.revealFailed": "No se puede mostrar el archivo en la carpeta",
  "workspaces.files.deleteTitle": "¿Eliminar {{target}} “{{name}}”?",
  "workspaces.files.deleteDirContents":
    "La carpeta y todo su contenido",
  "workspaces.files.deleteMessage":
    "{{path}}\n\n{{target}} se moverá a la papelera del sistema. {{dirty}}",
  "workspaces.files.deleteDirtyNote":
    "\n\nNota: {{names}} también tienen cambios sin guardar, que se perderán tras la eliminación.",
  "workspaces.files.deleteDirtyNotePanel":
    "\n\nNota: {{names}} también tienen cambios sin guardar, y esos cambios se perderán tras la eliminación.",
  "workspaces.files.deleteDirtyName": "“{{name}}”",
  "workspaces.files.deleteMoreSuffix": " y más",
  "workspaces.files.deleted": "Se eliminó {{name}}",
  "workspaces.files.filterPlaceholder": "Filtrar archivos cargados",
  "workspaces.files.refreshTree": "Actualizar árbol de archivos",
  "workspaces.files.loadingDir": "Leyendo directorio",
  "workspaces.files.filterEmpty":
    "Ningún archivo de los directorios cargados coincide con “{{query}}”",
  "workspaces.files.filterTruncated":
    "Mostrando los primeros {{shown}} de {{total}} resultados",
  "workspaces.files.emptyDir": "Directorio vacío",
  "workspaces.files.resizeTreeAria": "Cambiar tamaño del árbol de archivos",
  "workspaces.files.resizeTreeTitle": "Arrastra para cambiar el tamaño del árbol de archivos",
  "workspaces.files.emptyPreviewTitle": "Selecciona un archivo a la izquierda para previsualizarlo",
  "workspaces.files.emptyPreviewDesc":
    "Los archivos de texto, Markdown, CSV, imágenes y PDF se pueden ver en la app; los archivos binarios como documentos de Office se abren con aplicaciones del sistema.",
  "workspaces.files.treeAria": "Archivos del espacio de trabajo",
  "workspaces.files.referenceToInput": "Referenciar en la entrada",
  "workspaces.files.revealInFolder": "Mostrar en carpeta",
  "workspaces.files.deleteFolder": "Eliminar carpeta",
  "workspaces.files.deleteFile": "Eliminar archivo",
  "workspaces.files.dirChangeCount": "{{count}} archivos cambiados",
  "workspaces.files.readFailed": "Error al leer: {{error}}",
  "workspaces.files.unsaved": "Sin guardar",
  "workspaces.files.unsavedTitle": "Tiene cambios sin guardar",
  "workspaces.files.close": "Cerrar",
  "workspaces.files.closeTabAria": "Cerrar {{name}}",
  "workspaces.files.closeAll": "Cerrar todo",
  "workspaces.files.closeOthers": "Cerrar otros",
  "workspaces.files.closeLeft": "Cerrar a la izquierda",
  "workspaces.files.closeRight": "Cerrar a la derecha",

  "workspaces.panel.resizeAria": "Cambiar tamaño del panel del espacio de trabajo",
  "workspaces.panel.resizeTitle":
    "Arrastra para cambiar el tamaño del panel del espacio de trabajo; haz doble clic para restablecer",
  "workspaces.panel.hide": "Ocultar archivos del espacio de trabajo",
  "workspaces.panel.noWorkspace": "Ningún espacio de trabajo seleccionado",
  "workspaces.panel.openExplorer": "Abrir en el Explorador de archivos",
  "workspaces.panel.noWorkspaceDesc":
    "Selecciona un espacio de trabajo para ver sus archivos aquí",
  "workspaces.panel.loading": "Leyendo espacio de trabajo",
  "workspaces.panel.loadFailed": "No se pueden leer los archivos del espacio de trabajo",
  "workspaces.panel.empty": "El espacio de trabajo está vacío",

  "workspaces.git.switchedTo": "Se cambió a {{branch}}",
  "workspaces.git.createdAndSwitched": "Se creó y se cambió a {{branch}}",
  "workspaces.git.stageFailed": "No se pudo preparar (stage)",
  "workspaces.git.unstageFailed": "No se pudo quitar del staging",
  "workspaces.git.operationInProgressHint":
    "Continúa o cancela primero la operación Git actual",
  "workspaces.git.fileCount": "{{count}} archivos",
  "workspaces.git.discardDeleteTitle": "¿Eliminar “{{name}}”?",
  "workspaces.git.discardTitle": "¿Descartar cambios en “{{name}}”?",
  "workspaces.git.discardDeleteOnly":
    "El archivo se eliminará del disco. Esta acción no se puede deshacer.",
  "workspaces.git.discardMixed":
    "Los archivos sin seguimiento seleccionados se eliminarán del disco y los demás cambios se restaurarán al último commit (HEAD). Esta acción no se puede deshacer.",
  "workspaces.git.discardTracked":
    "Los cambios del espacio de trabajo se restaurarán al último commit (HEAD). Esta acción no se puede deshacer.",
  "workspaces.git.discardButtonDelete": "Eliminar",
  "workspaces.git.discardButtonAndDelete": "Descartar y eliminar",
  "workspaces.git.discardButton": "Descartar",
  "workspaces.git.discardFailed": "No se pudo descartar",
  "workspaces.git.discardedFiles": "Archivos eliminados",
  "workspaces.git.discardedChanges": "Cambios descartados",
  "workspaces.git.continued": "Operación de Git continuada",
  "workspaces.git.bisectEndTitle": "¿Finalizar bisect?",
  "workspaces.git.abortTitle": "¿Cancelar la operación Git actual?",
  "workspaces.git.bisectEndMessage":
    "Volverás a la rama anterior al inicio de bisect.",
  "workspaces.git.abortMessage":
    "Los conflictos resueltos y el estado de staging volverán a lo anterior al inicio de la operación. Esta acción no se puede deshacer.",
  "workspaces.git.end": "Finalizar",
  "workspaces.git.abort": "Cancelar",
  "workspaces.git.bisectEnded": "Bisect finalizado",
  "workspaces.git.aborted": "Operación de Git cancelada",
  "workspaces.git.replaceMessageTitle": "¿Reemplazar el mensaje de commit actual?",
  "workspaces.git.replaceMessageBody":
    "El contenido generado sobrescribirá lo que ya has escrito.",
  "workspaces.git.generateAndReplace": "Generar y reemplazar",
  "workspaces.git.generateFailed": "No se pudo generar el mensaje de commit",
  "workspaces.git.commitFailedToast": "El commit falló",
  "workspaces.git.committed": "Cambios confirmados",
  "workspaces.git.pushed": "Subido al remoto",
  "workspaces.git.pulled": "Se descargaron las actualizaciones del remoto",
  "workspaces.git.initialized": "Repositorio Git inicializado",
  "workspaces.git.notDetectedTitle": "Git no detectado",
  "workspaces.git.notRepoTitle":
    "Este espacio de trabajo aún no es un repositorio Git",
  "workspaces.git.initDesc":
    "Una vez inicializado, puedes revisar cambios, cambiar de rama y confirmar aquí.",
  "workspaces.git.initButton": "Inicializar repositorio Git",
  "workspaces.git.currentBranch": "{{branch}} (actual)",
  "workspaces.git.bisectHint":
    "Marca los commits como bueno / malo en la terminal o cancela para volver al inicio.",
  "workspaces.git.conflictHint":
    "Resuelve los conflictos y continúa, o cancela esta operación.",
  "workspaces.git.continueAction": "Continuar",
  "workspaces.git.switchBranch": "Cambiar de rama",
  "workspaces.git.noBranches": "Aún no hay ramas",
  "workspaces.git.stageSelectedTitle":
    "Preparar los {{count}} archivos seleccionados",
  "workspaces.git.addToStage": "Preparar",
  "workspaces.git.unstageSelectedTitle":
    "Quitar del staging los {{count}} archivos seleccionados",
  "workspaces.git.unstage": "Quitar del staging",
  "workspaces.git.discardSelectedTitle":
    "Descartar cambios en los {{count}} archivos seleccionados sin preparar / sin seguimiento (primero quita del staging los preparados)",
  "workspaces.git.discardChanges": "Descartar cambios",
  "workspaces.git.newBranchTitleAttr":
    "Crear desde el HEAD actual y cambiar a ella",
  "workspaces.git.newBranch": "Nueva rama",
  "workspaces.git.pullTitle": "Descargar actualizaciones remotas (solo fast-forward)",
  "workspaces.git.pullNoUpstreamTitle":
    "La rama actual no tiene upstream. Haz push una vez primero.",
  "workspaces.git.pull": "Pull",
  "workspaces.git.pushTitle": "Subir commits locales al remoto",
  "workspaces.git.pushUpstreamTitle":
    "Hacer push por primera vez y configurar el seguimiento de upstream",
  "workspaces.git.push": "Push",
  "workspaces.git.stageAllTitle":
    "Preparar todos los archivos sin preparar y sin seguimiento",
  "workspaces.git.stageAll": "Preparar todo",
  "workspaces.git.unstageAllTitle": "Quitar todos los archivos del staging",
  "workspaces.git.unstageAll": "Quitar todo del staging",
  "workspaces.git.refreshStatus": "Actualizar estado de Git",
  "workspaces.git.cleanTitle": "Árbol de trabajo limpio",
  "workspaces.git.cleanDesc":
    "No hay cambios sin confirmar. Es seguro cambiar de rama o hacer commit.",
  "workspaces.git.groupConflict": "Conflictos",
  "workspaces.git.groupStaged": "Preparados",
  "workspaces.git.groupUnstaged": "Sin preparar",
  "workspaces.git.recentCommits": "Commits recientes",
  "workspaces.git.noCommits": "Aún no hay commits",
  "workspaces.git.noFirstCommit":
    "El repositorio aún no tiene su primer commit",
  "workspaces.git.selectFileForDiff":
    "Selecciona un archivo modificado a la izquierda para ver su diff",
  "workspaces.git.openFile": "Abrir archivo",
  "workspaces.git.noChangesTitle": "No hay cambios sin confirmar",
  "workspaces.git.noChangesDesc":
    "El árbol de trabajo está limpio. Puedes cambiar de rama o inspeccionar los commits recientes a la izquierda.",
  "workspaces.git.pickFileTitle": "Selecciona un archivo modificado",
  "workspaces.git.pickFileDesc":
    "Haz clic en un archivo a la izquierda para ver su diff; márcalo para preparar, quitar del staging o descartar cambios.",
  "workspaces.git.binaryTitle": "Archivo binario",
  "workspaces.git.binaryDesc":
    "El diff no se puede mostrar como texto. Ábrelo con una aplicación del sistema.",
  "workspaces.git.noDiffTitle": "No hay diff para mostrar",
  "workspaces.git.noDiffDesc":
    "Puede que el archivo se haya eliminado o que su contenido no haya cambiado.",
  "workspaces.git.switchAfterCommit":
    "Se cambiará automáticamente a {{branch}} tras confirmar.",
  "workspaces.git.generatingMessage":
    "Generando mensaje de commit a partir del diff preparado…",
  "workspaces.git.commitHintStage":
    "Marca archivos a la izquierda y haz clic en “Preparar” antes de confirmar",
  "workspaces.git.commitHintCount": "Se confirmarán {{count}} archivos",
  "workspaces.git.commitHintWrite":
    "Escribe un mensaje de commit para confirmar",
  "workspaces.git.generateTitleDisabled":
    "Prepara archivos para generar un mensaje de commit a partir del diff",
  "workspaces.git.generateTitle":
    "Generar un mensaje de commit a partir del diff preparado",
  "workspaces.git.generateButton": "Generar mensaje de commit",
  "workspaces.git.ctrlEnterTitle": "Ctrl / ⌘ + Enter para confirmar",
  "workspaces.git.commitButton": "Confirmar",
  "workspaces.git.switchDialogMessage":
    "Hay {{count}} cambios sin confirmar. Si cambias directamente, se llevarán a la nueva rama; si entran en conflicto con la rama de destino, Git rechazará el cambio.",
  "workspaces.git.commitThenSwitch": "Confirmar y luego cambiar",
  "workspaces.git.stillSwitch": "Cambiar de todos modos",
  "workspaces.git.newBranchDesc":
    "Se creará una nueva rama a partir del HEAD actual y se cambiará a ella de inmediato.",
  "workspaces.git.branchNameLabel": "Nombre de la rama",
  "workspaces.git.createAndSwitch": "Crear y cambiar",
  "workspaces.git.selectGroupOff": "Deseleccionar grupo",
  "workspaces.git.selectGroupOn": "Seleccionar grupo",
  "workspaces.git.selectFileOff": "Deseleccionar",
  "workspaces.git.selectFileOn": "Seleccionar este archivo",
  "workspaces.git.markResolvedTitle": "Marcar como resuelto (git add)",
  "workspaces.git.markResolvedAria": "Marcar como resuelto",
  "workspaces.git.outgoingChanges": "Cambios salientes",
  "workspaces.git.unpushed": "Sin subir",
  "workspaces.git.pushedBadge": "Subido",
  "workspaces.git.authorLabel": "Autor:",
  "workspaces.git.timeLabel": "Hora:",
  "workspaces.git.hashLabel": "Hash:",
  "workspaces.git.loadingFiles": "Cargando archivos…",
  "workspaces.git.noCommitFiles": "Este commit no tiene cambios de archivos",
  "workspaces.git.commitFileTitle":
    "{{title}} · Ver los cambios de este commit en este archivo",
  "workspaces.git.diffLines": "{{count}} líneas",
  "workspaces.git.diffMetaOnly":
    "Este archivo solo tiene cambios de metadatos, como modo o renombrado; no hay diff de código para mostrar.",
  "workspaces.git.diffTruncated":
    "El archivo es demasiado grande; se muestra solo la primera parte.",
  "workspaces.git.commitPlaceholder": "Describe este cambio…",
};
