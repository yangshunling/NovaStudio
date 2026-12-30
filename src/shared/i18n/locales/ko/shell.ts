import type { shell as zh } from "../zh-CN/shell.ts";

/** shell dictionary (ko) */
export const shell: Record<keyof typeof zh, string> = {
  // ---------------------------------------------------------------------------
  // 공통 셸 / UI 컴포넌트
  // ---------------------------------------------------------------------------
  "shell.action.close": "닫기",
  "shell.action.refresh": "새로 고침",
  "shell.action.confirmDelete": "삭제 확인",
  "shell.action.copyCode": "코드 복사",
  "shell.action.copied": "복사됨",
  "shell.action.expandOptions": "후보 펼치기",
  "shell.action.dismissToast": "알림 닫기",
  "shell.action.goManageWorkspaces": "워크스페이스 관리로 이동",

  "shell.combobox.noMatch": "일치하는 항목 없음",
  "shell.combobox.noMatchFreeText":
    "일치하는 항목이 없습니다. 사용자 지정 값을 직접 입력할 수 있습니다",
  "shell.select.placeholder": "선택하세요",
  "shell.select.empty": "선택할 항목이 없습니다",
  "shell.noWorkspace.title": "아직 워크스페이스가 없습니다",
  "shell.running": "실행 중",
  "shell.toggle.enabled": "활성화됨",
  "shell.toggle.disabled": "비활성화됨",

  "shell.errorBoundary.title": "인터페이스 오류 발생",
  "shell.errorBoundary.description":
    "인터페이스 레이어의 렌더링 오류입니다. 세션과 설정 데이터는 메인 프로세스에 보관되므로 새로 고치면 복구됩니다.",

  "shell.markdown.imageLoadFailed": "이미지를 불러올 수 없습니다: {{target}}",
  "shell.markdown.copyFailed": "복사에 실패했습니다. 코드를 직접 선택하세요",

  // ---------------------------------------------------------------------------
  // 명령 팔레트
  // ---------------------------------------------------------------------------
  "shell.commandPalette.ariaLabel": "명령 팔레트",
  "shell.commandPalette.searchLabel": "명령 또는 페이지 검색",
  "shell.commandPalette.searchPlaceholder": "페이지 또는 동작 검색…",
  "shell.commandPalette.listLabel": "명령 목록",
  "shell.commandPalette.empty": "일치하는 페이지 또는 동작이 없습니다",
  "shell.commandPalette.newSession.label": "새 세션",
  "shell.commandPalette.newSession.hint":
    "대화 페이지로 돌아가 입력 상자에 포커스",
  "shell.commandPalette.openSettings.label": "설정 열기",
  "shell.commandPalette.openSettings.hint":
    "일반 / 모양 / 정보 및 업데이트",
  "shell.commandPalette.nav.chat.label": "세션 관리",
  "shell.commandPalette.nav.chat.hint": "대화 및 세션 기록",
  "shell.commandPalette.nav.todos.label": "할 일",
  "shell.commandPalette.nav.todos.hint": "작업 목록 및 주간 보고",
  "shell.commandPalette.nav.workspaces.label": "워크스페이스",
  "shell.commandPalette.nav.workspaces.hint": "파일, Git, 터미널",
  "shell.commandPalette.nav.workflow.label": "워크플로",
  "shell.commandPalette.nav.workflow.hint": "편집 캔버스 및 실행 기록",
  "shell.commandPalette.nav.triggers.label": "트리거",
  "shell.commandPalette.nav.triggers.hint": "예약 및 이벤트 바인딩",
  "shell.commandPalette.nav.issues.label": "Issues",
  "shell.commandPalette.nav.issues.hint": "보드 및 실행 기록",
  "shell.commandPalette.nav.employees.label": "디지털 직원",
  "shell.commandPalette.nav.employees.hint": "페르소나, 스킬, 역량 바인딩",
  "shell.commandPalette.nav.mcp.label": "MCP",
  "shell.commandPalette.nav.mcp.hint": "서비스 정의 및 가져오기",
  "shell.commandPalette.nav.skills.label": "SKILL",
  "shell.commandPalette.nav.skills.hint": "스킬 파일 관리",
  "shell.commandPalette.nav.prompts.label": "프롬프트",
  "shell.commandPalette.nav.prompts.hint": "자주 쓰는 프롬프트 라이브러리",
  "shell.commandPalette.nav.knowledge.label": "지식 베이스",
  "shell.commandPalette.nav.knowledge.hint": "문서 및 전체 텍스트 검색",
  "shell.commandPalette.nav.agents.label": "Agent 설정",
  "shell.commandPalette.nav.agents.hint": "모델 및 실행 설정",
  "shell.commandPalette.nav.usage.label": "사용량 통계",
  "shell.commandPalette.nav.usage.hint": "Token 및 비용 분석",

  // ---------------------------------------------------------------------------
  // 렌더러 유틸리티 / 저장되지 않은 변경 보호 / 상태
  // ---------------------------------------------------------------------------
  "shell.utils.untitled": "제목 없음",
  "shell.utils.justNow": "방금",
  "shell.utils.minutesAgo": "{{count}}분 전",
  "shell.utils.hoursAgo": "{{count}}시간 전",
  "shell.utils.daysAgo": "{{count}}일 전",
  "shell.utils.truncated": "{{text}}\n\n…(총 {{count}}자, 잘림)",
  "shell.errors.unknown": "알 수 없는 오류가 발생했습니다",

  "shell.unsavedGuard.summaryMany":
    "{{shown}} 등 {{count}}곳이 저장되지 않았습니다. 떠나면 이 변경 사항이 사라집니다.",
  "shell.unsavedGuard.summaryOne":
    "{{shown}}이(가) 저장되지 않았습니다. 떠나면 이 변경 사항이 사라집니다.",
  "shell.unsavedGuard.currentContent": "현재 편집 내용",
  "shell.unsavedGuard.title": "저장되지 않은 변경 사항",
  "shell.unsavedGuard.confirm": "버리고 떠나기",
  "shell.unsavedGuard.cancel": "계속 편집",
  "shell.unsavedGuard.saveFailed": "저장 실패",

  "shell.terminal.defaultName": "터미널",
  "shell.updater.available":
    "새 버전 v{{version}}이(가) 있습니다. “설정 → 정보 및 업데이트”에서 다운로드하세요.",

  // ---------------------------------------------------------------------------
  // 스킨 및 글꼴 프리셋
  // ---------------------------------------------------------------------------
  "shell.skin.obsidian.name": "Nova · 옵시디언",
  "shell.skin.obsidian.description": "순수 블랙 OLED, 무왜곡 흑연, 블루",
  "shell.skin.obsidian-dark.name": "Nova · 옵시디언 다크",
  "shell.skin.obsidian-dark.description": "중성 흑연 블랙, 스모크 매트 표면, 코발트 블루",
  "shell.skin.daylight-crystal.name": "Nova · 데이라이트 크리스탈",
  "shell.skin.daylight-crystal.description": "쿨 슬레이트 주광, 코발트 블루, 이중 쿨 소프트 섀도",
  "shell.skin.warm-alabaster.name": "Nova · 웜 알라바스터",
  "shell.skin.warm-alabaster.description": "따뜻한 화이트 페이퍼, 테라코타 레드, 화보풍 부드러운 빛",

  "shell.fontPreset.system": "시스템 기본값",
  "shell.fontPreset.yahei": "Microsoft YaHei",
  "shell.fontPreset.mono": "고정폭",
  "shell.fontPreset.sourceHan": "Source Han Sans",
  "shell.fontPreset.simsun": "SimSun",
  "shell.fontPreset.kaiti": "KaiTi",

  // ---------------------------------------------------------------------------
  // 메인 프로세스
  // ---------------------------------------------------------------------------
  "shell.main.contextMenu.copy": "복사",
  "shell.main.contextMenu.cut": "잘라내기",
  "shell.main.contextMenu.paste": "붙여넣기",
  "shell.main.contextMenu.selectAll": "모두 선택",
  "shell.main.trigger.titleRequired": "트리거 제목을 입력하세요",
  "shell.main.ipc.windowClosedDeny":
    "Nova 창이 닫혀 도구 승인을 확인할 수 없어 도구 호출을 자동으로 거부했습니다.",
  "shell.main.updater.devDisabled":
    "개발 모드에서는 업데이트를 확인하지 않으며 패키징 후 설치하면 적용됩니다.",
  "shell.main.db.notInitialized": "데이터베이스가 아직 초기화되지 않았습니다",
  "shell.main.db.schemaTooNew":
    "데이터베이스 schema 버전 {{version}}이(가) 현재 앱이 지원하는 {{supported}}보다 높습니다. Nova Studio를 업그레이드한 후 다시 시도하세요.",
  "shell.main.db.unnamedSkill": "제목 없는 스킬",
  "shell.main.db.unnamedMcp": "제목 없는 MCP",
  "shell.main.db.newSessionTitle": "새 세션",
  "shell.main.db.defaultNodeName": "노드 {{index}}",
  "shell.main.attachments.unsupportedImageType":
    "지원하지 않는 이미지 유형: {{mediaType}}",
  "shell.main.attachments.emptyImage": "이미지 내용이 비어 있습니다",
  "shell.main.ids.invalid": "잘못된 {{label}} id: {{id}}",
  "shell.main.ids.label.session": "세션",
  "shell.main.session.unknownAgent": "알 수 없는 Agent: {{agentId}}",
  "shell.main.session.titlePurpose": "세션 제목 자동 생성",
  "shell.main.lifecycle.stepTimeout": "{{ms}}ms 초과",

  // ---------------------------------------------------------------------------
  // 세션 내보내기 (Markdown 전사)
  // ---------------------------------------------------------------------------
  "shell.transcript.untitledSession": "제목 없는 세션",
  "shell.transcript.unknownEmployee": "알 수 없는 직원",
  "shell.transcript.meta.sessionId": "- 세션 ID: `{{id}}`",
  "shell.transcript.meta.createdAt": "- 생성 시간: {{time}}",
  "shell.transcript.meta.updatedAt": "- 마지막 업데이트: {{time}}",
  "shell.transcript.meta.cwd": "- 작업 디렉터리: `{{path}}`",
  "shell.transcript.meta.agent": "- Agent: {{name}}",
  "shell.transcript.meta.employee": "- 디지털 직원: {{name}}",
  "shell.transcript.meta.messageCount": "- 메시지 수: {{count}}",
  "shell.transcript.headerNote":
    "> Nova Studio에서 내보냈으며 전체 대화, 사고 과정, 도구 호출 기록을 포함합니다.",
  "shell.transcript.emptyMessages": "_이 세션에는 아직 내보낼 메시지가 없습니다._",
  "shell.transcript.defaultFileName": "세션 내보내기",
  "shell.transcript.role.user": "사용자",
  "shell.transcript.role.system": "시스템",
  "shell.transcript.role.assistant": "어시스턴트",
  "shell.transcript.role.assistantNamed": "어시스턴트 · {{name}}",
  "shell.transcript.thinkingSummary": "사고 과정",
  "shell.transcript.eventError": "> **오류**: {{message}}",
  "shell.transcript.eventWarning": "> **알림**: {{message}}",
  "shell.transcript.usage":
    "> 사용량: 입력 {{input}} / 출력 {{output}} tokens{{cost}}",
  "shell.transcript.imagesAttached":
    "> 이미지 {{count}}장 첨부됨(내보낸 파일에는 포함되지 않음).",
  "shell.transcript.noExportableContent": "_（이 메시지에는 내보낼 내용이 없습니다）_",
  "shell.transcript.reference.kind.file": "파일",
  "shell.transcript.reference.kind.session": "세션",
  "shell.transcript.reference.kind.tool": "도구",
  "shell.transcript.reference.kind.skill": "스킬",
  "shell.transcript.reference.kind.knowledge": "지식 베이스",
  "shell.transcript.reference": "> 참조 {{kind}}: {{name}}",
  "shell.transcript.toolCall": "**도구 호출 · `{{name}}`**",
  "shell.transcript.toolTarget": "작업 대상: `{{target}}`",
  "shell.transcript.toolResult": "**도구 결과 · `{{name}}`**{{failed}}",
  "shell.transcript.toolFailed": "（실패）",
  "shell.transcript.toolImages":
    "> 도구가 이미지 {{count}}장을 반환했습니다(내보낸 파일에는 포함되지 않음).",
  "shell.transcript.truncated":
    "{{text}}\n…(내용이 길어 잘림; 원문 {{count}}자)",
  "shell.main.windowNotReady": "창이 준비되지 않았습니다",
};
