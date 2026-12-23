<h1 align="center">
  <a href="https://github.com/yangshunling/NovaStudio"><img src="../../resources/logo.png" alt="Nova Studio" width="40" valign="middle" /></a> Nova Studio
</h1>

<p align="center">
  <a href="https://github.com/yangshunling/NovaStudio/releases"><img src="https://img.shields.io/github/v/release/yangshunling/NovaStudio?style=flat&amp;label=version&amp;color=2EA44F" alt="最新版本" /></a>
  <img src="https://img.shields.io/badge/Electron-31-47848F?style=flat&amp;logo=electron&amp;logoColor=white" alt="Electron：31" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat&amp;logo=react&amp;logoColor=white" alt="React：18" />
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D4?style=flat" alt="平台：Windows、macOS、Linux" />
  <img src="https://img.shields.io/badge/license-MIT-F59E0B?style=flat" alt="许可：MIT" />
</p>

<p align="center">
  <a href="../../README.md">English</a> · <b>简体中文</b> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ko.md">한국어</a> · <a href="README.ja.md">日本語</a> · <a href="README.es.md">Español</a> · <a href="README.ru.md">Русский</a>
</p>

<h3 align="center"><a href="https://github.com/yangshunling/NovaStudio/releases"><ins>下载 Nova Studio</ins></a></h3>

<p align="center">Windows x64 · macOS（Intel 与 Apple 芯片）· Linux（AppImage / deb）</p>

<p align="center">
  <a href="../../resources/preview/封面.png"><img src="../../resources/preview/封面.png" alt="Nova Studio 品牌封面：一个窗口，管理你的整个 AI 数字团队" width="100%" /></a>
</p>

<p align="center">
  <strong>本地优先的 AI 数字团队工作台。</strong><br>
  把一次性的对话，沉淀为可复用的角色、可编排的流程、可追溯的产物。
</p>

<p align="center">
  <a href="#session">会话工作台</a> · <a href="#teams">数字团队</a> · <a href="#workflow">工作流</a> · <a href="#employees">数字员工</a> · <a href="#assets">资产</a> · <a href="#workspace">工作区</a> · <a href="#usage">用量统计</a> · <a href="#memory">记忆管理</a> · <a href="#local-first">本地优先</a>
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

<a name="teams"></a>

## 02 · 数字团队

把数字员工拉进一个群，像群聊一样把需求交给整个团队，分派、衔接与汇总自动完成。

<p align="center"><a href="../../resources/preview/数字团队.png"><img src="../../resources/preview/数字团队.png" alt="数字团队：左侧团队列表，中间群聊消息流与成员 @ 分派，右侧工作区文件" width="100%"></a></p>

<p align="center"><sub>通用助手协调分派 · 成员依次接力 · 共享上下文与工作区</sub></p>

- 通用助手作为协调者，先把需求匹配给最合适的成员并用 `@` 分派；成员完成后自动接手，需要下一步就继续安排，全部完成再统一汇总。
- 也可以在输入框直接 `@` 指定某位成员先处理，完成后同样由通用助手接手收尾。
- 群内成员共享同一份对话上下文，各自带着自己的角色、技能、工具与记忆工作。
- 成员可随时加入或移出，新成员立刻能看到群内全部历史。
- 右侧直接查看团队绑定工作区的文件、Git 与终端。

<a name="workflow"></a>

## 03 · 工作流

节点引用数字员工，连线决定先后。分支并行、汇合等待，每一步的结果与产物都会保存。

<p align="center"><a href="../../resources/preview/工作流.png"><img src="../../resources/preview/工作流.png" alt="工作流画布：需求澄清、架构方案、前后端并行实现、代码评审、回归测试" width="100%"></a></p>

<p align="center"><sub>需求澄清 → 架构方案 → 前后端并行实现 → 代码评审 → 回归测试 → 结束</sub></p>

- 可视化画布：拖拽、缩放、自动布局与撤销重做。
- 支持并行分支、汇合与失败处理。
- 支持人工审核门禁，修改后可继续执行。
- 支持画布内调试，运行记录与产物可追溯。

<a name="employees"></a>

## 04 · 数字员工

人设、职责与可用能力，定义一次，多处复用。

<p align="center"><a href="../../resources/preview/数字员工.png"><img src="../../resources/preview/数字员工.png" alt="数字员工卡片：头像、职位、职责与绑定的 MCP、Skill、知识库" width="100%"></a></p>

<p align="center"><sub>架构师 · 产品经理 · 需求分析师 · 前端 / 后端工程师 · 测试工程师 · 数据分析师 · 代码评审员</sub></p>

