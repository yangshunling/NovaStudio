<h1 align="center">
  <a href="https://github.com/yangshunling/NovaStudio"><img src="resources/logo.png" alt="Nova Studio" width="40" valign="middle" /></a> Nova Studio
</h1>

<p align="center">
  <a href="https://github.com/yangshunling/NovaStudio/releases"><img src="https://img.shields.io/github/v/release/yangshunling/NovaStudio?style=flat&amp;label=version&amp;color=2EA44F" alt="최신 버전" /></a>
  <img src="https://img.shields.io/badge/platform-Windows-0078D4?style=flat&amp;logo=windows&amp;logoColor=white" alt="플랫폼: Windows" />
  <img src="https://img.shields.io/badge/license-MIT-F59E0B?style=flat" alt="라이선스: MIT" />
</p>

<p align="center">
  <sub><a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <b>한국어</b> · <a href="README.ja.md">日本語</a></sub>
</p>

<h3 align="center"><a href="https://github.com/yangshunling/NovaStudio/releases"><ins>Windows 버전 다운로드</ins></a></h3>

<p align="center"><sub>v0.9.0 얼리 액세스 · macOS / Linux 설치 패키지는 아직 제공하지 않습니다</sub></p>

<p align="center">
  <a href="resources/preview/封面.png"><img src="resources/preview/封面.png" alt="Nova Studio 브랜드 커버: 창 하나로 AI 디지털 팀 전체를 관리" width="960" /></a>
</p>

<p align="center">
  <strong>로컬 우선 AI 디지털 팀 워크벤치.</strong><br>
  일회성 대화를 재사용 가능한 역할, 오케스트레이션 가능한 워크플로, 추적 가능한 산출물로 축적합니다.
</p>

<p align="center">
  <a href="#session">세션 워크스페이스</a> · <a href="#workflow">워크플로</a> · <a href="#employees">디지털 직원</a> · <a href="#assets">자산</a> · <a href="#workspace">워크스페이스</a> · <a href="#automation">자동화 작업</a> · <a href="#local-first">로컬 우선</a> · <a href="#quick-start">빠른 시작</a> · <a href="#docs">문서</a>
</p>

---

<a name="session"></a>

## 01 · 세션 워크스페이스

여러 세션을 병렬로 실행하고, 기록은 그대로 보관되어 재시작 후에도 다시 볼 수 있습니다.

<p align="center"><a href="resources/preview/Nova夜.png"><img src="resources/preview/Nova夜.png" alt="세션 워크스페이스: 왼쪽 세션 목록, 가운데 대화와 도구 호출, 오른쪽 파일 트리와 Git" width="100%"></a></p>

<p align="center"><sub>병렬 세션 · 사고 과정과 도구 호출 펼치기 · 오른쪽 파일 트리, Git, 터미널</sub></p>

- 사고 과정, 도구 호출, 답변을 스트리밍으로 표시합니다.
- Markdown, 표, 코드 하이라이트를 지원합니다.
- 세션 단위 권한 모드와 도구 승인을 지원합니다.
- 이미지를 붙여넣기, 드래그, 선택으로 추가할 수 있습니다.

<a name="workflow"></a>

## 02 · 워크플로

노드는 디지털 직원을 참조하고, 연결선이 순서를 결정합니다. 분기는 병렬로 실행되고 합류 지점에서 모이며, 각 단계의 결과와 산출물은 저장됩니다.

<p align="center"><a href="resources/preview/工作流.png"><img src="resources/preview/工作流.png" alt="워크플로 캔버스: 요구사항 정리, 아키텍처 설계, 프런트엔드/백엔드 병렬 구현, 코드 리뷰, 회귀 테스트" width="100%"></a></p>

<p align="center"><sub>요구사항 정리 → 아키텍처 설계 → 프런트엔드 / 백엔드 병렬 구현 → 코드 리뷰 → 회귀 테스트 → 종료</sub></p>

- 시각화 캔버스: 드래그, 확대/축소, 자동 배치, 실행 취소/다시 실행.
- 병렬 분기, 합류, 실패 처리를 지원합니다.
- 사람 검토 게이트를 지원하며, 수정 후 이어서 실행할 수 있습니다.
- 캔버스 내 디버깅과 실행 기록·산출물 추적을 지원합니다.

<a name="employees"></a>

## 03 · 디지털 직원

페르소나, 책임, 사용 가능한 역량을 한 번 정의하고 여러 곳에서 재사용합니다.

<p align="center"><a href="resources/preview/数字员工.png"><img src="resources/preview/数字员工.png" alt="디지털 직원 카드: 아바타, 직책, 책임, 연결된 MCP, Skill, 지식 베이스" width="100%"></a></p>

