<h1 align="center">
  <a href="https://github.com/yangshunling/NovaStudio"><img src="../../resources/logo.png" alt="Nova Studio" width="40" valign="middle" /></a> Nova Studio
</h1>

<p align="center">
  <a href="https://github.com/yangshunling/NovaStudio/releases"><img src="https://img.shields.io/github/v/release/yangshunling/NovaStudio?style=flat&amp;label=version&amp;color=2EA44F" alt="최신 버전" /></a>
  <img src="https://img.shields.io/badge/Electron-31-47848F?style=flat&amp;logo=electron&amp;logoColor=white" alt="Electron: 31" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat&amp;logo=react&amp;logoColor=white" alt="React: 18" />
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D4?style=flat" alt="플랫폼: Windows, macOS, Linux" />
  <img src="https://img.shields.io/badge/license-MIT-F59E0B?style=flat" alt="라이선스: MIT" />
</p>

<p align="center">
  <a href="../../README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <b>한국어</b> · <a href="README.ja.md">日本語</a> · <a href="README.es.md">Español</a> · <a href="README.ru.md">Русский</a>
</p>

<h3 align="center"><a href="https://github.com/yangshunling/NovaStudio/releases"><ins>Nova Studio 다운로드</ins></a></h3>

<p align="center">Windows x64 · macOS(Intel / Apple Silicon) · Linux(AppImage / deb)</p>

<p align="center">
  <a href="../../resources/preview/封面.png"><img src="../../resources/preview/封面.png" alt="Nova Studio 브랜드 커버: 창 하나로 AI 디지털 팀 전체를 관리" width="100%" /></a>
</p>

<p align="center">
  <strong>로컬 우선 AI 디지털 팀 워크벤치.</strong><br>
  일회성 대화를 재사용 가능한 역할, 오케스트레이션 가능한 워크플로, 추적 가능한 산출물로 축적합니다.
</p>

<p align="center">
  <a href="#session">세션 워크스페이스</a> · <a href="#teams">디지털 팀</a> · <a href="#workflow">워크플로</a> · <a href="#employees">디지털 직원</a> · <a href="#assets">자산</a> · <a href="#workspace">워크스페이스</a> · <a href="#usage">사용량 통계</a> · <a href="#memory">기억 관리</a> · <a href="#local-first">로컬 우선</a>
</p>

---

<a name="session"></a>

## 01 · 세션 워크스페이스

여러 세션을 병렬로 실행하고, 기록은 그대로 보관되어 재시작 후에도 다시 볼 수 있습니다.

<p align="center"><a href="../../resources/preview/Nova夜.png"><img src="../../resources/preview/Nova夜.png" alt="세션 워크스페이스: 왼쪽 세션 목록, 가운데 대화와 도구 호출, 오른쪽 파일 트리와 Git" width="100%"></a></p>

<p align="center"><sub>병렬 세션 · 사고 과정과 도구 호출 펼치기 · 오른쪽 파일 트리, Git, 터미널</sub></p>

- 사고 과정, 도구 호출, 답변을 스트리밍으로 표시합니다.
- Markdown, 표, 코드 하이라이트를 지원합니다.
- 세션 단위 권한 모드와 도구 승인을 지원합니다.
- 이미지를 붙여넣기, 드래그, 선택으로 추가할 수 있습니다.

<a name="teams"></a>

## 02 · 디지털 팀

디지털 직원을 그룹에 초대해 그룹 채팅처럼 팀 전체에 요청을 맡기면 분배, 이어받기, 요약이 자동으로 처리됩니다.

<p align="center"><a href="../../resources/preview/数字团队.png"><img src="../../resources/preview/数字团队.png" alt="디지털 팀: 왼쪽 팀 목록, 가운데 @ 분배가 표시된 그룹 채팅, 오른쪽 워크스페이스 파일" width="100%"></a></p>

<p align="center"><sub>조정자 분배 · 멤버 순차 릴레이 · 공유 컨텍스트와 워크스페이스</sub></p>

