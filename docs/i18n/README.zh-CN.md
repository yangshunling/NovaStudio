<h1 align="center">
  <a href="https://github.com/yangshunling/NovaStudio"><img src="../../resources/logo.png" alt="Nova Studio" width="40" valign="middle" /></a> Nova Studio
</h1>

<p align="center">
  <a href="https://github.com/yangshunling/NovaStudio/releases"><img src="https://img.shields.io/github/v/release/yangshunling/NovaStudio?style=flat&amp;label=version&amp;color=2EA44F" alt="最新版本" /></a>
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D4?style=flat" alt="平台：Windows、macOS、Linux" />
  <img src="https://img.shields.io/badge/license-MIT-F59E0B?style=flat" alt="许可：MIT" />
  <img src="https://img.shields.io/badge/Electron-31-47848F?style=flat&amp;logo=electron&amp;logoColor=white" alt="Electron：31" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat&amp;logo=react&amp;logoColor=white" alt="React：18" />
</p>

<p align="center">
  <a href="../../README.md">English</a> · <b>简体中文</b> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ko.md">한국어</a> · <a href="README.ja.md">日本語</a> · <a href="README.es.md">Español</a> · <a href="README.ru.md">Русский</a>
</p>

<h3 align="center"><a href="https://github.com/yangshunling/NovaStudio/releases"><ins>下载 Nova Studio</ins></a></h3>

<p align="center">v1.0.0 · Windows x64 · macOS（Intel 与 Apple 芯片）· Linux（AppImage / deb）</p>

<p align="center">
  <a href="../../resources/preview/封面.png"><img src="../../resources/preview/封面.png" alt="Nova Studio 品牌封面：一个窗口，管理你的整个 AI 数字团队" width="100%" /></a>
</p>

<p align="center">
  <strong>本地优先的 AI 数字团队工作台。</strong><br>
  把一次性的对话，沉淀为可复用的角色、可编排的流程、可追溯的产物。
</p>

<p align="center">
  <a href="#session">会话工作台</a> · <a href="#workflow">工作流</a> · <a href="#employees">数字员工</a> · <a href="#assets">资产</a> · <a href="#workspace">工作区</a> · <a href="#usage">用量统计</a> · <a href="#local-first">本地优先</a>
</p>

---

<a name="session"></a>

## 01 · 会话工作台

多会话并行，历史完整保留，重启后可继续回放。

<p align="center"><a href="../../resources/preview/Nova夜.png"><img src="../../resources/preview/Nova夜.png" alt="会话工作台：左侧会话列表，中间对话与工具调用，右侧文件树与 Git" width="100%"></a></p>

<p align="center"><sub>多会话并行 · 思考过程与工具调用可展开 · 右侧文件树、Git 与终端</sub></p>

- 流式展示思考过程、工具调用与回答。
- 支持 Markdown、表格与代码高亮。
- 支持会话级权限模式与工具授权。
- 支持图片粘贴、拖入与选择。

<a name="workflow"></a>

## 02 · 工作流

节点引用数字员工，连线决定先后。分支并行、汇合等待，每一步的结果与产物都会保存。

<p align="center"><a href="../../resources/preview/工作流.png"><img src="../../resources/preview/工作流.png" alt="工作流画布：需求澄清、架构方案、前后端并行实现、代码评审、回归测试" width="100%"></a></p>

<p align="center"><sub>需求澄清 → 架构方案 → 前后端并行实现 → 代码评审 → 回归测试 → 结束</sub></p>

- 可视化画布：拖拽、缩放、自动布局与撤销重做。
- 支持并行分支、汇合与失败处理。
- 支持人工审核门禁，修改后可继续执行。
- 支持画布内调试，运行记录与产物可追溯。

<a name="employees"></a>

## 03 · 数字员工

人设、职责与可用能力，定义一次，多处复用。

<p align="center"><a href="../../resources/preview/数字员工.png"><img src="../../resources/preview/数字员工.png" alt="数字员工卡片：头像、职位、职责与绑定的 MCP、Skill、知识库" width="100%"></a></p>

<p align="center"><sub>架构师 · 产品经理 · 需求分析师 · 前端 / 后端工程师 · 测试工程师 · 数据分析师 · 代码评审员</sub></p>

- 会话中用 `@` 指定本轮回答的数字员工。
- 工作流节点直接引用数字员工，无需重复配置。
- 可为员工绑定 MCP、Skill 与知识库，一键启用或停用。

