<h1 align="center">
  <a href="https://github.com/yangshunling/NovaStudio"><img src="resources/logo.png" alt="Nova Studio" width="40" valign="middle" /></a> Nova Studio
</h1>

<p align="center">
  <a href="https://github.com/yangshunling/NovaStudio/releases"><img src="https://img.shields.io/github/v/release/yangshunling/NovaStudio?style=flat&amp;label=version&amp;color=2EA44F" alt="Latest version" /></a>
  <img src="https://img.shields.io/badge/Electron-31-47848F?style=flat&amp;logo=electron&amp;logoColor=white" alt="Electron: 31" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat&amp;logo=react&amp;logoColor=white" alt="React: 18" />
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D4?style=flat" alt="Platform: Windows, macOS, Linux" />
  <img src="https://img.shields.io/badge/license-MIT-F59E0B?style=flat" alt="License: MIT" />
</p>

<p align="center">
  <b>English</b> · <a href="docs/i18n/README.zh-CN.md">简体中文</a> · <a href="docs/i18n/README.zh-TW.md">繁體中文</a> · <a href="docs/i18n/README.ko.md">한국어</a> · <a href="docs/i18n/README.ja.md">日本語</a> · <a href="docs/i18n/README.es.md">Español</a> · <a href="docs/i18n/README.ru.md">Русский</a>
</p>

<h3 align="center"><a href="https://github.com/yangshunling/NovaStudio/releases"><ins>Download Nova Studio</ins></a></h3>

<p align="center">Windows x64 · macOS (Intel & Apple Silicon) · Linux (AppImage / deb)</p>

<p align="center">
  <a href="resources/preview/封面.png"><img src="resources/preview/封面.png" alt="Nova Studio brand cover: one window for your entire AI digital team" width="100%" /></a>
</p>

<p align="center">
  <strong>A local-first workbench for your AI digital team.</strong><br>
  Turn one-off conversations into reusable roles, orchestrated workflows, and traceable artifacts.
</p>

<p align="center">
  <a href="#session">Session Workspace</a> · <a href="#teams">Digital Teams</a> · <a href="#workflow">Workflows</a> · <a href="#employees">Digital Employees</a> · <a href="#assets">Assets</a> · <a href="#workspace">Workspace</a> · <a href="#usage">Usage Statistics</a> · <a href="#memory">Memory</a> · <a href="#local-first">Local-first</a>
</p>

---

<a name="session"></a>

## 01 · Session Workspace

Multiple sessions run in parallel; full history is kept and can be replayed after a restart.

<p align="center"><a href="resources/preview/Nova夜.png"><img src="resources/preview/Nova夜.png" alt="Session workspace: session list on the left, chat and tool calls in the center, file tree and Git on the right" width="100%"></a></p>

<p align="center"><sub>Parallel sessions · expandable reasoning and tool calls · file tree, Git, and terminal on the right</sub></p>

- Stream reasoning, tool calls, and answers.
- Support Markdown, tables, and code highlighting.
- Session-level permission modes and tool authorization.
- Paste, drag in, or pick images.

<a name="teams"></a>

## 02 · Digital Teams

Bring digital employees into a group and hand a request to the whole team like a group chat—dispatch, handoff, and wrap-up happen automatically.

<p align="center"><a href="resources/preview/数字团队.png"><img src="resources/preview/数字团队.png" alt="Digital Teams: team list on the left, group chat with @ dispatch in the center, workspace files on the right" width="100%"></a></p>

<p align="center"><sub>Coordinator dispatch · members work in sequence · shared context and workspace</sub></p>

- The general assistant acts as coordinator: it first matches the request to the most suitable member and dispatches with `@`; after that member finishes it takes over, schedules the next step, or summarizes when everything is done.
- You can also `@` a member directly in the input box; the general assistant still takes over to wrap up afterwards.
- All members share one conversation context while each works with their own role, skills, tools, and memory.
- Add or remove members at any time; new members immediately see the full group history.
- See the bound workspace's files, Git, and terminal on the right.

<a name="workflow"></a>

## 03 · Workflows

Nodes reference digital employees, and edges define the order. Branches run in parallel and converge at joins; every step's results and artifacts are saved.

<p align="center"><a href="resources/preview/工作流.png"><img src="resources/preview/工作流.png" alt="Workflow canvas: requirement clarification, architecture plan, parallel frontend and backend implementation, code review, regression testing" width="100%"></a></p>

<p align="center"><sub>Requirement clarification → Architecture plan → Parallel frontend / backend implementation → Code review → Regression testing → End</sub></p>

- Visual canvas: drag, zoom, auto-layout, and undo/redo.
- Parallel branches, joins, and failure handling.
- Human review gates; continue after changes.
- In-canvas debugging with traceable run records and artifacts.

<a name="employees"></a>

## 04 · Digital Employees

Persona, responsibilities, and available capabilities—define once, reuse everywhere.

<p align="center"><a href="resources/preview/数字员工.png"><img src="resources/preview/数字员工.png" alt="Digital employee cards: avatar, title, responsibilities, and bound MCP, Skill, and knowledge bases" width="100%"></a></p>

