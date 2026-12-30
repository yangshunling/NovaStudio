import type { chat as zh } from "../zh-CN/chat.ts";

/** chat namespace dictionary (Korean) */
export const chat: Record<keyof typeof zh, string> = {
  // ---------------------------------------------------------------------------
  // 공통
  // ---------------------------------------------------------------------------
  "chat.common.imagePlaceholder": "[이미지]",
  "chat.common.imageAlt": "이미지",
  "chat.common.listSeparator": ", ",
  "chat.settings.saveFailed": "설정 저장 실패",

  // ---------------------------------------------------------------------------
  // 요일 / 날짜
  // ---------------------------------------------------------------------------
  "chat.weekday.0": "일",
  "chat.weekday.1": "월",
  "chat.weekday.2": "화",
  "chat.weekday.3": "수",
  "chat.weekday.4": "목",
  "chat.weekday.5": "금",
  "chat.weekday.6": "토",

  // ---------------------------------------------------------------------------
  // Agent 선택기
  // ---------------------------------------------------------------------------
  "chat.agentSelector.ready": "준비됨",
  "chat.agentSelector.notDetected": "감지되지 않음",
  "chat.agentSelector.detecting": "감지 중…",
  "chat.agentSelector.selectAgent": "Agent 선택",
  "chat.agentSelector.lockedTitle": "세션이 시작되어 Agent를 변경할 수 없습니다",
  "chat.agentSelector.chooseTitle": "이번 세션에 사용할 Agent 선택",
  "chat.agentSelector.menuHint": "이번 새 세션에 사용할 Agent 선택",
  "chat.agentSelector.empty": "사용 가능한 Agent가 감지되지 않았습니다",
  "chat.agentSelector.notInstalled": "미설치",
  "chat.agentNotInstalled.title": "사용 가능한 Agent CLI가 감지되지 않았습니다",
  "chat.agentNotInstalled.desc": "에이전트 명령줄 도구가 설치되어 있지 않거나 감지되지 않았습니다. 메시지를 보내기 전에 설치하세요.",
  "chat.agentNotInstalled.action": "설치하기",
  "chat.agentSelector.configHint": "모델, 권한 등 실행 설정은 「Agent 설정」을 따릅니다",

  // ---------------------------------------------------------------------------
  // 메시지 목록
  // ---------------------------------------------------------------------------
  "chat.messages.loadingEarlier": "이전 메시지를 불러오는 중…",
  "chat.messages.loadEarlierFailed": "불러오기 실패, 클릭하여 다시 시도",
  "chat.messages.loadEarlier": "이전 메시지 불러오기",
  "chat.messages.followDefaultModel": "기본 모델 따르기",
  "chat.messages.historyRestoring": "히스토리 복원 중",
  "chat.messages.historyLoadFailed": "히스토리 불러오기 실패",
  "chat.messages.emptyMessage": "(빈 메시지)",
  "chat.messages.creatingSession": "세션을 만들고 전송하는 중…",
  "chat.messages.editTitle": "입력창으로 되돌려 편집",
  "chat.messages.editAria": "이 메시지 편집",
  "chat.messages.edit": "편집",
  "chat.messages.copyMessageTitle": "이 메시지 복사",
  "chat.messages.copyAnswerTitle": "전체 답변 복사",
  "chat.messages.regenerateRunning": "현재 세션이 실행 중입니다. 종료 후 다시 생성하세요",
  "chat.messages.regenerateTitle": "이 답변 다시 생성",
  "chat.messages.regenerate": "다시 생성",
  "chat.messages.copyFailedManual": "복사에 실패했습니다. 텍스트를 직접 선택하세요",
  "chat.messages.copied": "복사됨",
  "chat.messages.copy": "복사",
  "chat.messages.running": "실행 중",
  "chat.messages.expandAnswer": "전체 답변 펼치기 (총 {{count}}자)",
  "chat.messages.collapseAnswer": "답변 접기",
  "chat.messages.errorCopied": "오류 정보가 복사되었습니다",
  "chat.messages.copyFailed": "복사 실패",
  "chat.messages.retryTurn": "이번 턴 다시 실행",
  "chat.messages.copyError": "오류 정보 복사",

  // ---------------------------------------------------------------------------
  // 빈 세션 시작 제안
  // ---------------------------------------------------------------------------
  "chat.empty.suggestion.workspace.label": "현재 워크스페이스 살펴보기",
  "chat.empty.suggestion.workspace.description": "디렉터리 구조와 주요 모듈 확인",
  "chat.empty.suggestion.workspace.prompt":
    "현재 워크스페이스를 둘러보고 프로젝트 구조와 주요 모듈을 소개해 주세요.",
  "chat.empty.suggestion.requirement.label": "요구사항 분해하기",
  "chat.empty.suggestion.requirement.description": "요구사항을 실행 가능한 작업으로 분해",
  "chat.empty.suggestion.requirement.prompt":
    "요구사항이 하나 있습니다. 실행 가능한 개발 작업으로 분해해 주세요.",
  "chat.empty.suggestion.weekly.label": "주간 보고서 작성하기",
  "chat.empty.suggestion.weekly.description": "최근 커밋과 변경 사항 요약",
  "chat.empty.suggestion.weekly.prompt":
    "최근 작업 내용을 바탕으로 이번 주 주간 보고서를 작성해 주세요.",
  "chat.empty.suggestion.troubleshoot.label": "문제 원인 찾아보기",
  "chat.empty.suggestion.troubleshoot.description": "로그와 오류에서 원인 찾기",
  "chat.empty.suggestion.troubleshoot.prompt":
    "문제 원인을 함께 찾아봅시다. 먼저 핵심 정보 몇 가지를 질문해 주세요.",
  "chat.empty.title": "작업으로 시작하기",
  "chat.empty.subtitleProject":
    "「{{name}}」에서 작업을 시작하세요. 작업을 설명하면 파일을 읽고 써야 할 때 Agent가 해당 디렉터리에서 실행됩니다.",
  "chat.empty.subtitleNoProject":
    "작업을 설명하세요. 입력 워크스페이스를 연결해야 Agent가 로컬 파일을 읽고 쓸 수 있습니다.",
  "chat.empty.noWorkspace": "워크스페이스 미연결",
  "chat.empty.shortcutHint":
    "Enter 전송 · Shift + Enter 줄바꿈 · @ 콘텐츠 참조",
  "chat.empty.shortcutHintGroup":
    "Enter 전송 · Shift + Enter 줄바꿈 · @ 멤버 지정 · # 콘텐츠 참조",

  // ---------------------------------------------------------------------------
  // 중앙 탭 바
  // ---------------------------------------------------------------------------
  "chat.tabs.terminalName": "터미널 {{index}}",
  "chat.tabs.closeTerminalTitleSingle": "이 터미널을 닫을까요?",
  "chat.tabs.closeTerminalTitleMany": "이 터미널 {{count}}개를 닫을까요?",
  "chat.tabs.closeTerminalMessage":
    "실행 중인 명령이 종료되며, 저장되지 않은 상호작용은 복구할 수 없습니다.",
  "chat.tabs.closeTerminalConfirm": "터미널 닫기",
  "chat.tabs.chat": "대화",
  "chat.tabs.unsaved": "저장 안 됨",
  "chat.tabs.unsavedTitle": "저장되지 않은 변경 사항 있음",
  "chat.tabs.closeTabNamed": "{{name}} 닫기",
  "chat.tabs.renameTerminal": "터미널 이름 변경",
  "chat.tabs.exited": "종료됨",
  "chat.tabs.running": "실행 중",
  "chat.tabs.exitedTooltip": "터미널이 종료되었습니다 ({{code}})",
  "chat.tabs.runningTooltip": "터미널 실행 중",
  "chat.tabs.newTerminal": "새 터미널",
  "chat.tabs.close": "닫기",
  "chat.tabs.closeOthers": "다른 탭 닫기",
  "chat.tabs.closeLeft": "왼쪽 탭 닫기",
  "chat.tabs.closeRight": "오른쪽 탭 닫기",
  "chat.tabs.closeAll": "모두 닫기",

  // ---------------------------------------------------------------------------
  // 입력창
  // ---------------------------------------------------------------------------
  "chat.composer.images.maxCount":
    "메시지당 이미지 {{max}}장 한도에 도달했습니다. 일부 이미지를 제거한 후 다시 시도하세요",
  "chat.composer.images.countTrimmed":
    "메시지당 최대 {{max}}장까지 첨부할 수 있어 나머지 {{skipped}}장은 첨부되지 않았습니다",
  "chat.composer.images.totalSizeExceeded":
    "이미지 전체 크기가 20MB를 초과하여 일부 이미지가 첨부되지 않았습니다. 압축하거나 나눠서 전송하세요",
  "chat.composer.images.processingWait": "이미지를 처리 중입니다. 잠시 후 다시 전송하세요",
  "chat.composer.images.processing": "이미지 처리 중…",
  "chat.composer.dropPathUnavailable":
    "파일 경로를 읽을 수 없습니다. 먼저 워크스페이스를 연결한 후 드래그하세요",
  "chat.composer.shortcut.send": "메시지 전송",
  "chat.composer.shortcut.newline": "줄바꿈",
  "chat.composer.shortcut.pasteImage": "이미지 붙여넣기",
  "chat.composer.shortcut.reference": "파일 / 스킬 / 지식 베이스 참조",
  "chat.composer.shortcut.dragFile": "파일 드래그",
  "chat.composer.shortcut.addFileReference": "파일 참조로 추가",
  "chat.composer.shortcut.history": "전송한 내용 살펴보기",
  "chat.composer.shortcut.stopWhenEmpty": "입력창이 비었을 때 이번 턴 중지",
  "chat.composer.shortcut.allowPermission": "도구 권한 허용",
  "chat.composer.shortcut.denyPermission": "도구 권한 거부",
  "chat.composer.shortcut.commandPalette": "명령 팔레트 열기",
  "chat.composer.placeholder": "작업을 설명하세요",
  "chat.composer.unsavedDraftLabel": "입력창에 저장되지 않은 초안",
  "chat.composer.showWorkspaceFiles": "워크스페이스 파일 표시",
  "chat.composer.dropHint": "놓아서 이미지 또는 파일 추가",
  "chat.composer.queue.title": "대기열",
  "chat.composer.queue.stopping": "이번 턴을 중지하는 중…",
  "chat.composer.queue.autoSendAfterTurn": "이번 턴 종료 후 자동 전송",
  "chat.composer.queue.paused": "일시 중지됨",
  "chat.composer.queue.sendNextTitle": "대기열의 다음 메시지 지금 전송",
  "chat.composer.queue.resume": "전송 재개",
  "chat.composer.queue.remove": "대기열에서 제거",
  "chat.composer.removeReferenceAria": "참조 {{name}} 제거",
  "chat.composer.pendingImageAlt": "전송 대기 이미지",
  "chat.composer.removeImage": "이미지 제거",
  "chat.composer.inputAria": "메시지 입력",
  "chat.composer.shortcutsTitle": "입력 단축키 안내",
  "chat.composer.shortcutsHeading": "입력 단축키",
  "chat.composer.send.imagesProcessing": "이미지를 처리 중…",
  "chat.composer.send.stopping": "이번 턴을 중지 중이며 메시지는 대기열로 이동합니다",
  "chat.composer.send.queueHint": "대기열에 추가하고 이번 턴 종료 후 자동 전송",
  "chat.composer.send.send": "전송",
  "chat.composer.send.queueAria": "대기열에 추가하여 전송",
  "chat.composer.send.sendAria": "메시지 전송",
  "chat.composer.send.queue": "대기",
  "chat.composer.stop.waitingPrevious": "이전 턴 마무리를 기다리는 중",
  "chat.composer.stop.title": "이번 턴 실행 중지 (대기열은 일시 중지됨)",
  "chat.composer.stop.aria": "실행 중지",
  "chat.composer.stop.stopping": "중지 중…",
  "chat.composer.stop.stop": "중지",

  // ---------------------------------------------------------------------------
  // 스크롤
  // ---------------------------------------------------------------------------
  "chat.scroll.toBottom": "맨 아래로",

  // ---------------------------------------------------------------------------
  // 컨텍스트 사용량
  // ---------------------------------------------------------------------------
  "chat.context.ariaValue": "컨텍스트 사용 {{percent}}% ({{used}} / {{max}} tokens)",
  "chat.context.ariaLabel": "컨텍스트 창 사용량",
  "chat.context.title": "컨텍스트 {{used}} / {{max}} tokens ({{percent}}%)",
  "chat.context.startNewSession": "새 세션 시작 권장",
  "chat.context.window": "컨텍스트 창",
  "chat.context.turn": "이번 턴",
  "chat.context.inputValue": "{{tokens}} 입력",
  "chat.context.cacheValue": "{{tokens}} 캐시",
  "chat.context.sessionTotal": "세션 누적",
  "chat.context.sessionTotalValue": "{{tokens}} tokens · {{turns}}턴",
  "chat.context.cost": "비용",

  // ---------------------------------------------------------------------------
  // 디지털 직원 선택기
  // ---------------------------------------------------------------------------
  "chat.employee.fallbackRole": "디지털 직원",
  "chat.employee.loading": "멤버",
  "chat.employee.removed": "제거된 멤버",
  "chat.selector.runningSwitchHint": "이번 턴이 실행 중입니다. 변경 사항은 다음 턴부터 적용됩니다",
  "chat.selector.navHint": "↑↓ 선택",

  // ---------------------------------------------------------------------------
  // @ / # 참조 팝업
  // ---------------------------------------------------------------------------
  "chat.mention.category.file.label": "파일",
  "chat.mention.category.file.description": "워크스페이스의 파일 또는 이 컴퓨터에서 선택",
  "chat.mention.category.session.label": "세션",
  "chat.mention.category.session.description": "다른 세션의 전체 과정 참조",
  "chat.mention.category.tool.label": "도구",
  "chat.mention.category.tool.description": "연결된 MCP 서비스",
  "chat.mention.category.skill.label": "스킬",
  "chat.mention.category.skill.description": "설치된 Skill 스킬",
  "chat.mention.category.prompt.label": "프롬프트",
  "chat.mention.category.prompt.description": "자주 쓰는 프롬프트 템플릿",
  "chat.mention.category.knowledge.label": "지식 베이스",
  "chat.mention.category.knowledge.description": "로컬 지식 베이스 자료",
  "chat.mention.session.dateTime": "{{month}}월 {{day}}일 {{time}}",
  "chat.mention.session.detail": "{{count}}개 · {{time}}",
  "chat.mention.defaultAliasAssistant": "어시스턴트",
  "chat.mention.defaultAliasDefault": "기본",
  "chat.mention.action.pickExternalFiles": "외부 파일 참조",
  "chat.mention.action.pickExternalFilesDetail": "이 컴퓨터에서 선택, 여러 개 선택 가능",
  "chat.mention.untitledSession": "제목 없는 세션",
  "chat.mention.mcpFallbackDetail": "MCP 서비스",
  "chat.mention.prompt.useMcp": "MCP 서비스 「{{name}}」의 도구를 사용해 주세요.",
  "chat.mention.prompt.useSkill": "스킬 「{{name}}」을(를) 사용해 주세요.",
  "chat.mention.prompt.useKnowledge":
    "지식 베이스 「{{name}}」을(를) 참고해 주세요 (디렉터리: {{path}}).",
  "chat.mention.prompt.useSession":
    "다른 세션의 원본 기록 파일(JSONL)을 읽고 이번 대화의 컨텍스트로 사용해 주세요: @{{path}}",
  "chat.mention.knowledgeDetail": "파일 {{count}}개 · {{path}}",
  "chat.mention.empty.employeeFiltered": "일치하는 디지털 직원이 없습니다",
  "chat.mention.empty.categoryFiltered": "일치하는 참조 유형이 없습니다",
  "chat.mention.empty.categoryItemFiltered": "일치하는 {{label}}이(가) 없습니다",
  "chat.mention.empty.fileLoadFailed": "파일 목록 불러오기 실패: {{error}}",
  "chat.mention.empty.noFiles": "워크스페이스에 참조할 파일이 없습니다",
  "chat.mention.empty.bindWorkspace": "워크스페이스를 연결해야 파일을 참조할 수 있습니다",
  "chat.mention.empty.noSessions": "참조할 수 있는 다른 세션이 없습니다",
  "chat.mention.empty.noMcp": "아직 연결된 MCP 서비스가 없습니다",
  "chat.mention.empty.noSkills": "아직 설치된 사용 가능한 스킬이 없습니다",
  "chat.mention.empty.noPrompts": "프롬프트 라이브러리가 비어 있습니다",
  "chat.mention.empty.noKnowledge": "아직 생성된 지식 베이스가 없습니다",
  "chat.mention.header.chooseCategory": "참조 유형 선택",
  "chat.mention.header.chooseEntry": "참조 항목 선택",
  "chat.mention.error.sessionFileNotFound":
    "해당 세션의 원본 기록 파일을 찾을 수 없습니다. 대화가 시작되지 않았거나 정리되었을 수 있습니다",
  "chat.mention.backTitle": "상위로 돌아가기",
  "chat.mention.loading": "불러오는 중...",

  // ---------------------------------------------------------------------------
  // 모델 선택기
  // ---------------------------------------------------------------------------
  "chat.model.error.loadAgentConfigFailed": "Agent 설정을 읽지 못했습니다",
  "chat.model.followDefault": "Agent 기본값 따르기",
  "chat.model.defaultLabel": "기본 모델",
  "chat.model.sessionTitle": "이 세션 모델: {{value}} (settings.json에 쓰지 않음)",
  "chat.model.followDefaultTitle": "Agent 기본 모델 따르기",
  "chat.model.followDefaultTitleWithName": "Agent 기본 모델 따르기: {{name}}",
  "chat.model.sessionMenuHeader": "이번 세션 모델",
  "chat.model.listHeader": "모델",
  "chat.effort.panelHeader": "추론 수준",
  "chat.model.error.listFailed": "모델 목록을 가져오지 못했습니다: {{error}}",
  "chat.model.loadingList": "모델 목록을 가져오는 중…",
  "chat.model.currentNotInList": "현재 사용 중: {{value}} (사용 가능 목록에 없음)",
  "chat.model.noModels": "현재 엔드포인트가 모델 목록을 반환하지 않았습니다",
  "chat.model.modelIdPlaceholder": "모델 ID",
  "chat.model.useCustom": "다른 모델 ID 사용…",

  // ---------------------------------------------------------------------------
  // 도구 권한
  // ---------------------------------------------------------------------------
  "chat.permissionPrompt.inputTruncated": "… (생략됨)",
  "chat.permissionPrompt.title": "권한 필요",
  "chat.permissionPrompt.morePending": "{{count}}개 더 있음",
  "chat.permissionPrompt.hideInput": "인수 접기",
  "chat.permissionPrompt.showInput": "인수 보기",
  "chat.permissionPrompt.denyTitle": "이번 도구 호출 거부 (Ctrl+Backspace)",
  "chat.permissionPrompt.deny": "거부",
  "chat.permissionPrompt.allowTitle": "이번 도구 호출 허용 (Ctrl+Enter)",
  "chat.permissionPrompt.retryAllow": "허용 다시 시도",
  "chat.permissionPrompt.allow": "허용",
  "chat.permissionPrompt.deliveryError":
    "권한 응답이 전달되지 않았습니다: {{error}}. 요청은 여전히 유효하니 버튼을 클릭해 다시 시도하세요.",
  "chat.permissionPrompt.error.notDelivered": "권한 응답이 전달되지 않았습니다: {{message}}. 다시 시도하세요",
  "chat.permissionPrompt.denyMessage": "사용자가 Nova에서 이번 도구 호출을 거부했습니다",
  "chat.permissionPrompt.error.notAccepted": "메인 프로세스가 이번 권한 응답을 수락하지 않았습니다",
  "chat.permissionPrompt.askTitle": "질문에 답해 주세요",
  "chat.permissionPrompt.askMultiSelect": "여러 개 선택 가능",
  "chat.permissionPrompt.askCustom": "기타 (직접 입력)",
  "chat.permissionPrompt.askCustomPlaceholder": "답변을 입력하세요…",
  "chat.permissionPrompt.askSubmit": "답변 제출",
  "chat.permissionPrompt.askSkip": "건너뛰기",
  "chat.permissionPrompt.askProgress": "{{current}} / {{total}}번째 질문",
  "chat.permissionPrompt.askAnswered": "답변한 질문 {{index}}",
  "chat.permissionPrompt.askUnanswered": "(미응답)",
  "chat.permissionPrompt.askNext": "다음",
  "chat.permissionPrompt.askSkipTitle":
    "질문을 건너뛰면 모델에 미응답으로 전달됩니다",

  // ---------------------------------------------------------------------------
  // 권한 모드
  // ---------------------------------------------------------------------------
  "chat.permission.default.description": "읽기 전용은 자동 허용, 쓰기 작업은 먼저 확인",
  "chat.permission.auto.description": "위험도를 자동 판단, 고위험 작업은 확인",
  "chat.permission.acceptEdits.description": "파일 편집은 자동 수락, 나머지는 확인",
  "chat.permission.plan.description": "읽기 전용 계획, 파일 수정 안 함",
  "chat.permission.dontAsk.description": "묻지 않고 미승인 작업은 즉시 거부",
  "chat.permission.bypassPermissions.description": "모든 검사 생략, 신뢰할 수 있는 환경에서만 사용",
  "chat.permission.customDescription": "사용자 지정 모드",
  "chat.permission.default.label": "기본",
  "chat.permission.auto.label": "자동",
  "chat.permission.acceptEdits.label": "편집 수락",
  "chat.permission.plan.label": "계획",
  "chat.permission.dontAsk.label": "묻지 않음",
  "chat.permission.bypassPermissions.label": "모든 검사 건너뛰기",
  "chat.permission.customLabel": "사용자 지정 모드",
  "chat.permission.bypassConfirmTitle": "‘모든 검사 건너뛰기’ 모드로 전환할까요?",
  "chat.permission.bypassConfirmMessage": "이 모드에서는 도구 호출에 대한 확인을 묻지 않으며, 에이전트가 파일을 직접 수정하거나 명령을 실행할 수 있습니다. 신뢰할 수 있는 환경에서만 사용하세요.",
  "chat.permission.bypassConfirmLabel": "그래도 전환",
  "chat.permission.runningSwitchHint": "이번 턴이 실행 중입니다. 권한 변경은 다음 턴부터 적용됩니다",
  "chat.permission.currentTitle": "현재 권한: {{label}} · {{description}}",
  "chat.effort.default.label": "기본",
  "chat.effort.default.description": "Agent 설정의 기본 추론 수준을 따름",
  "chat.effort.low.label": "낮음",
  "chat.effort.low.description": "빠른 응답, 간단한 작업에 적합",
  "chat.effort.medium.label": "중간",
  "chat.effort.medium.description": "속도와 깊이의 균형",
  "chat.effort.high.label": "높음",
  "chat.effort.high.description": "복잡한 작업에 적합한 깊은 추론",
  "chat.effort.xhigh.label": "매우 높음",
  "chat.effort.xhigh.description": "더 깊은 추론, 더 오래 걸림",
  "chat.effort.max.label": "최대",
  "chat.effort.max.description": "최대 추론 강도, 가장 오래 걸림",
  "chat.effort.customDescription": "사용자 지정 수준",
  "chat.permission.sessionModeHeader": "이번 세션의 권한 모드",
  "chat.permission.newSessionModeHeader": "새 세션의 권한 모드 (이후 새 세션에도 적용)",
  "chat.project.titleWithCwd": "작업 디렉터리: {{cwd}} (전환 시 AI 컨텍스트가 초기화됨)",
  "chat.project.titleNoProject": "이번 세션에 사용할 워크스페이스 지정 (선택)",
  "chat.project.placeholder": "워크스페이스 지정",
  "chat.workspace.emptyHint": "아직 워크스페이스가 없습니다. 먼저 「워크스페이스」 페이지에서 로컬 디렉터리를 등록하세요.",
  "chat.workspace.defaultName": "워크스페이스 사용 안 함",
  "chat.workspace.defaultDetail": "기본 디렉터리에서 실행",
  "chat.workspace.manage": "워크스페이스 관리…",
  "chat.workspace.manageDetail": "워크스페이스 추가 / 삭제",
  "chat.workspace.header": "워크스페이스 선택",
  "chat.workspace.searchPlaceholder": "워크스페이스 검색",
  "chat.workspace.noMatches": "일치하는 워크스페이스가 없습니다",

  // ---------------------------------------------------------------------------
  // 질문 탐색
  // ---------------------------------------------------------------------------
  "chat.questionNav.ariaLabel": "질문 탐색",
  "chat.questionNav.backToStart": "세션 시작으로 돌아가기",
  "chat.questionNav.questionTitle": "{{index}}번째 질문",
  "chat.questionNav.jumpToQuestion": "{{index}}번째 질문으로 이동",
  "chat.questionNav.scrollToLatest": "최신 메시지로 스크롤",

  // ---------------------------------------------------------------------------
  // 세션 목록
  // ---------------------------------------------------------------------------
  "chat.session.date.withYear": "{{year}}년 {{month}}월 {{day}}일",
  "chat.session.date.withoutYear": "{{month}}월 {{day}}일",
  "chat.session.defaultTitle": "새 세션",
  "chat.session.group.pinned": "고정됨",
  "chat.session.group.today": "오늘",
  "chat.session.group.yesterday": "어제",
  "chat.session.group.week": "이번 주",
  "chat.session.group.earlier": "이전",
  "chat.session.discardDraftTitle": "전송하지 않은 초안을 버릴까요?",
  "chat.session.discardDraftMessage":
    "새 세션을 만들면 현재 입력창의 본문, 이미지, 참조가 모두 지워집니다.",
  "chat.session.discardDraftConfirm": "버리고 새로 만들기",
  "chat.session.batchDeleteTitle": "세션 {{count}}개를 삭제할까요?",
  "chat.session.deleteIrreversible": "이 작업은 되돌릴 수 없습니다.",
  "chat.session.delete": "삭제",
  "chat.session.batchDeleted": "세션 {{count}}개를 삭제했습니다",
  "chat.session.batchDeleteFailed": "세션 {{count}}개 삭제 실패, 다시 시도하세요",
  "chat.session.exported": "세션이 {{path}}에 내보내졌습니다",
  "chat.session.selectedCount": "{{selected}} / {{total}} 선택됨",
  "chat.session.title": "세션",
  "chat.session.deselectAll": "전체 선택 해제",
  "chat.session.selectAll": "전체 선택",
  "chat.session.deleting": "삭제 중",
  "chat.session.deleteSelected": "선택한 세션 {{count}}개 삭제",
  "chat.session.exitSelection": "다중 선택 종료",
  "chat.session.newSession": "새 세션",
  "chat.session.loadFailed": "세션 목록을 불러오지 못했습니다",
  "chat.session.emptyTitle": "아직 세션이 없습니다",
  "chat.session.emptyDescription":
    "오른쪽에서 메시지를 입력하면 바로 시작됩니다. 로컬 파일을 읽고 쓰려면 입력창 옆에서 워크스페이스를 선택하세요.",
  "chat.session.searchPlaceholder": "세션 제목 검색",
  "chat.session.noMatchesTitle": "일치하는 세션이 없습니다",
  "chat.session.noMatchesDescription": "제목에 「{{query}}」이(가) 포함된 세션이 없습니다.",
  "chat.session.clearSearch": "검색 지우기",
  "chat.session.expandGroup": "{{label}} 펼치기",
  "chat.session.collapseGroup": "{{label}} 접기",
  "chat.session.pendingPermissionBadge": "승인 대기 {{count}}",
  "chat.session.runningBadge": "실행 중 {{count}}",
  "chat.session.deleteTitle": "세션 「{{title}}」을(를) 삭제할까요?",
  "chat.session.renameInputAria": "세션 제목",
  "chat.session.confirmRenameAria": "이름 변경 확인",
  "chat.session.messageCount": "{{count}}개",
  "chat.session.waitingPermission": "승인 대기",
  "chat.session.runningLabel": "실행 중",
  "chat.session.running": "실행 중",
  "chat.session.queuedCount": "{{count}}개 전송 대기",
  "chat.session.unpin": "고정 해제",
  "chat.session.pin": "고정",
  "chat.session.rename": "이름 변경",
  "chat.session.share": "세션 내보내기",
  "chat.session.multiSelect": "다중 선택",
  "chat.session.deleteSession": "세션 삭제",
  "chat.session.loadingAria": "세션 목록 불러오는 중",
  "chat.session.showMore": "더 보기 ({{count}}개 남음)",

  // ---------------------------------------------------------------------------
  // 사고 / 도구 카드
  // ---------------------------------------------------------------------------
  "chat.thinking.title": "사고 과정",
  "chat.process.title": "과정 분석",
  "chat.process.running": "분석 중",
  "chat.thinking.running": "생각 중",
  "chat.tool.collapse": "접기",
  "chat.tool.expandAll": "모두 펼치기",
  "chat.tool.copiedFull": "전체 내용이 복사되었습니다",
  "chat.tool.copyFull": "전체 내용 복사",
  "chat.tool.status.failed": "실패",
  "chat.tool.status.done": "완료",
  "chat.tool.status.running": "진행 중",
  "chat.tool.status.pending": "미완료",
  "chat.tool.fileCount": "파일 {{count}}개",
  "chat.tool.input": "입력",
  "chat.tool.error": "오류",
  "chat.tool.output": "출력",
  "chat.tool.images": "이미지",
  "chat.tool.imageAlt": "도구 출력 이미지 {{index}}",
  "chat.subagent.title": "위임 에이전트",
  "chat.subagent.parallel": "{{count}}개 병렬 실행",
  "chat.subagent.main": "메인 세션",
  "chat.subagent.detail": "상세",
  "chat.subagent.detailTitle": "서브 에이전트 실행",
  "chat.subagent.status.running": "실행 중",
  "chat.subagent.status.completed": "완료됨",
  "chat.subagent.status.stopped": "중지됨",
  "chat.subagent.status.failed": "실패",
  "chat.subagent.result": "결과 요약",
  "chat.subagent.prompt": "작업 설명",
  "chat.subagent.process": "실행 과정",
  "chat.subagent.taskType": "서브 에이전트 유형",
  "chat.subagent.model": "모델",
  "chat.subagent.agentId": "에이전트 ID",
  "chat.subagent.duration": "소요 시간",
  "chat.subagent.loadingTranscript": "실행 과정 불러오는 중…",
  "chat.subagent.noTranscript": "실행 과정 기록이 없습니다",
  "chat.subagent.loadFailed": "실행 과정을 불러오지 못했습니다",
  "chat.subagent.seconds": "{{count}}초",
  "chat.subagent.minutes": "{{minutes}}분 {{seconds}}초",
  "chat.toolDiff.changedFallback": "변경",
  "chat.toolDiff.hiddenLines": "… {{count}}줄 접힘",

  // ---------------------------------------------------------------------------
  // 이미지 첨부
  // ---------------------------------------------------------------------------
  "chat.image.clipboardName": "클립보드 이미지",
  "chat.image.error.readNamed": "이미지 「{{name}}」을(를) 읽을 수 없습니다",
  "chat.image.error.encodeFailed": "이미지 인코딩 실패",
  "chat.image.error.readFailed": "이미지 읽기 실패",
  "chat.image.error.unsupportedType": "PNG / JPEG / WebP / GIF 이미지만 지원합니다",
  "chat.image.error.invalidDimensions": "이미지 크기가 비정상적이어서 전송할 수 없습니다",
  "chat.image.error.canvasUnsupported": "현재 환경에서는 이미지 처리를 지원하지 않습니다",
  "chat.image.error.tooLarge": "이미지가 너무 큽니다. 압축 후 다시 전송하세요",

 // ---------------------------------------------------------------------------
  // 메인 프로세스 세션 IPC
  // ---------------------------------------------------------------------------
  "chat.session.error.invalidModelId": "잘못된 모델 ID",
  "chat.session.error.unknownAgent": "알 수 없는 Agent: {{agentId}}",
  "chat.session.error.projectNotFound": "프로젝트가 존재하지 않습니다",
  "chat.session.error.titleEmpty": "세션 제목은 비울 수 없습니다",
  "chat.session.error.titleTooLong": "세션 제목은 120자를 초과할 수 없습니다",
  "chat.session.error.sessionNotFound": "세션이 존재하지 않습니다",
  "chat.session.error.nothingToExport": "이 세션에는 아직 내보낼 내용이 없습니다",
  "chat.session.error.cannotSetPermissionMode":
    "워크플로 / Issue 세션에서는 권한 모드를 수정할 수 없습니다",
  "chat.session.error.issueCannotSetPermissionMode":
    "Issue 세션에서는 권한 모드를 수정할 수 없습니다",
  "chat.session.error.permissionModeEmpty": "권한 모드는 비울 수 없습니다",
  "chat.session.error.permissionModeInvalid": "잘못된 권한 모드",
  "chat.session.error.cannotSetModel": "워크플로 / Issue 세션에서는 모델을 수정할 수 없습니다",
  "chat.session.error.issueCannotSetModel": "Issue 세션에서는 모델을 수정할 수 없습니다",
  "chat.session.error.invalidEffortLevel": "잘못된 추론 수준: {{value}}",
  "chat.session.error.cannotSetEffort": "워크플로 / Issue 세션은 추론 수준을 변경할 수 없습니다",
  "chat.session.error.issueCannotSetEffort": "Issue 세션은 추론 수준을 변경할 수 없습니다",
  "chat.session.error.cannotSwitchWorkspace": "워크플로 / Issue 세션에서는 워크스페이스를 전환할 수 없습니다",
  "chat.session.error.importHistoryFailed":
    "워크스페이스를 전환하기 전에 이전 세션 기록을 가져오지 못했습니다: {{error}}",
  "chat.session.error.runningCannotSwitchWorkspace":
    "세션이 실행 중입니다. 먼저 중지한 후 워크스페이스를 전환하세요",
  "chat.session.marker.switchedWorkspace":
    "워크스페이스 「{{name}}」으로(로) 전환되었습니다. 위의 대화는 이전 대화이며 새 워크스페이스의 컨텍스트에 포함되지 않습니다.",
  "chat.session.marker.unboundWorkspace":
    "워크스페이스 연결이 해제되어 이후 대화는 기본 디렉터리를 사용합니다. 위의 대화는 이전 대화이며 새 컨텍스트에 포함되지 않습니다.",

  // ---------------------------------------------------------------------------
  // 대화 store
  // ---------------------------------------------------------------------------
  "chat.store.error.runningSwitchProject": "세션이 실행 중입니다. 먼저 중지한 후 프로젝트를 전환하세요",
  "chat.store.toast.workspaceSwitchedQueueCleared": "워크스페이스가 전환되어 대기 메시지가 비워졌습니다",
  "chat.store.error.pinFailed": "고정 상태 저장 실패, 다시 시도하세요",
  "chat.store.error.deleteFailed": "삭제 실패, 세션이 목록에 남아 있습니다",
  "chat.store.error.noAgent":
    "사용 가능한 Agent가 감지되지 않았습니다. 먼저 설치하거나 Agent 설정에서 선택하세요",
  "chat.store.error.noRetrySession": "다시 시도할 세션이 없습니다",
  "chat.store.error.retryWhileRunning": "현재 세션이 아직 실행 중입니다. 이번 턴이 끝난 후 다시 시도하세요",
  "chat.store.error.retryReplyNotFound": "다시 시도할 답변을 찾을 수 없습니다",
  "chat.store.error.retryUserMessageNotFound": "다시 시도할 사용자 메시지를 찾을 수 없습니다",
  "chat.store.error.retryImagesUnreadable":
    "원본 메시지의 이미지를 다시 읽을 수 없습니다. 이미지를 다시 첨부한 후 전송하세요",
  // ---------------------------------------------------------------------------
  // 表情选择器
  // ---------------------------------------------------------------------------
  "chat.emoji.button": "이모지",
  "chat.emoji.title": "이모지",
  "chat.emoji.searchPlaceholder": "이모지 검색",
  "chat.emoji.empty": "일치하는 이모지가 없습니다",
  "chat.emoji.category.smileys": "표정",
  "chat.emoji.category.gestures": "손짓",
  "chat.emoji.category.symbols": "하트와 기호",
  "chat.emoji.category.nature": "동물과 자연",
  "chat.emoji.category.foods": "음식과 음료",
  "chat.emoji.category.activity": "활동",
  "chat.emoji.category.objects": "사물",
  "chat.mention.button": "멤버 멘션",
  "chat.mention.referenceButton": "콘텐츠 참조",
} as const;
