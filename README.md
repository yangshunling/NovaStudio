<h1 align="center">
  <a href="https://github.com/yangshunling/NovaStudio"><img src="resources/logo.png" alt="Nova Studio" width="40" valign="middle" /></a> Nova Studio
</h1>

<p align="center">
  <a href="https://github.com/yangshunling/NovaStudio/releases"><img src="https://img.shields.io/github/v/release/yangshunling/NovaStudio?style=flat&amp;label=version&amp;color=2EA44F" alt="Latest version" /></a>
  <img src="https://img.shields.io/badge/platform-Windows-0078D4?style=flat&amp;logo=windows&amp;logoColor=white" alt="Platform: Windows" />
  <img src="https://img.shields.io/badge/license-MIT-F59E0B?style=flat" alt="License: MIT" />
</p>

<p align="center">
  <sub><b>English</b> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ko.md">한국어</a> · <a href="README.ja.md">日本語</a></sub>
</p>

<h3 align="center"><a href="https://github.com/yangshunling/NovaStudio/releases"><ins>Download for Windows</ins></a></h3>

<p align="center"><sub>v0.9.0 early access · macOS and Linux installers are not available yet</sub></p>

<p align="center">
  <a href="resources/preview/封面.png"><img src="resources/preview/封面.png" alt="Nova Studio brand cover: one window for your entire AI digital team" width="960" /></a>
</p>

<p align="center">
  <strong>A local-first workbench for your AI digital team.</strong><br>
  Turn one-off conversations into reusable roles, orchestrated workflows, and traceable artifacts.
</p>

<p align="center">
  <a href="#session">Session Workspace</a> · <a href="#workflow">Workflows</a> · <a href="#employees">Digital Employees</a> · <a href="#assets">Assets</a> · <a href="#workspace">Workspace</a> · <a href="#automation">Automation</a> · <a href="#local-first">Local-first</a> · <a href="#quick-start">Quick Start</a> · <a href="#docs">Docs</a>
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

<a name="workflow"></a>

## 02 · Workflows

Nodes reference digital employees, and edges define the order. Branches run in parallel and converge at joins; every step's results and artifacts are saved.

<p align="center"><a href="resources/preview/工作流.png"><img src="resources/preview/工作流.png" alt="Workflow canvas: requirement clarification, architecture plan, parallel frontend and backend implementation, code review, regression testing" width="100%"></a></p>

<p align="center"><sub>Requirement clarification → Architecture plan → Parallel frontend / backend implementation → Code review → Regression testing → End</sub></p>

- Visual canvas: drag, zoom, auto-layout, and undo/redo.
- Parallel branches, joins, and failure handling.
- Human review gates; continue after changes.
- In-canvas debugging with traceable run records and artifacts.

<a name="employees"></a>

## 03 · Digital Employees

Persona, responsibilities, and available capabilities—define once, reuse everywhere.

<p align="center"><a href="resources/preview/数字员工.png"><img src="resources/preview/数字员工.png" alt="Digital employee cards: avatar, title, responsibilities, and bound MCP, Skill, and knowledge bases" width="100%"></a></p>

<p align="center"><sub>Architect · Product Manager · Requirements Analyst · Frontend / Backend Engineer · Test Engineer · Data Analyst · Code Reviewer</sub></p>

- Use `@` in a session to pick the digital employee answering this turn.
- Workflow nodes reference employees directly, with no duplicate setup.
- Bind MCP, Skill, and knowledge bases to an employee, and enable or disable them with one click.

<a name="assets"></a>

## 04 · Assets

Skills, MCP, knowledge bases, and prompts are captured as reusable assets and bound to digital employees as needed.

<p align="center"><a href="resources/preview/MCP.png"><img src="resources/preview/MCP.png" alt="MCP service card: transport, endpoint, description, and the number of employees referencing it" width="100%"></a></p>

<p align="center"><sub>MCP · unified stdio / HTTP / SSE management</sub></p>

- MCP: manages stdio / HTTP / SSE services in one place.
- Skill: create, edit, and delete global skills.
- Knowledge base: organize Markdown materials in folders, retrieve on demand, and inject into context.
- Prompt: save frequently used instructions and reference them with `#` in the input box.

<a name="workspace"></a>

## 05 · Workspace

A persistent file tree, Git status, and terminal on the right—without leaving Nova.

<p align="center"><a href="resources/preview/工作区.png"><img src="resources/preview/工作区.png" alt="Workspace: changed files, diff, branches, and commits" width="100%"></a></p>

<p align="center"><sub>Changed files · diff · branches and commits in one console</sub></p>

- Persistent file tree, expandable on demand, with read-only previews.
- Changed files, diffs, branch switching, and commits in the same console.
- Terminal side by side with the conversation, without leaving Nova.

<a name="automation"></a>

## 06 · Automation & Triggers

Natural-language tasks and scheduled workflows share one automation layer: tasks run automatically, and triggers start workflows on time rules.

<p align="center"><a href="resources/preview/触发器.png"><img src="resources/preview/触发器.png" alt="Trigger cards: daily, weekly, and interval rules with next run time and bound workflows" width="100%"></a></p>

