import type { workspaces as zh } from "../zh-CN/workspaces.ts";

/** workspaces dictionary (ko) */
export const workspaces: Record<keyof typeof zh, string> = {
  "workspaces.common.folder": "폴더",
  "workspaces.common.file": "파일",
  "workspaces.git.status.untracked": "추적 안 됨",
  "workspaces.git.status.added": "추가됨",
  "workspaces.git.status.modified": "수정됨",
  "workspaces.git.status.deleted": "삭제됨",
  "workspaces.git.status.renamed": "이름 변경됨",
  "workspaces.git.status.copied": "복사됨",
  "workspaces.git.status.conflicted": "충돌",
  "workspaces.git.status.changed": "유형 변경됨",
  "workspaces.git.operation.merge": "병합 중",
  "workspaces.git.operation.rebase": "리베이스 중",
  "workspaces.git.operation.cherryPick": "체리픽 중",
  "workspaces.git.operation.revert": "커밋 되돌리는 중",
  "workspaces.git.operation.bisect": "이분 탐색 중",
  "workspaces.git.operation.applying": "패치 적용 중",
  "workspaces.git.errors.notInstalled": "git 명령을 찾을 수 없습니다",
  "workspaces.git.errors.notRepo": "이 워크스페이스는 Git 저장소가 아닙니다",
  "workspaces.git.errors.cannotLocateRepo": "Git 저장소를 찾을 수 없습니다",
  "workspaces.git.errors.workspaceOutsideRepo":
    "워크스페이스가 저장소 디렉터리 안에 있지 않습니다",
  "workspaces.git.errors.statusReadFailed": "Git 상태를 읽을 수 없습니다",
  "workspaces.git.errors.invalidCommitHash": "커밋 해시가 올바르지 않습니다",
  "workspaces.git.errors.commitDiffReadFailed":
    "이 커밋의 파일 diff를 읽을 수 없습니다",
  "workspaces.git.errors.diffTruncated": "…(diff가 너무 커서 잘렸습니다)",
  "workspaces.git.errors.diffReadFailed": "diff를 읽을 수 없습니다",
  "workspaces.git.errors.stagedDiffReadFailed":
    "스테이지 영역 diff를 읽을 수 없습니다",
  "workspaces.git.errors.discardInProgress":
    "먼저 현재 Git 작업을 계속하거나 중단한 후 파일 수정을 취소해 주세요",
  "workspaces.git.errors.statusChanged":
    "파일 상태가 변경되었습니다. 새로 고친 후 다시 시도해 주세요",
  "workspaces.git.errors.fileConflicted":
    "「{{path}}」이(가) 충돌 상태입니다. 먼저 충돌을 해결해 주세요",
  "workspaces.git.errors.renameOriginalMissing":
    "이름 변경의 원래 경로를 확인할 수 없습니다. 새로 고친 후 다시 시도해 주세요",
  "workspaces.git.errors.discardFailed": "수정 취소 실패",
  "workspaces.git.errors.operationFailed": "Git 작업 실패",
  "workspaces.git.errors.commitMessageEmpty":
    "커밋 메시지는 비워 둘 수 없습니다",
  "workspaces.git.errors.commitFailed":
    "커밋 실패, 스테이지된 변경 사항이 있는지 확인해 주세요",
  "workspaces.git.errors.detachedPush":
    "detached HEAD 상태에서는 푸시할 수 없습니다",
  "workspaces.git.errors.pushFailed": "푸시 실패",
  "workspaces.git.errors.remoteListReadFailed": "원격 목록을 읽을 수 없습니다",
  "workspaces.git.errors.noRemote":
    "저장소에 원격(remote)이 설정되지 않았습니다",
  "workspaces.git.errors.noUpstream":
    "현재 브랜치에 upstream이 없습니다. 먼저 한 번 푸시하여 추적을 설정하세요",
  "workspaces.git.errors.pullFailed": "풀 실패",
  "workspaces.git.errors.noOperationInProgress":
    "현재 진행 중인 Git 작업이 없습니다",
  "workspaces.git.errors.bisectNoContinue":
    "이분 탐색에는 continue가 없습니다. good / bad로 커밋을 표시하거나 중단 후 다시 시작하세요",
  "workspaces.git.errors.continueFailed": "작업 계속 실패",
  "workspaces.git.errors.abortFailed": "작업 중단 실패",
  "workspaces.git.errors.checkoutFailed":
    "브랜치 전환 실패(커밋되지 않은 변경 사항이 있을 수 있음)",
  "workspaces.git.errors.createBranchFailed": "브랜치 생성 실패",
  "workspaces.git.errors.initFailed": "Git 초기화 실패",
  "workspaces.git.errors.invalidPath": "파일 경로가 올바르지 않습니다",
  "workspaces.git.errors.pathMustBeRelative":
    "파일 경로는 워크스페이스 기준 상대 경로여야 합니다",
  "workspaces.git.errors.pathOutsideWorkspace":
    "파일 경로가 워크스페이스를 벗어났습니다",
  "workspaces.git.errors.invalidRemote": "원격 이름이 올바르지 않습니다",
  "workspaces.git.errors.branchNameEmpty": "브랜치 이름은 비워 둘 수 없습니다",
  "workspaces.git.errors.branchNameInvalid": "브랜치 이름이 올바르지 않습니다",
  "workspaces.git.errors.unresolvedConflicts":
    "해결되지 않은 충돌이 있습니다. 해결한 후 커밋 메시지를 생성하세요",
  "workspaces.git.errors.noStagedChanges": "스테이지된 변경 사항이 없습니다",
  "workspaces.git.errors.promptTruncated": "…(잘림)",
  "workspaces.git.errors.emptyCommitMessage":
    "모델이 유효한 커밋 메시지를 반환하지 않았습니다. 다시 시도해 주세요",
  "workspaces.git.message.providerName": "커밋 메시지 자동 생성",
  "workspaces.git.message.changeFallback": "변경",
  "workspaces.files.errors.notRegularFile": "대상이 일반 파일이 아닙니다",
  "workspaces.files.errors.previewTooLarge":
    "파일이 너무 커서 미리보기를 생성하지 않았습니다",
  "workspaces.files.errors.missingPath": "파일 경로가 없습니다",
  "workspaces.files.errors.externallyModified":
    "파일이 외부에서 수정되었습니다. 다시 읽은 후 덮어쓸지 결정하세요",
  "workspaces.files.errors.editTooLarge":
    "파일이 2MB를 초과하여 Nova에서 완전히 편집할 수 없습니다. 시스템 프로그램으로 열어 주세요",
  "workspaces.files.errors.binaryNotEditable":
    "바이너리 파일은 편집할 수 없습니다",
  "workspaces.files.errors.writeTooLarge":
    "파일이 10MB를 초과하여 Nova에서 저장할 수 없습니다",
  "workspaces.files.errors.notLocalImage": "로컬 이미지 경로가 아닙니다",
  "workspaces.files.errors.emptyImagePath": "이미지 경로가 비어 있습니다",
  "workspaces.files.errors.imageTooLarge":
    "이미지가 너무 커서 내장 미리보기를 할 수 없습니다",
  "workspaces.files.errors.unsupportedImage": "지원하지 않는 이미지 형식",
  "workspaces.files.errors.projectMissing":
    "프로젝트가 없거나 작업 디렉터리가 설정되지 않았습니다",
  "workspaces.files.errors.pathOutsideProject":
    "파일 경로가 프로젝트 디렉터리를 벗어났습니다",
  "workspaces.files.errors.notFound": "파일이 없습니다",
  "workspaces.files.errors.noPermissionRead": "이 파일을 읽을 권한이 없습니다",
  "workspaces.files.errors.readFailed": "파일 읽기 실패",
  "workspaces.files.errors.notFoundDeleted":
    "파일이 없습니다. 삭제되었을 수 있습니다",
  "workspaces.files.errors.noPermissionWrite": "이 파일을 저장할 권한이 없습니다",
  "workspaces.files.errors.busy":
    "파일이 다른 프로그램에서 사용 중입니다. 잠시 후 다시 시도해 주세요",
  "workspaces.files.errors.writeFailed": "파일 저장 실패",
  "workspaces.errors.workspaceNotFound": "워크스페이스가 없습니다",
  "workspaces.errors.deleteRootForbidden":
    "워크스페이스 루트 디렉터리는 삭제할 수 없습니다",
  "workspaces.errors.fileGone": "파일 또는 폴더가 더 이상 존재하지 않습니다",
  "workspaces.errors.deleteFailed": "{{target}}을(를) 삭제할 수 없습니다: {{error}}",
  "workspaces.errors.projectNameEmpty":
    "워크스페이스 이름은 비워 둘 수 없습니다",
  "workspaces.errors.projectDirInvalid":
    "워크스페이스 디렉터리가 없거나 폴더가 아닙니다",
  "workspaces.errors.projectDuplicateDir":
    "이 디렉터리는 이미 워크스페이스 「{{name}}」입니다",
  "workspaces.errors.projectReorderInvalid":
    "워크스페이스 정렬 매개변수가 올바르지 않습니다",
  "workspaces.errors.projectActiveRuns":
    "이 워크스페이스에 실행 중인 워크플로가 있습니다. 먼저 실행을 종료해 주세요",
  "workspaces.errors.projectDeletingTaskCancelled":
    "워크스페이스가 삭제 중이라 작업이 취소되었습니다",
  "workspaces.dialog.pickDirectory": "프로젝트 폴더 선택",
  "workspaces.dialog.pickExternalFiles": "외부 파일 참조",
  "workspaces.terminal.errors.cwdMissing":
    "터미널 작업 디렉터리가 지정되지 않았습니다",
  "workspaces.terminal.errors.cwdNotWorkspace":
    "터미널 작업 디렉터리가 등록된 워크스페이스에 속하지 않습니다",
  "workspaces.terminal.errors.invalidId": "터미널 식별자가 올바르지 않습니다",
  "workspaces.terminal.errors.limit":
    "동시에 열 수 있는 터미널 상한({{count}}개)에 도달했습니다",
  "workspaces.terminal.errors.cwdNotFound":
    "터미널 작업 디렉터리가 없습니다: {{cwd}}",
  "workspaces.viewer.errors.portNotFound":
    "뷰어 서비스 포트를 확인할 수 없습니다",
  "workspaces.viewer.errors.containerMissing": "뷰어 컨테이너가 없습니다",
  "workspaces.viewer.errors.previewFailed": "미리보기 실패",
  "workspaces.viewer.errors.missingSource": "파일 주소가 없습니다",
  "workspaces.viewer.errors.unsupportedSource": "지원하지 않는 파일 주소",
  "workspaces.viewer.title": "문서 미리보기",
  "workspaces.fileDirty.label": "파일 「{{name}}」",
  "workspaces.fileDirty.fallbackLabel": "파일 수정",
  "workspaces.fileDirty.saveFailed": "파일 저장 실패",
  "workspaces.fileDirty.draftExpired":
    "파일 초안이 만료되었습니다. 해당 파일로 돌아간 후 다시 시도해 주세요",
  "workspaces.fileDirty.untitled": "이름 없는 파일",
  "workspaces.switch.running":
    "현재 세션이 실행 중입니다. 이번 턴이 끝난 후 워크스페이스를 전환해 주세요",
  "workspaces.switch.title": "워크스페이스를 전환할까요?",
  "workspaces.switch.message":
    "전환하면 AI가 새 대화 컨텍스트를 시작하며, 이전에 나눈 내용은 더 이상 기억되지 않습니다.\n이전 대화는 세션에 남아 있으며 현재 컨텍스트에 포함되지 않는 것으로 표시됩니다.",
  "workspaces.switch.confirm": "전환 및 컨텍스트 초기화",
  "workspaces.fileChange.saveTitle": "「{{name}}」의 수정 사항을 저장할까요?",
  "workspaces.fileChange.multiTitle":
    "{{count}}개 파일에 저장되지 않은 수정 사항이 있습니다",
  "workspaces.fileChange.description":
    "이러한 수정 사항은 아직 저장되지 않았습니다. 닫거나 전환하면 저장하지 않은 내용이 사라집니다.",
  "workspaces.fileChange.cannotSaveInline": "(직접 저장 불가)",
  "workspaces.fileChange.name": "「{{name}}」",
  "workspaces.fileChange.blocked":
    "{{names}}은(는) 현재 직접 저장할 수 없습니다. 먼저 취소하고 편집기에서 처리해 주세요.",
  "workspaces.fileChange.discard": "저장 안 함",
  "workspaces.fileChange.saveAndClose": "저장 후 닫기",
  "workspaces.filePreview.openExternalFailed":
    "시스템 프로그램으로 파일을 열 수 없습니다",
  "workspaces.filePreview.revealFailed":
    "폴더에서 이 파일을 표시할 수 없습니다",
  "workspaces.filePreview.reloadedDisk": "디스크 내용을 다시 로드했습니다",
  "workspaces.filePreview.saved": "{{name}} 저장됨",
  "workspaces.filePreview.truncatedSuffix": " · 잘림",
  "workspaces.filePreview.saving": "저장 중…",
  "workspaces.filePreview.unsaved": "저장 안 됨",
  "workspaces.filePreview.savedState": "저장됨",
  "workspaces.filePreview.exitEdit": "편집 종료",
  "workspaces.filePreview.editSource": "소스 편집",
  "workspaces.filePreview.previewDraft": "현재 초안 미리보기",
  "workspaces.filePreview.split": "분할",
  "workspaces.filePreview.splitTitle": "왼쪽 편집, 오른쪽 실시간 미리보기",
  "workspaces.filePreview.previewHtml": "HTML 페이지 미리보기",
  "workspaces.filePreview.previewSvg": "SVG 이미지 미리보기",
  "workspaces.filePreview.previewMarkdown": "Markdown 미리보기",
  "workspaces.filePreview.viewSourceHtml": "HTML 소스 보기",
  "workspaces.filePreview.viewSourceSvg": "SVG 소스 보기",
  "workspaces.filePreview.viewSourceMarkdown": "Markdown 소스 보기",
  "workspaces.filePreview.reread": "파일 다시 읽기",
  "workspaces.filePreview.revealInFolder": "폴더에서 표시",
  "workspaces.filePreview.openExternal": "시스템 기본 프로그램으로 열기",
  "workspaces.filePreview.closePreview": "미리보기 닫기",
  "workspaces.filePreview.externalModifiedSaveCancelled":
    "디스크의 파일이 외부에서 수정되어 저장이 취소되었으며 외부 내용을 덮어쓰지 않았습니다.",
  "workspaces.filePreview.externalModified":
    "디스크의 파일이 외부에서 수정되었습니다.",
  "workspaces.filePreview.reloadDiscard": "다시 로드(내 수정 사항 버리기)",
  "workspaces.filePreview.keepOverwrite": "내 수정 사항을 유지하고 덮어쓰기",
  "workspaces.filePreview.truncatedBanner":
    "파일이 커서 현재 처음 2MB만 미리 봅니다. 전체 내용은 시스템 기본 프로그램으로 열어 주세요.",
  "workspaces.filePreview.loadingFile": "파일 읽는 중",
  "workspaces.filePreview.openFailed": "파일을 열 수 없습니다",
  "workspaces.filePreview.editContent": "내용 편집",
  "workspaces.filePreview.ctrlSSave": "Ctrl+S 저장",
  "workspaces.filePreview.mediaPlayFailed":
    "이 {{kind}}을(를) 재생할 수 없습니다",
  "workspaces.filePreview.mediaAudio": "오디오",
  "workspaces.filePreview.mediaVideo": "비디오",
  "workspaces.filePreview.mediaCodecHint":
    "Chromium이 이 파일에 사용된 코덱(예: HEVC / AC-3)을 지원하지 않을 수 있습니다. 시스템 기본 프로그램으로 재생해 보세요.",
  "workspaces.filePreview.imageLoadFailed": "이미지를 불러올 수 없습니다",
  "workspaces.filePreview.imageLoadFailedDetail":
    "이미지가 손상되었거나 읽기 프로토콜의 일시적 오류일 수 있습니다. 다시 시도하거나 시스템 기본 프로그램으로 열어 보세요.",
  "workspaces.filePreview.officePreviewFailed":
    "이 문서를 내장으로 미리 볼 수 없습니다",
  "workspaces.filePreview.officeViewerLoadFailedWithError":
    "문서 뷰어를 불러오지 못했습니다: {{error}}",
  "workspaces.filePreview.officeViewerLoadFailed":
    "문서 뷰어를 불러오지 못했습니다. 시스템 기본 프로그램으로 열어 보세요.",
  "workspaces.filePreview.noBuiltinPreview":
    "이 파일은 아직 내장 미리보기를 지원하지 않습니다",
  "workspaces.filePreview.canOpenExternal":
    "시스템 기본 프로그램으로 열 수 있습니다",
  "workspaces.filePreview.svgRenderFailed": "SVG를 렌더링할 수 없습니다",
  "workspaces.filePreview.svgRenderFailedDetail":
    "SVG 소스에 오류가 있을 수 있습니다. 소스 보기로 전환하여 확인해 보세요.",
  "workspaces.filePreview.pdfLoadFailed": "PDF를 불러올 수 없습니다",
  "workspaces.filePreview.pdfLoading": "PDF 로딩 중",
  "workspaces.filePreview.pdfFallbackDetail":
    "문서 뷰어를 사용할 수 없어 내장 뷰어로 전환합니다",
  "workspaces.officeViewer.serviceNotStarted": "뷰어 서비스가 시작되지 않았습니다",
  "workspaces.officeViewer.loadFailed": "미리보기 컴포넌트 로드 실패",
  "workspaces.officeViewer.loadTimeout": "미리보기 컴포넌트 로드 시간 초과",
  "workspaces.officeViewer.parsing": "문서 분석 중",
  "workspaces.officeViewer.unavailable": "문서 뷰어를 불러올 수 없습니다",
  "workspaces.preview.fontLoadFailed": "폰트 로드 실패",
  "workspaces.preview.fontLoadFailedDetail":
    "파일이 손상되었거나 Chromium이 지원하지 않는 폰트 형식을 사용하고 있을 수 있습니다.",
  "workspaces.preview.fontLoading": "폰트 로딩 중…",
  "workspaces.preview.fontLoaded":
    "폰트가 로드되었습니다. 아래는 다양한 크기의 렌더링 결과입니다",
  "workspaces.preview.fontSampleTitle": "Aa 폰트",
  "workspaces.preview.subtitleCount": "자막 {{count}}개",
  "workspaces.preview.subtitleTotal": "총 길이 {{time}}",
  "workspaces.preview.readFailed": "파일을 읽을 수 없습니다",
  "workspaces.preview.readingHeader": "파일 헤더 읽는 중…",
  "workspaces.preview.hexTitle": "16진수 미리보기",
  "workspaces.preview.hexShown": "처음 {{shown}}개 표시",
  "workspaces.preview.hexShownTotal": "처음 {{shown}} / 총 {{total}}개 표시",
  "workspaces.terminal.restarting": "[터미널 재시작 중…]",
  "workspaces.terminal.zoomOut": "터미널 글꼴 크기 축소",
  "workspaces.terminal.zoomIn": "터미널 글꼴 크기 확대",
  "workspaces.terminal.startFailed": "시작 실패",
  "workspaces.terminal.exited": "터미널이 종료되었습니다({{code}})",
  "workspaces.terminal.restart": "다시 시작",
  "workspaces.terminal.startError": "터미널 시작 실패: {{error}}",
  "workspaces.terminal.copySelection": "선택 항목 복사",
  "workspaces.terminal.paste": "붙여넣기",
  "workspaces.terminal.clear": "화면 지우기",
  "workspaces.terminal.menuZoomIn": "글꼴 크기 확대",
  "workspaces.terminal.menuZoomOut": "글꼴 크기 축소",
  "workspaces.terminal.showWorkspaceFiles": "워크스페이스 파일 표시",
  "workspaces.list.alreadyExists":
    "이 디렉터리는 이미 워크스페이스 「{{name}}」입니다",
  "workspaces.list.createFailed": "워크스페이스 생성 실패",
  "workspaces.list.created": "워크스페이스 「{{name}}」이(가) 생성되었습니다",
  "workspaces.list.deleteTitle": "워크스페이스 「{{name}}」을(를) 삭제할까요?",
  "workspaces.list.deleteMessage":
    "이 워크스페이스 아래의 다음 항목도 함께 정리됩니다:\n· 세션\n· 워크플로 및 실행 기록\n· .novastudio 산출물\n\n워크스페이스 디렉터리 자체는 삭제되지 않습니다. 이 작업은 되돌릴 수 없습니다.",
  "workspaces.list.deleted": "워크스페이스 「{{name}}」이(가) 삭제되었습니다",
  "workspaces.list.dirMissing": "워크스페이스 디렉터리가 없습니다",
  "workspaces.list.title": "워크스페이스",
  "workspaces.list.loading": "워크스페이스 로딩 중",
  "workspaces.list.new": "새 워크스페이스",
  "workspaces.list.localDir": "로컬 디렉터리",
  "workspaces.list.lazyRead": "필요 시 읽기",
  "workspaces.list.searchPlaceholder": "워크스페이스 이름 / 경로 검색",
  "workspaces.list.filterEmpty":
    "「{{query}}」와(과) 일치하는 워크스페이스가 없습니다",
  "workspaces.list.selectTitle": "워크스페이스 선택",
  "workspaces.list.selectDesc":
    "왼쪽에서 디렉터리를 선택하여 파일과 Git 변경 사항을 확인하세요.",
  "workspaces.list.openTerminal": "터미널 열기",
  "workspaces.list.openWorkspace": "워크스페이스 열기",
  "workspaces.list.delete": "워크스페이스 삭제",
  "workspaces.list.emptyTitle": "먼저 워크스페이스를 등록하세요",
  "workspaces.list.emptyDesc":
    "워크스페이스는 로컬 루트 디렉터리로, 코드 저장소, Excel 자료실 또는 지식 베이스 디렉터리일 수 있습니다. 등록하면 모든 파일을 탐색하고 내용을 미리 보며 Git 작업을 수행할 수 있습니다.",
  "workspaces.list.emptyAction": "폴더 선택하여 생성",
  "workspaces.list.defaultName": "새 워크스페이스",
  "workspaces.console.filesTab": "파일",
  "workspaces.files.referenced": "대화 입력창에 참조됨",
  "workspaces.files.revealFailed": "폴더에서 이 파일을 표시할 수 없습니다",
  "workspaces.files.deleteTitle": "{{target}} 「{{name}}」을(를) 삭제할까요?",
  "workspaces.files.deleteDirContents": "폴더 및 그 안의 모든 내용",
  "workspaces.files.deleteMessage":
    "{{path}}\n\n{{target}}이(가) 시스템 휴지통으로 이동합니다. {{dirty}}",
  "workspaces.files.deleteDirtyNote":
    "\n\n주의: {{names}}에 저장되지 않은 수정 사항이 있어 삭제하면 함께 사라집니다.",
  "workspaces.files.deleteDirtyNotePanel":
    "\n\n주의: {{names}}에 저장되지 않은 수정 사항이 있어 삭제하면 해당 수정 사항도 함께 사라집니다.",
  "workspaces.files.deleteDirtyName": "「{{name}}」",
  "workspaces.files.deleteMoreSuffix": " 등",
  "workspaces.files.deleted": "{{name}} 삭제됨",
  "workspaces.files.filterPlaceholder": "로드된 파일 필터링",
  "workspaces.files.refreshTree": "파일 트리 새로 고침",
  "workspaces.files.loadingDir": "디렉터리 읽는 중",
  "workspaces.files.filterEmpty":
    "로드된 디렉터리에 「{{query}}」와(과) 일치하는 파일이 없습니다",
  "workspaces.files.filterTruncated":
    "처음 {{shown}}개 항목만 표시됨 (전체 {{total}}개)",
  "workspaces.files.emptyDir": "빈 디렉터리",
  "workspaces.files.resizeTreeAria": "파일 트리 너비 조정",
  "workspaces.files.resizeTreeTitle": "끌어서 파일 트리 너비 조정",
  "workspaces.files.emptyPreviewTitle": "왼쪽에서 파일을 선택하여 미리보기",
  "workspaces.files.emptyPreviewDesc":
    "텍스트, Markdown, CSV, 이미지 및 PDF는 앱에서 바로 볼 수 있으며 Office 등 바이너리 파일은 시스템 프로그램으로 엽니다.",
  "workspaces.files.treeAria": "워크스페이스 파일",
  "workspaces.files.referenceToInput": "입력창에 참조",
  "workspaces.files.revealInFolder": "폴더에서 표시",
  "workspaces.files.deleteFolder": "폴더 삭제",
  "workspaces.files.deleteFile": "파일 삭제",
  "workspaces.files.dirChangeCount": "{{count}}개 파일에 변경 있음",
  "workspaces.files.readFailed": "읽기 실패: {{error}}",
  "workspaces.files.unsaved": "저장 안 됨",
  "workspaces.files.unsavedTitle": "저장되지 않은 수정 사항 있음",
  "workspaces.files.close": "닫기",
  "workspaces.files.closeTabAria": "{{name}} 닫기",
  "workspaces.files.closeAll": "모두 닫기",
  "workspaces.files.closeOthers": "다른 탭 닫기",
  "workspaces.files.closeLeft": "왼쪽 탭 닫기",
  "workspaces.files.closeRight": "오른쪽 탭 닫기",
  "workspaces.panel.resizeAria": "워크스페이스 너비 조정",
  "workspaces.panel.resizeTitle":
    "끌어서 워크스페이스 너비 조정, 두 번 클릭하여 기본값 복원",
  "workspaces.panel.hide": "워크스페이스 파일 숨기기",
  "workspaces.panel.noWorkspace": "선택된 워크스페이스가 없습니다",
  "workspaces.panel.openExplorer": "파일 탐색기에서 열기",
  "workspaces.panel.noWorkspaceDesc":
    "워크스페이스를 선택하면 여기에서 파일을 볼 수 있습니다",
  "workspaces.panel.loading": "워크스페이스 읽는 중",
  "workspaces.panel.loadFailed": "워크스페이스 파일을 읽을 수 없습니다",
  "workspaces.panel.empty": "워크스페이스가 비어 있습니다",
  "workspaces.git.switchedTo": "{{branch}}(으)로 전환되었습니다",
  "workspaces.git.createdAndSwitched":
    "{{branch}}이(가) 생성되어 전환되었습니다",
  "workspaces.git.stageFailed": "스테이지 실패",
  "workspaces.git.unstageFailed": "스테이지 해제 실패",
  "workspaces.git.operationInProgressHint":
    "먼저 현재 Git 작업을 계속하거나 중단해 주세요",
  "workspaces.git.fileCount": "파일 {{count}}개",
  "workspaces.git.discardDeleteTitle": "「{{name}}」을(를) 삭제할까요?",
  "workspaces.git.discardTitle": "「{{name}}」의 수정 사항을 취소할까요?",
  "workspaces.git.discardDeleteOnly":
    "파일이 디스크에서 삭제되며 복구할 수 없습니다.",
  "workspaces.git.discardMixed":
    "선택한 추적되지 않는 파일은 디스크에서 삭제되고, 나머지 수정 사항은 최근 커밋(HEAD)의 내용으로 되돌려집니다. 복구할 수 없습니다.",
  "workspaces.git.discardTracked":
    "워크스페이스 수정 사항이 최근 커밋(HEAD)의 내용으로 되돌려집니다. 복구할 수 없습니다.",
  "workspaces.git.discardButtonDelete": "삭제",
  "workspaces.git.discardButtonAndDelete": "취소 및 삭제",
  "workspaces.git.discardButton": "취소",
  "workspaces.git.discardFailed": "취소 실패",
  "workspaces.git.discardedFiles": "파일 삭제됨",
  "workspaces.git.discardedChanges": "수정 사항 취소됨",
  "workspaces.git.continued": "Git 작업을 계속했습니다",
  "workspaces.git.bisectEndTitle": "이분 탐색을 종료할까요?",
  "workspaces.git.abortTitle": "현재 Git 작업을 중단할까요?",
  "workspaces.git.bisectEndMessage":
    "이분 탐색 시작 전의 브랜치로 돌아갑니다.",
  "workspaces.git.abortMessage":
    "해결된 충돌과 스테이지 상태가 작업 시작 전으로 되돌려지며 복구할 수 없습니다.",
  "workspaces.git.end": "종료",
  "workspaces.git.abort": "중단",
  "workspaces.git.bisectEnded": "이분 탐색이 종료되었습니다",
  "workspaces.git.aborted": "Git 작업이 중단되었습니다",
  "workspaces.git.replaceMessageTitle": "현재 커밋 메시지를 바꿀까요?",
  "workspaces.git.replaceMessageBody":
    "자동 생성된 내용이 이미 입력한 텍스트를 덮어씁니다.",
  "workspaces.git.generateAndReplace": "생성 및 교체",
  "workspaces.git.generateFailed": "커밋 메시지 생성 실패",
  "workspaces.git.commitFailedToast": "커밋 실패",
  "workspaces.git.committed": "커밋 성공",
  "workspaces.git.pushed": "원격에 푸시되었습니다",
  "workspaces.git.pulled": "원격 업데이트를 풀했습니다",
  "workspaces.git.initialized": "Git 저장소가 초기화되었습니다",
  "workspaces.git.notDetectedTitle": "Git이 감지되지 않음",
  "workspaces.git.notRepoTitle": "이 워크스페이스는 아직 Git 저장소가 아닙니다",
  "workspaces.git.initDesc":
    "초기화 후 여기에서 변경 사항을 보고 브랜치를 전환하며 커밋할 수 있습니다.",
  "workspaces.git.initButton": "Git 저장소 초기화",
  "workspaces.git.currentBranch": "{{branch}}(현재)",
  "workspaces.git.bisectHint":
    "터미널에서 good / bad로 표시하거나 중단하여 시작 지점으로 돌아가세요.",
  "workspaces.git.conflictHint":
    "충돌을 해결한 후 계속하거나 이 작업을 중단하세요.",
  "workspaces.git.continueAction": "계속",
  "workspaces.git.switchBranch": "브랜치 전환",
  "workspaces.git.noBranches": "아직 브랜치가 없습니다",
  "workspaces.git.stageSelectedTitle":
    "선택한 {{count}}개 파일을 스테이지에 추가",
  "workspaces.git.addToStage": "스테이지에 추가",
  "workspaces.git.unstageSelectedTitle":
    "선택한 {{count}}개 파일의 스테이지 해제",
  "workspaces.git.unstage": "스테이지 해제",
  "workspaces.git.discardSelectedTitle":
    "선택한 {{count}}개 스테이지 안 됨 / 추적 안 됨 파일의 수정 취소(스테이지된 파일은 먼저 스테이지 해제)",
  "workspaces.git.discardChanges": "수정 취소",
  "workspaces.git.newBranchTitleAttr":
    "현재 HEAD를 기준으로 생성하고 전환",
  "workspaces.git.newBranch": "새 브랜치",
  "workspaces.git.pullTitle": "원격 업데이트 풀(fast-forward만)",
  "workspaces.git.pullNoUpstreamTitle":
    "현재 브랜치에 upstream이 없습니다. 먼저 한 번 푸시하세요",
  "workspaces.git.pull": "풀",
  "workspaces.git.pushTitle": "로컬 커밋을 원격에 푸시",
  "workspaces.git.pushUpstreamTitle": "최초 푸시 및 upstream 추적 설정",
  "workspaces.git.push": "푸시",
  "workspaces.git.stageAllTitle":
    "스테이지 안 됨 및 추적 안 됨 파일을 모두 스테이지에 추가",
  "workspaces.git.stageAll": "모두 스테이지에 추가",
  "workspaces.git.unstageAllTitle": "모든 파일 스테이지 해제",
  "workspaces.git.unstageAll": "모두 스테이지 해제",
  "workspaces.git.refreshStatus": "Git 상태 새로 고침",
  "workspaces.git.cleanTitle": "워크스페이스가 깨끗함",
  "workspaces.git.cleanDesc":
    "커밋되지 않은 변경 사항이 없습니다. 브랜치 전환이나 커밋이 안전합니다.",
  "workspaces.git.groupConflict": "충돌",
  "workspaces.git.groupStaged": "스테이지됨",
  "workspaces.git.groupUnstaged": "스테이지 안 됨",
  "workspaces.git.recentCommits": "최근 커밋",
  "workspaces.git.noCommits": "아직 커밋 기록이 없습니다",
  "workspaces.git.noFirstCommit": "저장소에 아직 첫 번째 커밋이 없습니다",
  "workspaces.git.selectFileForDiff":
    "왼쪽에서 변경된 파일을 선택하여 diff 보기",
  "workspaces.git.openFile": "파일 열기",
  "workspaces.git.noChangesTitle": "커밋되지 않은 변경 사항 없음",
  "workspaces.git.noChangesDesc":
    "워크스페이스가 깨끗합니다. 브랜치를 전환하거나 왼쪽에서 최근 커밋 기록을 볼 수 있습니다.",
  "workspaces.git.pickFileTitle": "변경된 파일 선택",
  "workspaces.git.pickFileDesc":
    "왼쪽 파일을 클릭하여 diff를 보고, 체크하여 스테이지 추가, 스테이지 해제 또는 수정 취소를 할 수 있습니다.",
  "workspaces.git.binaryTitle": "바이너리 파일",
  "workspaces.git.binaryDesc":
    "diff를 텍스트로 표시할 수 없습니다. 시스템 프로그램으로 열어 확인하세요.",
  "workspaces.git.noDiffTitle": "표시할 diff가 없습니다",
  "workspaces.git.noDiffDesc":
    "파일이 삭제되었거나 내용이 변경되지 않았을 수 있습니다.",
  "workspaces.git.switchAfterCommit":
    "커밋 성공 후 {{branch}}(으)로 자동 전환됩니다.",
  "workspaces.git.generatingMessage":
    "스테이지된 diff를 기반으로 커밋 메시지 생성 중…",
  "workspaces.git.commitHintStage":
    "왼쪽에서 파일을 체크한 후 「스테이지에 추가」를 클릭하고 스테이지 후 커밋하세요",
  "workspaces.git.commitHintCount": "{{count}}개 파일을 커밋합니다",
  "workspaces.git.commitHintWrite": "커밋 메시지를 입력하면 커밋할 수 있습니다",
  "workspaces.git.generateTitleDisabled":
    "파일을 스테이지한 후 diff로 커밋 메시지를 자동 생성할 수 있습니다",
  "workspaces.git.generateTitle":
    "스테이지된 diff로 커밋 메시지 자동 생성",
  "workspaces.git.generateButton": "커밋 메시지 생성",
  "workspaces.git.ctrlEnterTitle": "Ctrl / ⌘ + Enter로 커밋",
  "workspaces.git.commitButton": "커밋",
  "workspaces.git.switchDialogMessage":
    "현재 커밋되지 않은 변경 사항이 {{count}}개 있습니다. 바로 전환하면 변경 사항이 새 브랜치로 넘어가며, 대상 브랜치와 충돌하면 Git이 전환을 거부합니다.",
  "workspaces.git.commitThenSwitch": "커밋 후 전환",
  "workspaces.git.stillSwitch": "그대로 전환",
  "workspaces.git.newBranchDesc":
    "현재 HEAD를 기준으로 브랜치를 생성하고 즉시 전환합니다.",
  "workspaces.git.branchNameLabel": "브랜치 이름",
  "workspaces.git.createAndSwitch": "생성 및 전환",
  "workspaces.git.selectGroupOff": "이 그룹 선택 해제",
  "workspaces.git.selectGroupOn": "이 그룹 선택",
  "workspaces.git.selectFileOff": "선택 해제",
  "workspaces.git.selectFileOn": "이 파일 선택",
  "workspaces.git.markResolvedTitle": "해결됨으로 표시(git add)",
  "workspaces.git.markResolvedAria": "해결됨으로 표시",
  "workspaces.git.outgoingChanges": "전송될 변경 사항",
  "workspaces.git.unpushed": "푸시 안 됨",
  "workspaces.git.pushedBadge": "푸시됨",
  "workspaces.git.authorLabel": "커밋한 사람:",
  "workspaces.git.timeLabel": "시간:",
  "workspaces.git.hashLabel": "해시:",
  "workspaces.git.loadingFiles": "파일 읽는 중…",
  "workspaces.git.noCommitFiles": "이 커밋에는 파일 변경이 없습니다",
  "workspaces.git.commitFileTitle":
    "{{title}} · 이 커밋의 이 파일에 대한 수정 사항 보기",
  "workspaces.git.diffLines": "{{count}}줄",
  "workspaces.git.diffMetaOnly":
    "이 파일은 모드 / 이름 변경 등 메타데이터 변경만 있으며 표시할 코드 차이가 없습니다.",
  "workspaces.git.diffTruncated": "파일이 너무 커서 앞부분만 표시합니다.",
  "workspaces.git.commitPlaceholder": "이번 변경 사항 설명…",
};