<p align="center"><sub>아키텍트 · 프로덕트 매니저 · 요구사항 분석가 · 프런트엔드 / 백엔드 엔지니어 · 테스트 엔지니어 · 데이터 분석가 · 코드 리뷰어</sub></p>

- 세션에서 `@`로 이번 턴의 응답자를 선택합니다.
- 워크플로 노드는 디지털 직원을 직접 참조하므로 중복 설정이 없습니다.
- 직원에 MCP, Skill, 지식 베이스를 연결하고 한 번에 활성화하거나 비활성화할 수 있습니다.

<a name="assets"></a>

## 04 · 자산

Skill, MCP, 지식 베이스, 프롬프트를 재사용 가능한 자산으로 축적하고, 필요에 따라 디지털 직원에 연결합니다.

<p align="center"><a href="resources/preview/MCP.png"><img src="resources/preview/MCP.png" alt="MCP 서비스 카드: transport, 주소, 설명, 해당 서비스를 참조하는 직원 수" width="100%"></a></p>

<p align="center"><sub>MCP · stdio / HTTP / SSE 통합 관리</sub></p>

- MCP: stdio / HTTP / SSE 세 가지 서비스를 한곳에서 관리.
- Skill: 전역 스킬 생성, 편집, 삭제.
- 지식 베이스: Markdown 자료를 디렉터리별로 관리하고 필요할 때 검색해 컨텍스트에 주입.
- 프롬프트: 자주 쓰는 지시문을 저장하고 입력창에서 `#`로 참조.

<a name="workspace"></a>

## 05 · 워크스페이스

Nova를 떠나지 않고도 오른쪽에 파일 트리, Git 상태, 터미널이 상시 표시됩니다.

<p align="center"><a href="resources/preview/工作区.png"><img src="resources/preview/工作区.png" alt="워크스페이스: 변경 목록, diff, 브랜치, 커밋" width="100%"></a></p>

<p align="center"><sub>변경 목록 · diff · 브랜치와 커밋을 같은 콘솔에서</sub></p>

- 파일 트리는 상시 표시되며 필요할 때 펼치고, 미리보기는 읽기 전용입니다.
- 변경 목록, diff, 브랜치 전환, 커밋을 같은 콘솔에서 처리합니다.
- 터미널은 대화와 나란히 표시되며 Nova를 떠날 필요가 없습니다.

<a name="automation"></a>

## 06 · 자동화 작업과 트리거

자연어 작업과 예약 워크플로가 하나의 자동화 계층을 공유합니다. 작업은 자동으로 실행되고, 트리거는 시간 규칙에 따라 워크플로를 시작합니다.

<p align="center"><a href="resources/preview/触发器.png"><img src="resources/preview/触发器.png" alt="트리거 카드: 매일, 매주, 간격 규칙, 다음 실행 시간, 연결된 워크플로" width="100%"></a></p>

<p align="center"><sub>매일 / 매주 / 간격 트리거 · 다음 실행 시간을 한눈에 · 트리거 하나에 여러 워크플로 연결</sub></p>

- 보드형 작업 관리로 작업 상태를 한눈에 볼 수 있습니다.
- 각 작업의 실행 상세를 확인할 수 있습니다.
- 트리거는 매일, 매주, 간격 규칙을 지원하며 언제든 활성화하거나 비활성화할 수 있습니다.

<a name="local-first"></a>

## 로컬 우선

당신의 코드, 자료, 대화 기록은 어떤 Nova 클라우드 서비스에도 저장되지 않습니다. 모든 상태는 당신의 기기에 남습니다.

Nova 클라우드 계정, 모델 호스팅, 지식 베이스 벡터화, 다중 사용자 협업, 권한 시스템은 제공하지 않습니다 — 단일 기기, 단일 사용자, 로컬 우선.

<a name="quick-start"></a>

## 빠른 시작

### 설치 및 사용