<a name="assets"></a>

## 04 · 资产

Skill、MCP、知识库与提示词统一沉淀为可引用的资产，按需绑定给数字员工。

<p align="center"><a href="../../resources/preview/MCP.png"><img src="../../resources/preview/MCP.png" alt="MCP 服务卡片：transport、地址、描述与引用该服务的员工数" width="100%"></a></p>

<p align="center"><sub>MCP · stdio / HTTP / SSE 统一管理</sub></p>

- MCP：统一管理 stdio / HTTP / SSE 三类服务。
- Skill：创建、编辑与删除全局技能。
- 知识库：分目录管理 Markdown 资料，按需检索并注入上下文。
- 提示词：保存常用指令，在输入框用 `#` 引用。

<a name="workspace"></a>

## 05 · 工作区

不必离开 Nova，右侧常驻文件树、Git 状态与终端。

<p align="center"><a href="../../resources/preview/工作区.png"><img src="../../resources/preview/工作区.png" alt="工作区：变更列表、diff、分支与提交" width="100%"></a></p>

<p align="center"><sub>变更列表 · diff · 分支与提交在同一控制台</sub></p>

- 常驻文件树，按需展开，预览只读。
- 变更列表、diff、分支切换与提交在同一控制台完成。
- 终端与对话并排，无需离开 Nova。

<a name="usage"></a>

## 06 · 用量统计

每一次对话、工作流与自动化运行都会记入本地用量账本，token 消耗与费用一目了然。

<p align="center"><a href="../../resources/preview/用量统计.png"><img src="../../resources/preview/用量统计.png" alt="用量统计：总览指标、token 消耗堆叠图、Token 构成、时段热力图与会话 Top 榜" width="100%"></a></p>

<p align="center"><sub>区间总览 · token 趋势与构成 · 时段热力图 · 会话 Top 榜</sub></p>

- 区间总览：总消耗、费用、对话轮次、平均每轮、活跃会话、日均、峰值与缓存读占，按今日 / 近 7 天 / 近 30 天 / 近 90 天 / 全部切换；今日按小时、90 天按周、其余按天分桶。
- 趋势与构成：按 token 类型（输入 / 缓存写 / 缓存读 / 输出）堆叠展示，可在图表与表格间切换；点击任意时间桶展开明细，并给出缓存命中率。
- 多维分析：7 × 24 时段热力图、会话 Top 榜，以及来源（对话 / 工作流 / 自动化）、数字员工、模型与工作区分布排行。
- 筛选与导出：按来源、数字员工与模型筛选所有卡片，一键导出带筛选上下文的 Excel 明细。
- 费用口径以 CLI 回报为准；未回报时按模型价目估算，并在页面标注。

<a name="local-first"></a>

## 本地优先

你的代码、资料与会话历史不存放在任何 Nova 云端服务中。所有状态，都留在你自己的机器上。

不做 Nova 云端账号、模型托管、知识库向量化、多人协作与权限系统——单机、单用户、本地优先。

<a name="quick-start"></a>

## 快速开始

### 安装使用