- 会话中用 `@` 指定本轮回答的数字员工。
- 工作流节点直接引用数字员工，无需重复配置。
- 可为员工绑定 MCP、Skill 与知识库，一键启用或停用。

<a name="assets"></a>

## 05 · 资产

Skill、MCP、知识库与提示词统一沉淀为可引用的资产，按需绑定给数字员工。

<p align="center"><a href="../../resources/preview/MCP.png"><img src="../../resources/preview/MCP.png" alt="MCP 服务卡片：transport、地址、描述与引用该服务的员工数" width="100%"></a></p>

<p align="center"><sub>MCP · stdio / HTTP / SSE 统一管理</sub></p>

- MCP：统一管理 stdio / HTTP / SSE 三类服务。
- Skill：创建、编辑与删除全局技能。
- 知识库：分目录管理 Markdown 资料，按需检索并注入上下文。
- 提示词：保存常用指令，在输入框用 `@` 引用。

<a name="workspace"></a>

## 06 · 工作区

不必离开 Nova，右侧常驻文件树、Git 状态与终端。

<p align="center"><a href="../../resources/preview/工作区.png"><img src="../../resources/preview/工作区.png" alt="工作区：变更列表、diff、分支与提交" width="100%"></a></p>

<p align="center"><sub>变更列表 · diff · 分支与提交在同一控制台</sub></p>

- 常驻文件树，按需展开，预览只读。
- 变更列表、diff、分支切换与提交在同一控制台完成。
- 终端与对话并排，无需离开 Nova。

<a name="usage"></a>

## 07 · 用量统计

每一次对话、工作流与自动化运行都会记入本地用量账本。

<p align="center"><a href="../../resources/preview/用量统计.png"><img src="../../resources/preview/用量统计.png" alt="用量统计：总览指标、token 消耗堆叠图、Token 构成、时段热力图与会话 Top 榜" width="100%"></a></p>

<p align="center"><sub>区间总览 · token 趋势与构成 · 时段热力图 · 会话 Top 榜</sub></p>

- 区间总览：token 总消耗、费用、轮次与缓存读占比，按今日 / 近 7 天 / 近 30 天 / 近 90 天 / 全部切换。
- 趋势与构成：token 类型堆叠图，支持表格视图与点击展开明细。
- 多维分析：时段热力图、会话 Top 榜，以及来源、数字员工、模型与工作区排行。
- 筛选与导出：按来源、数字员工与模型筛选，一键导出 Excel 明细。
- 费用以 CLI 回报为准；未回报时按模型价目估算。

<a name="memory"></a>

## 08 · 记忆管理

全局、项目、员工三类记忆集中在一处：从对话中自动归档、按作用域筛选管理，并在新会话中自动注入。

<p align="center"><a href="../../resources/preview/记忆管理.png"><img src="../../resources/preview/记忆管理.png" alt="记忆管理总览：全局、项目、员工三类记忆卡片与最近更新的记忆" width="100%"></a></p>

<p align="center"><sub>总览 · 全局 / 项目 / 员工三类作用域 · 最近更新的记忆</sub></p>

- 三类作用域：全局用户偏好、项目工作区知识、数字员工工作约定。
- 每轮一次归档：模型先判断作用域归属再归纳总结，宿主校验、跨作用域去重后写入对应作用域。
- 搜索与筛选：项目记忆按工作区 + 维度，员工记忆按员工 + 维度，全局记忆按维度筛选。
- 单行卡片、置顶优先排序，支持置顶、编辑、删除，以及为任意作用域新建记忆。
- 注入优先级：项目 > 员工 > 全局，各自独立预算与会话快照。

<a name="local-first"></a>

## 本地优先

你的代码、资料与会话历史不存放在任何 Nova 云端服务中。所有状态，都留在你自己的机器上。

不做 Nova 云端账号、模型托管、知识库向量化、多人协作与权限系统——单机、单用户、本地优先。

<a name="quick-start"></a>

## 快速开始

### 安装使用