- 범용 어시스턴트가 조정자 역할을 맡아 요청을 가장 적합한 멤버에게 먼저 연결하고 `@`로 분배합니다. 멤버가 마치면 자동으로 이어받아 다음 단계를 맡기거나 전체 완료 후 통합 요약합니다.
- 입력창에서 멤버를 직접 `@` 지정해 먼저 처리하게 할 수도 있으며, 완료 후 마찬가지로 범용 어시스턴트가 마무리합니다.
- 그룹 멤버는 같은 대화 컨텍스트를 공유하며 각자의 역할, 스킬, 도구, 기억으로 작업합니다.
- 멤버를 언제든 추가하거나 내보낼 수 있고, 새 멤버는 그룹의 전체 기록을 바로 볼 수 있습니다.
- 오른쪽에서 팀에 바인딩된 워크스페이스의 파일, Git, 터미널을 바로 확인합니다.

<a name="workflow"></a>

## 03 · 워크플로

노드는 디지털 직원을 참조하고, 연결선이 순서를 결정합니다. 분기는 병렬로 실행되고 합류 지점에서 모이며, 각 단계의 결과와 산출물은 저장됩니다.

<p align="center"><a href="../../resources/preview/工作流.png"><img src="../../resources/preview/工作流.png" alt="워크플로 캔버스: 요구사항 정리, 아키텍처 설계, 프런트엔드/백엔드 병렬 구현, 코드 리뷰, 회귀 테스트" width="100%"></a></p>

<p align="center"><sub>요구사항 정리 → 아키텍처 설계 → 프런트엔드 / 백엔드 병렬 구현 → 코드 리뷰 → 회귀 테스트 → 종료</sub></p>

- 시각화 캔버스: 드래그, 확대/축소, 자동 배치, 실행 취소/다시 실행.
- 병렬 분기, 합류, 실패 처리를 지원합니다.
- 사람 검토 게이트를 지원하며, 수정 후 이어서 실행할 수 있습니다.
- 캔버스 내 디버깅과 실행 기록·산출물 추적을 지원합니다.

<a name="employees"></a>

## 04 · 디지털 직원

페르소나, 책임, 사용 가능한 역량을 한 번 정의하고 여러 곳에서 재사용합니다.

<p align="center"><a href="../../resources/preview/数字员工.png"><img src="../../resources/preview/数字员工.png" alt="디지털 직원 카드: 아바타, 직책, 책임, 연결된 MCP, Skill, 지식 베이스" width="100%"></a></p>

<p align="center"><sub>아키텍트 · 프로덕트 매니저 · 요구사항 분석가 · 프런트엔드 / 백엔드 엔지니어 · 테스트 엔지니어 · 데이터 분석가 · 코드 리뷰어</sub></p>

- 세션에서 `@`로 이번 턴의 응답자를 선택합니다.
- 워크플로 노드는 디지털 직원을 직접 참조하므로 중복 설정이 없습니다.
- 직원에 MCP, Skill, 지식 베이스를 연결하고 한 번에 활성화하거나 비활성화할 수 있습니다.

<a name="assets"></a>

## 05 · 자산

Skill, MCP, 지식 베이스, 프롬프트를 재사용 가능한 자산으로 축적하고, 필요에 따라 디지털 직원에 연결합니다.

<p align="center"><a href="../../resources/preview/MCP.png"><img src="../../resources/preview/MCP.png" alt="MCP 서비스 카드: transport, 주소, 설명, 해당 서비스를 참조하는 직원 수" width="100%"></a></p>

<p align="center"><sub>MCP · stdio / HTTP / SSE 통합 관리</sub></p>

- MCP: stdio / HTTP / SSE 세 가지 서비스를 한곳에서 관리.
- Skill: 전역 스킬 생성, 편집, 삭제.
- 지식 베이스: Markdown 자료를 디렉터리별로 관리하고 필요할 때 검색해 컨텍스트에 주입.
- 프롬프트: 자주 쓰는 지시문을 저장하고 입력창에서 `@`로 참조.

