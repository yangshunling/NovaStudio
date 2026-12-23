<h1 align="center">
  <a href="https://github.com/yangshunling/NovaStudio"><img src="../../resources/logo.png" alt="Nova Studio" width="40" valign="middle" /></a> Nova Studio
</h1>

<p align="center">
  <a href="https://github.com/yangshunling/NovaStudio/releases"><img src="https://img.shields.io/github/v/release/yangshunling/NovaStudio?style=flat&amp;label=version&amp;color=2EA44F" alt="最新版本" /></a>
  <img src="https://img.shields.io/badge/Electron-31-47848F?style=flat&amp;logo=electron&amp;logoColor=white" alt="Electron：31" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat&amp;logo=react&amp;logoColor=white" alt="React：18" />
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D4?style=flat" alt="平台：Windows、macOS、Linux" />
  <img src="https://img.shields.io/badge/license-MIT-F59E0B?style=flat" alt="授權：MIT" />
</p>

<p align="center">
  <a href="../../README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <b>繁體中文</b> · <a href="README.ko.md">한국어</a> · <a href="README.ja.md">日本語</a> · <a href="README.es.md">Español</a> · <a href="README.ru.md">Русский</a>
</p>

<h3 align="center"><a href="https://github.com/yangshunling/NovaStudio/releases"><ins>下載 Nova Studio</ins></a></h3>

<p align="center">Windows x64 · macOS（Intel 與 Apple 晶片）· Linux（AppImage / deb）</p>

<p align="center">
  <a href="../../resources/preview/封面.png"><img src="../../resources/preview/封面.png" alt="Nova Studio 品牌封面：一個視窗，管理你的整個 AI 數位團隊" width="100%" /></a>
</p>

<p align="center">
  <strong>本機優先的 AI 數位團隊工作台。</strong><br>
  把一次性的對話，沉澱為可重用的角色、可編排的流程、可追溯的產出。
</p>

<p align="center">
  <a href="#session">工作階段工作台</a> · <a href="#teams">數位團隊</a> · <a href="#workflow">工作流程</a> · <a href="#employees">數位員工</a> · <a href="#assets">資產</a> · <a href="#workspace">工作區</a> · <a href="#usage">用量統計</a> · <a href="#memory">記憶管理</a> · <a href="#local-first">本機優先</a>
</p>

---

<a name="session"></a>

## 01 · 工作階段工作台

多個工作階段並行，歷史完整保留，重新啟動後仍可繼續回放。

<p align="center"><a href="../../resources/preview/Nova夜.png"><img src="../../resources/preview/Nova夜.png" alt="工作階段工作台：左側工作階段清單，中間對話與工具呼叫，右側檔案樹與 Git" width="100%"></a></p>

<p align="center"><sub>多工作階段並行 · 思考過程與工具呼叫可展開 · 右側檔案樹、Git 與終端機</sub></p>

- 串流展示思考過程、工具呼叫與回答。
- 支援 Markdown、表格與程式碼高亮。
- 支援工作階段層級的權限模式與工具授權。
- 支援圖片貼上、拖曳與選取。

<a name="teams"></a>

## 02 · 數位團隊

把數位員工拉進一個群組，像群組聊天一樣把需求交給整個團隊，分派、銜接與彙整自動完成。

<p align="center"><a href="../../resources/preview/数字团队.png"><img src="../../resources/preview/数字团队.png" alt="數位團隊：左側團隊清單，中間群組訊息流與成員 @ 分派，右側工作區檔案" width="100%"></a></p>

<p align="center"><sub>通用助手協調分派 · 成員依序接力 · 共享上下文與工作區</sub></p>

- 通用助手作為協調者，先把需求媒合給最合適的成員並用 `@` 分派；成員完成後自動接手，需要下一步就繼續安排，全部完成再統一彙整。
- 也可以在輸入框直接 `@` 指定某位成員先處理，完成後同樣由通用助手接手收尾。
- 群組內成員共享同一份對話上下文，各自帶著自己的角色、技能、工具與記憶工作。
- 成員可隨時加入或移出，新成員立刻能看到群組內全部歷史。
- 右側直接查看團隊綁定工作區的檔案、Git 與終端機。