1. **安装 Nova Studio** —— 从 [Releases](https://github.com/yangshunling/NovaStudio/releases) 下载对应平台的安装包，或按下方说明从源码运行。
   - **Windows**：`NovaStudio-Setup-<version>-win-x64.exe`
   - **macOS**：`NovaStudio-<version>-mac-x64.dmg`（Intel）或 `NovaStudio-<version>-mac-arm64.dmg`（Apple 芯片）
   - **Linux**：`NovaStudio-<version>-linux-x86_64.AppImage` 或 `NovaStudio-<version>-linux-amd64.deb`
2. **启动 Nova Studio** —— 自动检测本机 Claude Code。
3. **安装 Claude Code** —— 若检测到未安装，点击一键安装。
4. **新建会话** —— 直接开始对话，需要读写文件时再绑定工作区。
5. **创建员工** —— 填人设与职责，勾选 MCP、Skill 与知识库。
6. **连成工作流** —— 拖上画布，配置并行与审核，点「调试」。

### 从源码运行

需要 Node.js 22+、npm 9+。打包脚本支持 Windows、macOS 与 Linux；推送 `v*` tag 后由 GitHub Actions 自动构建并发布三端安装包。

```bash
npm install           # 安装依赖
npm run dev           # 开发模式：热更新窗口
npm run build         # 构建到 out/
npm run package:win   # 打包 Windows 安装包到 release/
npm run package:mac   # 打包 macOS dmg / zip 到 release/
npm run package:linux # 打包 Linux AppImage / deb 到 release/
```

<a name="docs"></a>

## 文档

28 篇工程文档，覆盖产品定位、架构决策与实现细节。

| 分组 | 文档 |
|---|---|
| 产品与架构 | [产品定位与功能全景](../design/00-产品定位与功能全景.md) · [技术栈与工程结构](../design/01-技术栈与工程结构.md) · [系统架构与关键决策](../design/02-系统架构与关键决策.md) · [数据模型与数据库](../design/03-数据模型与数据库.md) · [IPC 契约参考](../design/04-IPC契约参考.md) |
| 运行时 | [Agent 运行时抽象](../design/05-Agent运行时抽象.md) · [Claude Code 适配层](../design/06-Claude-Code适配层.md) · [会话与聊天子系统](../design/07-会话与聊天子系统.md) · [Claude Code CLI 参数参考](../design/27-Claude-Code-CLI参数参考.md) |
| 工作流 | [图模型与校验](../design/08-工作流-图模型与校验.md) · [调度与执行](../design/09-工作流-调度与执行.md) · [审核、续跑与产物](../design/10-工作流-审核续跑与产物.md) |
| 能力资产 | [数字员工与能力绑定](../design/11-数字员工与能力绑定.md) · [MCP 服务管理](../design/12-MCP服务管理.md) · [Skill 技能管理](../design/13-Skill技能管理.md) · [知识库与全文检索](../design/14-知识库与全文检索.md) · [任务中心与触发器](../design/16-任务中心与触发器.md) |
| 个人工作 | [待办、提示词与周报](../design/26-待办提示词与周报.md) |
| 工作区与界面 | [工作区：文件、Git 与终端](../design/15-工作区-文件-Git-终端.md) · [前端架构与状态管理](../design/17-前端架构与状态管理.md) · [页面与交互规格](../design/18-页面与交互规格.md) · [设计系统与皮肤](../design/19-设计系统与皮肤.md) · [设置与 Agent 配置](../design/20-设置与Agent配置.md) · [工作区设计语言](../design/25-工作区设计语言.md) |
| 工程保障 | [安全与数据隔离](../design/21-安全与数据隔离.md) · [构建、打包、发布与更新](../design/22-构建打包发布与更新.md) · [测试与质量保障](../design/23-测试与质量保障.md) · [复刻实施指南](../design/24-复刻实施指南.md) |

## 路线图

> Nova Studio 已发布 v1.0.0。以下为已落地能力与后续探索方向；「接下来」不代表版本承诺。

### 已完成

- **会话**：多会话并行工作台，支持流式输出、工具授权、图片与历史回放。
- **工作流**：可视化编排、并行分支、人工审核、多实例运行与断点续跑。
- **数字员工**：可复用人设，绑定 MCP、Skill 与知识库。
- **资产**：统一管理 MCP、Skill、知识库与提示词。
- **自动化**：定时触发器、任务看板、待办与周报。
- **工作区**：文件编辑、Git 与终端。
- **可观测性**：本地用量账本、统计与 Excel 导出。
- **交付**：Windows / macOS / Linux 打包、CI 发布与更新检测。
- **国际化**：客户端界面支持简体中文、繁體中文、English、한국어、日本語、Español、Русский 共 7 种语言切换。

### 接下来

- **员工记忆**：跨会话记住项目背景与偏好。
- **AI 团队**：多员工分工协作、互相评审。
- **智能组织**：以团队结构与分派规则让重复工作自动流转。

## 社区与支持

- **微信**：扫码添加作者微信，反馈问题或交流使用心得。

  <img src="../../resources/preview/wechat-qr.png" alt="作者微信二维码" width="160" />

- **反馈与想法**：使用中遇到问题，或有功能建议？欢迎[提交 Issue](https://github.com/yangshunling/NovaStudio/issues)。
- **支持我们**：给这个仓库点个 [Star](https://github.com/yangshunling/NovaStudio)，关注后续更新。

## 许可证

Nova Studio 是自由且开源的软件，遵循 [MIT 许可证](../../LICENSE)。