<p align="center"><sub>Architect · Product Manager · Requirements Analyst · Frontend / Backend Engineer · Test Engineer · Data Analyst · Code Reviewer</sub></p>

- Use `@` in a session to pick the digital employee answering this turn.
- Workflow nodes reference employees directly, with no duplicate setup.
- Bind MCP, Skill, and knowledge bases to an employee, and enable or disable them with one click.

<a name="assets"></a>

## 05 · Assets

Skills, MCP, knowledge bases, and prompts are captured as reusable assets and bound to digital employees as needed.

<p align="center"><a href="resources/preview/MCP.png"><img src="resources/preview/MCP.png" alt="MCP service card: transport, endpoint, description, and the number of employees referencing it" width="100%"></a></p>

<p align="center"><sub>MCP · unified stdio / HTTP / SSE management</sub></p>

- MCP: manages stdio / HTTP / SSE services in one place.
- Skill: create, edit, and delete global skills.
- Knowledge base: organize Markdown materials in folders, retrieve on demand, and inject into context.
- Prompt: save frequently used instructions and reference them with `@` in the input box.

<a name="workspace"></a>

## 06 · Workspace

A persistent file tree, Git status, and terminal on the right—without leaving Nova.

<p align="center"><a href="resources/preview/工作区.png"><img src="resources/preview/工作区.png" alt="Workspace: changed files, diff, branches, and commits" width="100%"></a></p>

<p align="center"><sub>Changed files · diff · branches and commits in one console</sub></p>

- Persistent file tree, expandable on demand, with read-only previews.
- Changed files, diffs, branch switching, and commits in the same console.
- Terminal side by side with the conversation, without leaving Nova.

<a name="usage"></a>

## 07 · Usage Statistics

Every chat, workflow, and automation run is recorded in a local usage ledger.

<p align="center"><a href="resources/preview/用量统计.png"><img src="resources/preview/用量统计.png" alt="Usage statistics: overview metrics, stacked token consumption chart, token composition, time-of-day heatmap, and top sessions" width="100%"></a></p>

<p align="center"><sub>Range overview · token trend and composition · time-of-day heatmap · top sessions</sub></p>

- Range overview: tokens, cost, turns, and cache-read share across Today / 7 days / 30 days / 90 days / All.
- Trend and composition: stacked token chart with table view and click-to-drill breakdowns.
- Multi-dimensional analysis: time-of-day heatmap, top sessions, and rankings by source, employee, model, and workspace.
- Filters and export: filter by source, employee, and model; export details to Excel in one click.
- Cost from CLI reports when available; estimated from model pricing otherwise.

<a name="memory"></a>

## 08 · Memory Management

Global, project, and employee memories live in one place—captured from conversations, filtered by scope, and injected into new sessions automatically.

<p align="center"><a href="resources/preview/记忆管理.png"><img src="resources/preview/记忆管理.png" alt="Memory management overview: global, project, and employee memory cards with recently updated memories" width="100%"></a></p>

<p align="center"><sub>Overview · global / project / employee counts · recently updated memories</sub></p>

- Three scopes: global user preferences, project knowledge per workspace, and working conventions per digital employee.
- One archive pass per turn: the model decides the scope first, then summarizes; the host validates, deduplicates across scopes, and writes to the right scope.
- Search and filter: project memory by workspace and category, employee memory by employee and category, and global memory by category.
- One-line cards with pinned-first ordering; pin, edit, delete, or create memories for any scope.
- Injection priority: project > employee > global, each scope with its own budget and session snapshot.

<a name="local-first"></a>

## Local-first

Your code, materials, and conversation history are not stored in any Nova cloud service. All state stays on your own machine.

No Nova cloud accounts, model hosting, knowledge-base vectorization, multi-user collaboration, or permission systems—single machine, single user, local-first.

<a name="quick-start"></a>

## Quick Start

### Install and use