<a name="workflow"></a>

## 03 · 工作流程

節點引用數位員工，連線決定先後。分支並行、匯合等待，每一步的結果與產出都會保存。

<p align="center"><a href="../../resources/preview/工作流.png"><img src="../../resources/preview/工作流.png" alt="工作流程畫布：需求釐清、架構方案、前後端並行實作、程式碼審查、回歸測試" width="100%"></a></p>

<p align="center"><sub>需求釐清 → 架構方案 → 前後端並行實作 → 程式碼審查 → 回歸測試 → 結束</sub></p>

- 視覺化畫布：拖曳、縮放、自動佈局與復原／重做。
- 支援並行分支、匯合與失敗處理。
- 支援人工審核關卡，修改後可繼續執行。
- 支援畫布內偵錯，執行記錄與產出可追溯。

<a name="employees"></a>

## 04 · 數位員工

人設、職責與可用能力，定義一次，多處重用。

<p align="center"><a href="../../resources/preview/数字员工.png"><img src="../../resources/preview/数字员工.png" alt="數位員工卡片：頭像、職位、職責與綁定的 MCP、Skill、知識庫" width="100%"></a></p>

<p align="center"><sub>架構師 · 產品經理 · 需求分析師 · 前端／後端工程師 · 測試工程師 · 資料分析師 · 程式碼審查員</sub></p>

- 在工作階段中用 `@` 指定本輪回答的數位員工。
- 工作流程節點直接引用數位員工，無需重複設定。
- 可為員工綁定 MCP、Skill 與知識庫，一鍵啟用或停用。

<a name="assets"></a>

## 05 · 資產

Skill、MCP、知識庫與提示詞統一沉澱為可引用的資產，按需綁定給數位員工。

<p align="center"><a href="../../resources/preview/MCP.png"><img src="../../resources/preview/MCP.png" alt="MCP 服務卡片：transport、位址、描述與引用該服務的員工人數" width="100%"></a></p>

<p align="center"><sub>MCP · stdio / HTTP / SSE 統一管理</sub></p>

- MCP：統一管理 stdio / HTTP / SSE 三類服務。
- Skill：建立、編輯與刪除全域技能。
- 知識庫：分目錄管理 Markdown 資料，按需檢索並注入上下文。
- 提示詞：保存常用指令，在輸入框用 `@` 引用。

<a name="workspace"></a>

## 06 · 工作區

不必離開 Nova，右側常駐檔案樹、Git 狀態與終端機。

<p align="center"><a href="../../resources/preview/工作区.png"><img src="../../resources/preview/工作区.png" alt="工作區：變更清單、diff、分支與提交" width="100%"></a></p>

<p align="center"><sub>變更清單 · diff · 分支與提交在同一個主控台</sub></p>

- 常駐檔案樹，按需展開，預覽唯讀。
- 變更清單、diff、分支切換與提交在同一主控台完成。
- 終端機與對話並排，無需離開 Nova。

<a name="usage"></a>

## 07 · 用量統計

每一次對話、工作流程與自動化執行都會記入本機用量帳本。

<p align="center"><a href="../../resources/preview/用量统计.png"><img src="../../resources/preview/用量统计.png" alt="用量統計：總覽指標、token 消耗堆疊圖、Token 組成、時段熱力圖與工作階段 Top 榜" width="100%"></a></p>

<p align="center"><sub>區間總覽 · token 趨勢與組成 · 時段熱力圖 · 工作階段 Top 榜</sub></p>

- 區間總覽：token 總消耗、費用、輪次與快取讀占比，按今日／近 7 天／近 30 天／近 90 天／全部切換。
- 趨勢與組成：token 類型堆疊圖，支援表格檢視與點擊展開明細。
- 多維分析：時段熱力圖、工作階段 Top 榜，以及來源、數位員工、模型與工作區排行。
- 篩選與匯出：按來源、數位員工與模型篩選，一鍵匯出 Excel 明細。
- 費用以 CLI 回報為準；未回報時按模型價目估算。