<a name="workspace"></a>

## 06 · 워크스페이스

Nova를 떠나지 않고도 오른쪽에 파일 트리, Git 상태, 터미널이 상시 표시됩니다.

<p align="center"><a href="../../resources/preview/工作区.png"><img src="../../resources/preview/工作区.png" alt="워크스페이스: 변경 목록, diff, 브랜치, 커밋" width="100%"></a></p>

<p align="center"><sub>변경 목록 · diff · 브랜치와 커밋을 같은 콘솔에서</sub></p>

- 파일 트리는 상시 표시되며 필요할 때 펼치고, 미리보기는 읽기 전용입니다.
- 변경 목록, diff, 브랜치 전환, 커밋을 같은 콘솔에서 처리합니다.
- 터미널은 대화와 나란히 표시되며 Nova를 떠날 필요가 없습니다.

<a name="usage"></a>

## 07 · 사용량 통계

모든 대화, 워크플로, 자동화 실행이 로컬 사용량 원장에 기록됩니다.

<p align="center"><a href="../../resources/preview/用量统计.png"><img src="../../resources/preview/用量统计.png" alt="사용량 통계: 개요 지표, 토큰 소비 누적 차트, 토큰 구성, 시간대 히트맵, 세션 Top 랭킹" width="100%"></a></p>

<p align="center"><sub>구간 개요 · 토큰 추세와 구성 · 시간대 히트맵 · 세션 Top 랭킹</sub></p>

- 구간 개요: 토큰, 비용, 대화 턴, 캐시 읽기 비율을 오늘 / 최근 7일 / 최근 30일 / 최근 90일 / 전체 기준으로 표시.
- 추세와 구성: 토큰 유형별 누적 차트, 표 보기 전환 및 클릭 시 상세 내역 표시.
- 다차원 분석: 시간대 히트맵, 세션 Top 랭킹, 출처·디지털 직원·모델·워크스페이스별 순위.
- 필터와 내보내기: 출처·디지털 직원·모델로 필터링하고 Excel 상세 내역을 한 번에 내보내기.
- 비용은 CLI 보고 값을 우선 사용하며, 미보고 시 모델 단가로 추정.

<a name="memory"></a>

## 08 · 기억 관리

전역·프로젝트·직원 세 가지 기억을 한곳에서 관리합니다. 대화에서 자동으로 추출하고, 범위별로 필터링하며, 새 세션에 자동으로 주입합니다.

<p align="center"><a href="../../resources/preview/记忆管理.png"><img src="../../resources/preview/记忆管理.png" alt="기억 관리 개요: 전역·프로젝트·직원 기억 카드와 최근 업데이트된 기억" width="100%"></a></p>

<p align="center"><sub>개요 · 전역 / 프로젝트 / 직원 건수 · 최근 업데이트된 기억</sub></p>

- 세 가지 범위: 전역 사용자 선호, 작업 공간별 프로젝트 지식, 디지털 직원별 업무 규약.
- 매 턴 1 회 아카이브: 모델이 먼저 범위를 판단한 뒤 요약하고, 호스트가 검증·범위 간 중복 제거 후 해당 범위에 기록합니다.
- 검색과 필터: 프로젝트 기억은 작업 공간 + 차원, 직원 기억은 직원 + 차원, 전역 기억은 차원으로 필터링합니다.
- 한 줄 카드·고정 우선 정렬, 고정·편집·삭제와 모든 범위에 대한 새 기억 생성을 지원합니다.
- 주입 우선순위: 프로젝트 > 직원 > 전역, 범위별 예산과 세션 스냅샷은 독립적입니다.

<a name="local-first"></a>

## 로컬 우선

당신의 코드, 자료, 대화 기록은 어떤 Nova 클라우드 서비스에도 저장되지 않습니다. 모든 상태는 당신의 기기에 남습니다.

Nova 클라우드 계정, 모델 호스팅, 지식 베이스 벡터화, 다중 사용자 협업, 권한 시스템은 제공하지 않습니다 — 단일 기기, 단일 사용자, 로컬 우선.