1. **Nova Studio 설치** — [Releases](https://github.com/yangshunling/NovaStudio/releases)에서 Windows 설치 패키지를 내려받거나, 아래 안내대로 소스에서 실행합니다.
2. **Nova Studio 실행** — 로컬 Claude Code를 자동으로 감지합니다.
3. **Claude Code 설치** — 설치가 감지되지 않으면 원클릭 설치를 클릭합니다.
4. **세션 시작** — 바로 대화를 시작하고, 파일 접근이 필요할 때 워크스페이스를 연결합니다.
5. **직원 생성** — 페르소나와 책임을 입력하고 MCP, Skill, 지식 베이스를 선택합니다.
6. **워크플로 구성** — 캔버스에 노드를 끌어놓고 병렬과 검토를 설정한 뒤 '디버그'를 클릭합니다.

### 소스에서 실행

Node.js 20+와 npm 9+가 필요합니다. 패키징 스크립트는 현재 Windows만 대상으로 합니다.

```bash
npm install           # 의존성 설치
npm run dev           # 개발 모드: 핫 리로드 창
npm run build         # out/로 빌드
npm run package:win   # Windows 설치 패키지를 release/에 패키징
```

<a name="docs"></a>

## 문서

제품 포지셔닝, 아키텍처 결정, 구현 세부 사항을 다루는 28편의 엔지니어링 문서입니다.

| 그룹 | 문서 |
|---|---|
| 제품과 아키텍처 | [제품 포지셔닝과 기능 전경](docs/00-产品定位与功能全景.md) · [기술 스택과 프로젝트 구조](docs/01-技术栈与工程结构.md) · [시스템 아키텍처와 주요 결정](docs/02-系统架构与关键决策.md) · [데이터 모델과 데이터베이스](docs/03-数据模型与数据库.md) · [IPC 계약 레퍼런스](docs/04-IPC契约参考.md) |
| 런타임 | [Agent 런타임 추상화](docs/05-Agent运行时抽象.md) · [Claude Code 어댑터 계층](docs/06-Claude-Code适配层.md) · [세션과 채팅 서브시스템](docs/07-会话与聊天子系统.md) · [Claude Code CLI 파라미터 레퍼런스](docs/27-Claude-Code-CLI参数参考.md) |
| 워크플로 | [그래프 모델과 검증](docs/08-工作流-图模型与校验.md) · [스케줄링과 실행](docs/09-工作流-调度与执行.md) · [리뷰, 이어서 실행, 산출물](docs/10-工作流-审核续跑与产物.md) |
| 역량 자산 | [디지털 직원과 역량 바인딩](docs/11-数字员工与能力绑定.md) · [MCP 서비스 관리](docs/12-MCP服务管理.md) · [Skill 스킬 관리](docs/13-Skill技能管理.md) · [지식 베이스와 전체 텍스트 검색](docs/14-知识库与全文检索.md) · [태스크 센터와 트리거](docs/16-任务中心与触发器.md) |
| 개인 업무 | [할 일, 프롬프트, 주간 보고](docs/26-待办提示词与周报.md) |
| 워크스페이스와 UI | [워크스페이스: 파일, Git, 터미널](docs/15-工作区-文件-Git-终端.md) · [프런트엔드 아키텍처와 상태 관리](docs/17-前端架构与状态管理.md) · [페이지와 인터랙션 스펙](docs/18-页面与交互规格.md) · [디자인 시스템과 스킨](docs/19-设计系统与皮肤.md) · [설정과 Agent 구성](docs/20-设置与Agent配置.md) · [워크스페이스 디자인 언어](docs/25-工作区设计语言.md) |
| 엔지니어링 보증 | [보안과 데이터 격리](docs/21-安全与数据隔离.md) · [빌드, 패키징, 릴리스, 업데이트](docs/22-构建打包发布与更新.md) · [테스트와 품질 보증](docs/23-测试与质量保障.md) · [복제 구현 가이드](docs/24-复刻实施指南.md) |

## 로드맵

### 완료

- [x] Claude Code 통합 세션 워크벤치
- [x] 디지털 직원: 페르소나, MCP, Skill, 지식 베이스
- [x] 워크플로 시각화 오케스트레이션, 병렬 분기, 사람 검토
- [x] 캔버스 내 디버깅, 실행 기록, 산출물 추적
- [x] MCP, Skill, 지식 베이스, 프롬프트 통합 관리
- [x] 트리거와 자연어 태스크 센터
- [x] 워크스페이스 파일, Git, 터미널
- [x] 중단 복구와 체크포인트 이어서 실행
- [x] 지식 베이스 문서 온라인 편집

### 다음

- [ ] 직원 기억
- [ ] AI 팀
- [ ] 지능형 조직

## 커뮤니티와 지원

- **위챗**: QR 코드를 스캔해 작성자 위챗을 추가하고, 문제를 알리거나 사용 경험을 나눠 주세요.

  <img src="resources/preview/wechat-qr.png" alt="작성자 위챗 QR 코드" width="160" />

- **피드백과 아이디어**: 사용 중 문제가 있거나 기능 제안이 있나요? [Issue 제출](https://github.com/yangshunling/NovaStudio/issues)을 환영합니다.
- **응원하기**: 이 저장소에 [Star](https://github.com/yangshunling/NovaStudio)를 눌러 주시고 앞으로의 업데이트를 지켜봐 주세요.

## 라이선스

Nova Studio는 자유 오픈소스 소프트웨어이며 [MIT 라이선스](LICENSE)를 따릅니다.