<a name="memory"></a>

## 08 · 記憶管理

全域、專案、員工三類記憶集中在一處：從對話自動歸檔、按作用域篩選管理，並在新會話中自動注入。

<p align="center"><a href="../../resources/preview/记忆管理.png"><img src="../../resources/preview/记忆管理.png" alt="記憶管理總覽：全域、專案、員工三類記憶卡片與最近更新的記憶" width="100%"></a></p>

<p align="center"><sub>總覽 · 全域 / 專案 / 員工三類作用域 · 最近更新的記憶</sub></p>

- 三類作用域：全域使用者偏好、專案工作區知識、數位員工工作約定。
- 每輪一次歸檔：模型先判斷作用域歸屬再歸納總結，宿主校驗、跨作用域去重後寫入對應作用域。
- 搜尋與篩選：專案記憶依工作區 + 維度，員工記憶依員工 + 維度，全域記憶依維度篩選。
- 單行卡片、置頂優先排序，支援置頂、編輯、刪除，以及為任意作用域新增記憶。
- 注入優先順序：專案 > 員工 > 全域，各自獨立預算與會話快照。

<a name="local-first"></a>

## 本機優先

你的程式碼、資料與工作階段歷史不存放在任何 Nova 雲端服務中。所有狀態，都留在你自己的機器上。

不做 Nova 雲端帳號、模型託管、知識庫向量化、多人協作與權限系統——單機、單使用者、本機優先。

<a name="quick-start"></a>

## 快速開始

### 安裝使用