<p align="center"><sub>Daily / weekly / interval triggers · next run at a glance · one or more workflows per trigger</sub></p>

- Board-style task management with status at a glance.
- View execution details for every task.
- Triggers support daily, weekly, and interval rules, and can be enabled or disabled at any time.

<a name="local-first"></a>

## Local-first

Your code, materials, and conversation history are not stored in any Nova cloud service. All state stays on your own machine.

No Nova cloud accounts, model hosting, knowledge-base vectorization, multi-user collaboration, or permission systems—single machine, single user, local-first.

<a name="quick-start"></a>

## Quick Start

### Install and use

1. **Install Nova Studio** — download the Windows installer from [Releases](https://github.com/yangshunling/NovaStudio/releases), or run from source as described below.
2. **Launch Nova Studio** — it detects the local Claude Code automatically.
3. **Install Claude Code** — if it is not detected, click one-click install.
4. **Start a session** — chat right away; bind a workspace when file access is needed.
5. **Create an employee** — fill in persona and responsibilities, then select MCP, Skill, and knowledge bases.
6. **Wire up a workflow** — drag nodes onto the canvas, configure parallelism and review, and click "Debug".

### Run from source

Requires Node.js 20+ and npm 9+. Packaging scripts currently target Windows only.

```bash
npm install           # Install dependencies
npm run dev           # Dev mode: hot-reload window
npm run build         # Build to out/
npm run package:win   # Package the Windows installer into release/
```

<a name="docs"></a>

## Docs

28 engineering documents covering product positioning, architecture decisions, and implementation details.

| Group | Documents |
|---|---|
| Product & architecture | [Product Positioning and Feature Overview](docs/00-产品定位与功能全景.md) · [Tech Stack and Project Structure](docs/01-技术栈与工程结构.md) · [System Architecture and Key Decisions](docs/02-系统架构与关键决策.md) · [Data Model and Database](docs/03-数据模型与数据库.md) · [IPC Contract Reference](docs/04-IPC契约参考.md) |
| Runtime | [Agent Runtime Abstraction](docs/05-Agent运行时抽象.md) · [Claude Code Adapter Layer](docs/06-Claude-Code适配层.md) · [Sessions and Chat Subsystem](docs/07-会话与聊天子系统.md) · [Claude Code CLI Reference](docs/27-Claude-Code-CLI参数参考.md) |
| Workflows | [Graph Model and Validation](docs/08-工作流-图模型与校验.md) · [Scheduling and Execution](docs/09-工作流-调度与执行.md) · [Review, Resumption, and Artifacts](docs/10-工作流-审核续跑与产物.md) |
| Capability assets | [Digital Employees and Capability Binding](docs/11-数字员工与能力绑定.md) · [MCP Service Management](docs/12-MCP服务管理.md) · [Skill Management](docs/13-Skill技能管理.md) · [Knowledge Base and Full-Text Search](docs/14-知识库与全文检索.md) · [Task Center and Triggers](docs/16-任务中心与触发器.md) |
| Personal work | [To-dos, Prompts, and Weekly Reports](docs/26-待办提示词与周报.md) |
| Workspace & UI | [Workspace: Files, Git, and Terminal](docs/15-工作区-文件-Git-终端.md) · [Frontend Architecture and State Management](docs/17-前端架构与状态管理.md) · [Pages and Interaction Specs](docs/18-页面与交互规格.md) · [Design System and Skins](docs/19-设计系统与皮肤.md) · [Settings and Agent Configuration](docs/20-设置与Agent配置.md) · [Workspace Design Language](docs/25-工作区设计语言.md) |
| Engineering safeguards | [Security and Data Isolation](docs/21-安全与数据隔离.md) · [Build, Packaging, Release, and Updates](docs/22-构建打包发布与更新.md) · [Testing and Quality Assurance](docs/23-测试与质量保障.md) · [Replication Implementation Guide](docs/24-复刻实施指南.md) |

## Roadmap

### Done

- [x] Unified session workbench for Claude Code
- [x] Digital employees: persona, MCP, Skill, and knowledge bases
- [x] Visual workflow orchestration, parallel branches, and human review
- [x] In-canvas debugging, run records, and artifact traceability
- [x] Unified management of MCP, Skill, knowledge bases, and prompts
- [x] Triggers and a natural-language task center
- [x] Workspace files, Git, and terminal
- [x] Interruption recovery and checkpoint resume
- [x] Online editing of knowledge-base documents

### Next

- [ ] Employee memory
- [ ] AI teams
- [ ] Intelligent organization

## Community & Support

- **WeChat**: Scan the QR code to add the author on WeChat for feedback or a chat.

  <img src="resources/preview/wechat-qr.png" alt="Author's WeChat QR code" width="160" />

- **Feedback & ideas**: Found a problem or have a feature suggestion? [Open an issue](https://github.com/yangshunling/NovaStudio/issues).
- **Support us**: Give this repository a [Star](https://github.com/yangshunling/NovaStudio) and follow future updates.

## License

Nova Studio is free and open-source software, released under the [MIT License](LICENSE).