1. **安装 Nova Studio** —— 从 [Releases](https://github.com/yangshunling/NovaStudio/releases) 下载对应平台的安装包，或按下方说明从源码运行。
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

27 篇工程文档，覆盖产品定位、架构决策与实现细节。

| 分类 | 文档 |
|---|---|
| 产品与设计 | [产品定位与功能全景](../design/00-产品定位与功能全景.md) · [页面与交互规格](../design/01-页面与交互规格.md) · [设计系统与皮肤](../design/02-设计系统与皮肤.md) |
| 架构基础 | [技术栈与工程结构](../design/03-技术栈与工程结构.md) · [系统架构与关键决策](../design/04-系统架构与关键决策.md) |
| 数据与 IPC | [数据模型与数据库](../design/05-数据模型与数据库.md) · [IPC 契约参考](../design/06-IPC契约参考.md) |
| 前端与运行时 | [前端架构与状态管理](../design/07-前端架构与状态管理.md) · [Agent 运行时抽象](../design/08-Agent运行时抽象.md) · [Claude Code 适配层](../design/09-Claude-Code适配层.md) |
| 会话与团队 | [会话与聊天子系统](../design/10-会话与聊天子系统.md) · [待办、提示词与周报](../design/11-待办提示词与周报.md) · [AI 团队：群组协作](../design/26-AI团队-群组协作.md) |
| 工作区与任务 | [工作区：文件、Git 与终端](../design/12-工作区-文件-Git-终端.md) · [任务中心与触发器](../design/16-任务中心与触发器.md) |
| 工作流 | [图模型与校验](../design/13-工作流-图模型与校验.md) · [调度与执行](../design/14-工作流-调度与执行.md) · [审核、续跑与产物](../design/15-工作流-审核续跑与产物.md) |
| 数字员工 | [数字员工与能力绑定](../design/17-数字员工与能力绑定.md) |
| 能力资产 | [MCP 服务管理](../design/18-MCP服务管理.md) · [Skill 技能管理](../design/19-Skill技能管理.md) · [知识库与全文检索](../design/20-知识库与全文检索.md) |
| 记忆与设置 | [Agent 记忆系统](../design/21-Agent记忆系统.md) · [设置与 Agent 配置](../design/22-设置与Agent配置.md) |
| 工程保障 | [安全与数据隔离](../design/23-安全与数据隔离.md) · [构建、打包、发布与更新](../design/24-构建打包发布与更新.md) · [测试与质量保障](../design/25-测试与质量保障.md) |

## 路线图

> 菜单名称与侧栏一致；「规划中」为探索方向，不代表版本承诺。

| 菜单 | 说明 | 状态 |
|---|---|---|
| 会话管理 | 多会话并行，支持流式输出、工具授权、图片与历史回放 | ✅ |
| 工作区 | 文件树、Git 变更与终端 | ✅ |
| 待办事项 | 待办与周报 | ✅ |
| 工作流 | 可视化编排、并行分支、人工审核、多实例运行与断点续跑 | ✅ |
| 触发器 | 定时与事件触发 | ✅ |
| 自动化任务 | 无人值守执行与任务看板 | ✅ |
| MCP | 统一管理 stdio / HTTP / SSE 服务 | ✅ |
| SKILL | 创建、编辑与管理全局技能 | ✅ |
| 提示词 | 保存常用指令，输入框用 @ 引用 | ✅ |
| 知识库 | 文件夹整理 Markdown 资料，按需检索并注入上下文 | ✅ |
| 数字员工 | 可复用人设，绑定 MCP、Skill 与知识库 | ✅ |
| Agent 配置 | 检测本机 CLI，配置连接与模型 | ✅ |
| 记忆管理 | 全局、项目、员工三级记忆：记忆页维护，对话自动归档 | ✅ |
| 用量统计 | 本地用量账本、多维统计与 Excel 导出 | ✅ |
| 交付 | Windows / macOS / Linux 打包、CI 发布与更新检测 | ✅ |
| 数字团队 | 通用助手协调分派，多员工接力协作、共享上下文与工作区 | ✅ |
| 智能组织 | 以团队结构与分派规则让重复工作自动流转 | 规划中 |

## 社区与支持

- **微信**：扫码添加作者微信，反馈问题或交流使用心得。

  <img src="../../resources/qrcode/wechat-qr.png" alt="作者微信二维码" width="160" />

- **公众号**：扫码关注，获取项目动态与 AI 开发文章。

  <img src="../../resources/qrcode/wechat-official-qr.jpg" alt="作者公众号二维码" width="160" />

- **联系邮箱**：合作或私下咨询，欢迎发邮件：
  - [yang_shunling@163.com](mailto:yang_shunling@163.com)
  - [yangshunling007@gmail.com](mailto:yangshunling007@gmail.com)
- **反馈与想法**：使用中遇到问题，或有功能建议？欢迎[提交 Issue](https://github.com/yangshunling/NovaStudio/issues)。
- **支持我们**：给这个仓库点个 [Star](https://github.com/yangshunling/NovaStudio)，关注后续更新。

## 许可证

Nova Studio 是自由且开源的软件，遵循 [MIT 许可证](../../LICENSE)。