1. **安裝 Nova Studio** —— 從 [Releases](https://github.com/yangshunling/NovaStudio/releases) 下載對應平台的安裝包，或按下方說明從原始碼執行。
2. **啟動 Nova Studio** —— 自動偵測本機 Claude Code。
3. **安裝 Claude Code** —— 若偵測到未安裝，點擊一鍵安裝。
4. **開啟工作階段** —— 直接開始對話，需要讀寫檔案時再綁定工作區。
5. **建立員工** —— 填寫人設與職責，勾選 MCP、Skill 與知識庫。
6. **串成工作流程** —— 拖上畫布，設定並行與審核，點「偵錯」。

### 從原始碼執行

需要 Node.js 22+、npm 9+。打包腳本支援 Windows、macOS 與 Linux；推送 `v*` tag 後由 GitHub Actions 自動建置並發佈三端安裝包。

```bash
npm install           # 安裝相依套件
npm run dev           # 開發模式：熱更新視窗
npm run build         # 建置到 out/
npm run package:win   # 打包 Windows 安裝包到 release/
npm run package:mac   # 打包 macOS dmg / zip 到 release/
npm run package:linux # 打包 Linux AppImage / deb 到 release/
```

<a name="docs"></a>

## 文件

27 篇工程文件，涵蓋產品定位、架構決策與實作細節。

| 分類 | 文件 |
|---|---|
| 產品與設計 | [產品定位與功能全景](../design/00-产品定位与功能全景.md) · [頁面與互動規格](../design/01-页面与交互规格.md) · [設計系統與主題面板](../design/02-设计系统与皮肤.md) |
| 架構基礎 | [技術棧與工程結構](../design/03-技术栈与工程结构.md) · [系統架構與關鍵決策](../design/04-系统架构与关键决策.md) |
| 資料與 IPC | [資料模型與資料庫](../design/05-数据模型与数据库.md) · [IPC 契約參考](../design/06-IPC契约参考.md) |
| 前端與執行環境 | [前端架構與狀態管理](../design/07-前端架构与状态管理.md) · [Agent 執行環境抽象](../design/08-Agent运行时抽象.md) · [Claude Code 適配層](../design/09-Claude-Code适配层.md) |
| 工作階段與團隊 | [工作階段與聊天子系統](../design/10-会话与聊天子系统.md) · [待辦、提示詞與週報](../design/11-待办提示词与周报.md) · [AI 團隊：群組協作](../design/26-AI团队-群组协作.md) |
| 工作區與任務 | [工作區：檔案、Git 與終端機](../design/12-工作区-文件-Git-终端.md) · [任務中心與觸發器](../design/16-任务中心与触发器.md) |
| 工作流程 | [圖模型與驗證](../design/13-工作流-图模型与校验.md) · [排程與執行](../design/14-工作流-调度与执行.md) · [審核、續跑與產出](../design/15-工作流-审核续跑与产物.md) |
| 數位員工 | [數位員工與能力綁定](../design/17-数字员工与能力绑定.md) |
| 能力資產 | [MCP 服務管理](../design/18-MCP服务管理.md) · [Skill 技能管理](../design/19-Skill技能管理.md) · [知識庫與全文檢索](../design/20-知识库与全文检索.md) |
| 記憶與設定 | [Agent 記憶系統](../design/21-Agent记忆系统.md) · [設定與 Agent 配置](../design/22-设置与Agent配置.md) |
| 工程保障 | [安全與資料隔離](../design/23-安全与数据隔离.md) · [建置、打包、發佈與更新](../design/24-构建打包发布与更新.md) · [測試與品質保障](../design/25-测试与质量保障.md) |

## 路線圖

> 選單名稱與側欄一致；「規劃中」為探索方向，不代表版本承諾。

| 選單 | 說明 | 狀態 |
|---|---|---|
| 工作階段管理 | 多工作階段並行，支援串流輸出、工具授權、圖片與歷史回放 | ✅ |
| 工作區 | 檔案樹、Git 變更與終端機 | ✅ |
| 待辦事項 | 待辦與週報 | ✅ |
| 工作流程 | 視覺化編排、並行分支、人工審核、多執行個體運行與中斷續跑 | ✅ |
| 觸發器 | 定時與事件觸發 | ✅ |
| 自動化任務 | 無人值守執行與任務看板 | ✅ |
| MCP | 統一管理 stdio / HTTP / SSE 服務 | ✅ |
| SKILL | 建立、編輯與管理全域技能 | ✅ |
| 提示詞 | 儲存常用指令，輸入框用 @ 引用 | ✅ |
| 知識庫 | 資料夾整理 Markdown 資料，按需檢索並注入上下文 | ✅ |
| 數位員工 | 可重複使用的人設，綁定 MCP、Skill 與知識庫 | ✅ |
| Agent 設定 | 偵測本機 CLI，設定連線與模型 | ✅ |
| 記憶管理 | 全域、專案、員工三級記憶：記憶頁維護，對話自動歸檔 | ✅ |
| 用量統計 | 本機用量帳本、多維統計與 Excel 匯出 | ✅ |
| 交付 | Windows / macOS / Linux 打包、CI 發布與更新檢查 | ✅ |
| 數位團隊 | 通用助手協調分派，多員工接力協作、共享上下文與工作區 | ✅ |
| 智慧組織 | 以團隊結構與分派規則讓重複工作自動流轉 | 規劃中 |

## 社群與支援

- **微信**：掃碼加入作者微信，回報問題或交流使用心得。

  <img src="../../resources/qrcode/wechat-qr.png" alt="作者微信 QR Code" width="160" />

- **公眾號**：掃碼關注，獲取專案動態與 AI 開發文章。

  <img src="../../resources/qrcode/wechat-official-qr.jpg" alt="作者公眾號 QR Code" width="160" />

- **聯絡信箱**：合作或私下諮詢，歡迎寄信：
  - [yang_shunling@163.com](mailto:yang_shunling@163.com)
  - [yangshunling007@gmail.com](mailto:yangshunling007@gmail.com)
- **回饋與想法**：使用中遇到問題，或有功能建議？歡迎[提交 Issue](https://github.com/yangshunling/NovaStudio/issues)。
- **支持我們**：給這個儲存庫點個 [Star](https://github.com/yangshunling/NovaStudio)，關注後續更新。

## 授權條款

Nova Studio 是自由且開源的軟體，遵循 [MIT 授權條款](../../LICENSE)。