<a name="quick-start"></a>

## 빠른 시작

### 설치 및 사용

1. **Nova Studio 설치** — [Releases](https://github.com/yangshunling/NovaStudio/releases)에서 사용 중인 플랫폼에 맞는 설치 패키지를 내려받거나, 아래 안내대로 소스에서 실행합니다.
2. **Nova Studio 실행** — 로컬 Claude Code를 자동으로 감지합니다.
3. **Claude Code 설치** — 설치가 감지되지 않으면 원클릭 설치를 클릭합니다.
4. **세션 시작** — 바로 대화를 시작하고, 파일 접근이 필요할 때 워크스페이스를 연결합니다.
5. **직원 생성** — 페르소나와 책임을 입력하고 MCP, Skill, 지식 베이스를 선택합니다.
6. **워크플로 구성** — 캔버스에 노드를 끌어놓고 병렬과 검토를 설정한 뒤 '디버그'를 클릭합니다.

### 소스에서 실행

Node.js 22+와 npm 9+가 필요합니다. 패키징 스크립트는 Windows / macOS / Linux를 지원하며, `v*` 태그를 푸시하면 GitHub Actions가 세 플랫폼을 모두 빌드해 게시합니다.

```bash
npm install           # 의존성 설치
npm run dev           # 개발 모드: 핫 리로드 창
npm run build         # out/로 빌드
npm run package:win   # Windows 설치 패키지를 release/에 패키징
npm run package:mac   # macOS dmg / zip을 release/에 패키징
npm run package:linux # Linux AppImage / deb를 release/에 패키징
```

<a name="docs"></a>

## 문서

제품 포지셔닝, 아키텍처 결정, 구현 세부 사항을 다루는 27편의 엔지니어링 문서입니다.

| 분류 | 문서 |
|---|---|
| 제품과 디자인 | [제품 포지셔닝과 기능 전경](../design/00-产品定位与功能全景.md) · [페이지와 인터랙션 스펙](../design/01-页面与交互规格.md) · [디자인 시스템과 스킨](../design/02-设计系统与皮肤.md) |
| 아키텍처 기반 | [기술 스택과 프로젝트 구조](../design/03-技术栈与工程结构.md) · [시스템 아키텍처와 주요 결정](../design/04-系统架构与关键决策.md) |
| 데이터와 IPC | [데이터 모델과 데이터베이스](../design/05-数据模型与数据库.md) · [IPC 계약 레퍼런스](../design/06-IPC契约参考.md) |
| 프런트엔드와 런타임 | [프런트엔드 아키텍처와 상태 관리](../design/07-前端架构与状态管理.md) · [Agent 런타임 추상화](../design/08-Agent运行时抽象.md) · [Claude Code 어댑터 계층](../design/09-Claude-Code适配层.md) |
| 세션과 팀 | [세션과 채팅 서브시스템](../design/10-会话与聊天子系统.md) · [할 일, 프롬프트, 주간 보고](../design/11-待办提示词与周报.md) · [AI 팀: 그룹 협업](../design/26-AI团队-群组协作.md) |
| 워크스페이스와 태스크 | [워크스페이스: 파일, Git, 터미널](../design/12-工作区-文件-Git-终端.md) · [태스크 센터와 트리거](../design/16-任务中心与触发器.md) |
| 워크플로 | [그래프 모델과 검증](../design/13-工作流-图模型与校验.md) · [스케줄링과 실행](../design/14-工作流-调度与执行.md) · [리뷰, 이어서 실행, 산출물](../design/15-工作流-审核续跑与产物.md) |
| 디지털 직원 | [디지털 직원과 역량 바인딩](../design/17-数字员工与能力绑定.md) |
| 역량 자산 | [MCP 서비스 관리](../design/18-MCP服务管理.md) · [Skill 스킬 관리](../design/19-Skill技能管理.md) · [지식 베이스와 전체 텍스트 검색](../design/20-知识库与全文检索.md) |
| 기억과 설정 | [Agent 메모리 시스템](../design/21-Agent记忆系统.md) · [설정과 Agent 구성](../design/22-设置与Agent配置.md) |
| 엔지니어링 보증 | [보안과 데이터 격리](../design/23-安全与数据隔离.md) · [빌드, 패키징, 릴리스, 업데이트](../design/24-构建打包发布与更新.md) · [테스트와 품질 보증](../design/25-测试与质量保障.md) |

## 로드맵

> 메뉴 이름은 사이드바와 동일합니다. 「계획 중」 항목은 탐색 중인 방향이며 릴리스 약속이 아닙니다.

| 메뉴 | 설명 | 상태 |
|---|---|---|
| 세션 관리 | 멀티 세션 병렬 실행, 스트리밍 출력·도구 승인·이미지·기록 재생 지원 | ✅ |
| 워크스페이스 | 파일 트리, Git 변경 사항, 터미널 | ✅ |
| 할 일 | 할 일과 주간 보고서 | ✅ |
| 워크플로 | 시각적 편집, 병렬 분기, 사람 검토, 다중 인스턴스 실행, 이어서 실행 | ✅ |
| 트리거 | 정기 및 이벤트 트리거 | ✅ |
| 자동화 작업 | 무인 실행과 태스크 보드 | ✅ |
| MCP | stdio / HTTP / SSE 서비스 통합 관리 | ✅ |
| SKILL | 전역 스킬 생성, 편집, 관리 | ✅ |
| 프롬프트 | 자주 쓰는 지시 저장, 입력창에서 @ 으로 참조 | ✅ |
| 지식 베이스 | 폴더로 Markdown 자료 정리, 필요 시 검색 및 컨텍스트 주입 | ✅ |
| 디지털 직원 | 재사용 가능한 페르소나에 MCP, Skill, 지식 베이스 연결 | ✅ |
| Agent 설정 | 로컬 CLI 감지, 연결 및 모델 설정 | ✅ |
| 기억 관리 | 전역·프로젝트·직원 3단계 기억: 기억 페이지에서 관리, 대화에서 자동 추출 | ✅ |
| 사용량 통계 | 로컬 사용량 원장, 다차원 통계, Excel 내보내기 | ✅ |
| 배포 | Windows / macOS / Linux 패키징, CI 릴리스, 업데이트 확인 | ✅ |
| 디지털 팀 | 조정자 분배, 여러 직원의 순차 협업, 공유 컨텍스트와 워크스페이스 | ✅ |
| 지능형 조직 | 팀 구조와 분배 규칙으로 반복 작업 자동화 | 계획 중 |

## 커뮤니티와 지원

- **위챗**: QR 코드를 스캔해 작성자 위챗을 추가하고, 문제를 알리거나 사용 경험을 나눠 주세요.

  <img src="../../resources/qrcode/wechat-qr.png" alt="작성자 위챗 QR 코드" width="160" />

- **위챗 공식 계정**: 프로젝트 소식과 AI 개발 관련 글을 받아보세요.

  <img src="../../resources/qrcode/wechat-official-qr.jpg" alt="작성자 위챗 공식 계정 QR 코드" width="160" />

- **문의**: 협업이나 비공개 문의는 아래로 보내 주세요:
  - [yang_shunling@163.com](mailto:yang_shunling@163.com)
  - [yangshunling007@gmail.com](mailto:yangshunling007@gmail.com)
- **피드백과 아이디어**: 사용 중 문제가 있거나 기능 제안이 있나요? [Issue 제출](https://github.com/yangshunling/NovaStudio/issues)을 환영합니다.
- **응원하기**: 이 저장소에 [Star](https://github.com/yangshunling/NovaStudio)를 눌러 주시고 앞으로의 업데이트를 지켜봐 주세요.

## 라이선스

Nova Studio는 자유 오픈소스 소프트웨어이며 [MIT 라이선스](../../LICENSE)를 따릅니다.