1. **Install Nova Studio** — download the installer for your platform from [Releases](https://github.com/yangshunling/NovaStudio/releases), or run from source as described below.
2. **Launch Nova Studio** — it detects the local Claude Code automatically.
3. **Install Claude Code** — if it is not detected, click one-click install.
4. **Start a session** — chat right away; bind a workspace when file access is needed.
5. **Create an employee** — fill in persona and responsibilities, then select MCP, Skill, and knowledge bases.
6. **Wire up a workflow** — drag nodes onto the canvas, configure parallelism and review, and click "Debug".

### Run from source

Requires Node.js 22+ and npm 9+. Packaging scripts cover Windows, macOS, and Linux; pushing a `v*` tag makes GitHub Actions build and publish all three platforms.

```bash
npm install           # Install dependencies
npm run dev           # Dev mode: hot-reload window
npm run build         # Build to out/
npm run package:win   # Package the Windows installer into release/
npm run package:mac   # Package the macOS dmg / zip into release/
npm run package:linux # Package the Linux AppImage / deb into release/
```

<a name="docs"></a>

## Docs

27 engineering documents covering product positioning, architecture decisions, and implementation details.

| Category | Documents |
|---|---|
| Product & design | [Product Positioning and Feature Overview](docs/design/00-产品定位与功能全景.md) · [Pages and Interaction Specs](docs/design/01-页面与交互规格.md) · [Design System and Skins](docs/design/02-设计系统与皮肤.md) |
| Architecture | [Tech Stack and Project Structure](docs/design/03-技术栈与工程结构.md) · [System Architecture and Key Decisions](docs/design/04-系统架构与关键决策.md) |
| Data & IPC | [Data Model and Database](docs/design/05-数据模型与数据库.md) · [IPC Contract Reference](docs/design/06-IPC契约参考.md) |
| Frontend & runtime | [Frontend Architecture and State Management](docs/design/07-前端架构与状态管理.md) · [Agent Runtime Abstraction](docs/design/08-Agent运行时抽象.md) · [Claude Code Adapter Layer](docs/design/09-Claude-Code适配层.md) |
| Sessions & teams | [Sessions and Chat Subsystem](docs/design/10-会话与聊天子系统.md) · [To-dos, Prompts, and Weekly Reports](docs/design/11-待办提示词与周报.md) · [AI Team: Group Collaboration](docs/design/26-AI团队-群组协作.md) |
| Workspace & tasks | [Workspace: Files, Git, and Terminal](docs/design/12-工作区-文件-Git-终端.md) · [Task Center and Triggers](docs/design/16-任务中心与触发器.md) |
| Workflows | [Graph Model and Validation](docs/design/13-工作流-图模型与校验.md) · [Scheduling and Execution](docs/design/14-工作流-调度与执行.md) · [Review, Resumption, and Artifacts](docs/design/15-工作流-审核续跑与产物.md) |
| Digital employees | [Digital Employees and Capability Binding](docs/design/17-数字员工与能力绑定.md) |
| Capability assets | [MCP Service Management](docs/design/18-MCP服务管理.md) · [Skill Management](docs/design/19-Skill技能管理.md) · [Knowledge Base and Full-Text Search](docs/design/20-知识库与全文检索.md) |
| Memory & settings | [Agent Memory System](docs/design/21-Agent记忆系统.md) · [Settings and Agent Configuration](docs/design/22-设置与Agent配置.md) |
| Engineering safeguards | [Security and Data Isolation](docs/design/23-安全与数据隔离.md) · [Build, Packaging, Release, and Updates](docs/design/24-构建打包发布与更新.md) · [Testing and Quality Assurance](docs/design/25-测试与质量保障.md) |

## Roadmap

> Menu names match the app sidebar. Items marked "Planned" are exploratory and do not imply a release commitment.

| Menu | Description | Status |
|---|---|---|
| Sessions | Parallel multi-session workspace with streaming output, tool permissions, images, and history replay | ✅ |
| Workspace | File tree, Git changes, and terminal | ✅ |
| To-dos | To-dos and weekly reports | ✅ |
| Workflows | Visual editor, parallel branches, human review, multi-instance runs, and resume | ✅ |
| Triggers | Scheduled and event-based triggers | ✅ |
| Automation | Unattended execution with a task board | ✅ |
| MCP | Unified management of stdio / HTTP / SSE services | ✅ |
| SKILL | Create, edit, and manage global skills | ✅ |
| Prompts | Save frequently used instructions and reference them with `@` | ✅ |
| Knowledge Base | Organize Markdown files in folders, retrieve on demand, and inject into context | ✅ |
| Digital Employees | Reusable personas bound to MCP, Skill, and knowledge bases | ✅ |
| Agent Config | Detect local CLI and configure connection and models | ✅ |
| Memory | Global, project, and employee memory: maintained in the Memory page, auto-captured from conversations | ✅ |
| Usage | Local usage ledger, multi-dimensional statistics, and Excel export | ✅ |
| Delivery | Windows / macOS / Linux packages, CI releases, and update checks | ✅ |
| Digital Teams | Coordinator dispatch, employees working in sequence with shared context and workspace | ✅ |
| Intelligent organization | Team structure and routing rules that automate recurring work | Planned |

## Community & Support

- **WeChat**: Scan the QR code to add the author on WeChat for feedback or a chat.

  <img src="resources/qrcode/wechat-qr.png" alt="Author's WeChat QR code" width="160" />

- **WeChat Official Account**: Follow for project updates and AI development articles.

  <img src="resources/qrcode/wechat-official-qr.jpg" alt="Author's WeChat Official Account QR code" width="160" />

- **Contact**: For collaboration or private inquiries:
  - [yang_shunling@163.com](mailto:yang_shunling@163.com)
  - [yangshunling007@gmail.com](mailto:yangshunling007@gmail.com)
- **Feedback & ideas**: Found a problem or have a feature suggestion? [Open an issue](https://github.com/yangshunling/NovaStudio/issues).
- **Support us**: Give this repository a [Star](https://github.com/yangshunling/NovaStudio) and follow future updates.

## License

Nova Studio is free and open-source software, released under the [MIT License](LICENSE).
