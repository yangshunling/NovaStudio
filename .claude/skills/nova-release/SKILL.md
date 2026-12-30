---
name: nova-release
description: NovaStudio 发版标准流程。把 dev 分支的改动合并到 master，升级版本号，按固定格式编写版本说明与 CHANGELOG，打包 Windows 安装包并发布到 GitHub Release，最后把说明写入 Release 页面。当用户提到「发版」「发布新版本」「打包发布」「发布 0.x」「release」「写版本说明」「合并到 master」「上传安装包」时使用，即使没有明确说「发版」也要触发。
---

# NovaStudio 发版

按本流程发版。核心目标是：**日常代码只进 `dev`，`master` 只承接发版合并**；Release 页面必须有说明，且格式与历史版本一致。

## 0. 先确认三件事

动手前先确认，缺少任何一项就先向用户说明：

1. 当前在 `dev` 分支，且 `git status` 干净（有未提交改动先提交到 `dev`）；
2. 目标版本号（新功能升 MINOR，纯修复升 PATCH）；
3. 本次版本的一句话主题，用于说明与提交信息。

**用户已授权全流程自动执行**：不要再停在「请确认版本号 / 说明全文」这类节点上等回复，直接从版本号选择一路跑到打包发布与核验，最后一次性汇报结果。版本号、主题与说明由代理按本流程规则自行决定。

只在真正被卡住时停下来告诉用户：缺少 `GH_TOKEN`、合并冲突无法自动解决、构建或上传失败需要人工判断。其余情况一律继续执行。

## 1. 升级版本号

`package.json` 的 `version` 是唯一版本源，不要在任何其它地方维护第二份。

```bash
npm version X.Y.Z --no-git-tag-version
```

## 2. 写版本说明（严格按此格式）

保存到 `release-notes/release-notes-X.Y.Z.md`（该目录纳入 git，不要放 `release/`，那里被 gitignore）。

```markdown
## 2026-12-18

### ✨ 新增功能

#### 功能名

- 短句。
- 短句。

#### 功能名

- 短句。

### 🐛 修复

- 短句。
- 短句。
```

格式规则（写之前先翻阅 `release-notes/` 下最近几个版本找语感；以下硬性要求为 2026-12-22 v1.3.3 发版时用户明确确认）：

- 标题固定 `## YYYY-MM-DD`，只写日期，不再写版本号；
- 正文开头**不要** `>` 引用式概述；
- **不要**写「升级说明」小节；
- 功能小节用 `####`，每条**尽量一行、一句话**；
- **覆盖本次主要用户可感知变化，不能过于简约**：条目适中（通常 5–10 条），按主题分组覆盖所有主要功能、体验与修复；不要逐条罗列细碎的内部优化，但也不要只留两三条导致遗漏大量改动；一个主题合并成一条；
- **每条一句话讲清改了什么功能即可**：可以补充用户可感知的效果（现在能做什么、体验有何变化），但不展开实现细节、不堆叠多个功能点、不写“更流畅”之类泛泛描述；
- **UI / 外观类变化可简短带过**：可归入「### 🎨 外观与体验」小节，用一句话说明用户看得到的变化；纯内部样式实现与细小修复不写；
- **修复只写用户会遇到的问题**：一条一句，不写内部原因与修复手段；
- **不写实现细节**：不写文件名、函数名、字段名、SQL、数据库表 / 迁移、chunk、内部重构、模块拆分、阈值参数、测试项等；这些只放 CHANGELOG；
- 同一功能点合并不拆分，能一句说清就不写两句；没有的板块直接省略，不要留空标题；
- 全中文，句末用「。」。

粒度参考（以 v1.0.0–v1.2.0 以及 v1.3.3 确认版为准）：

- ✅「群聊支持成员互相 `@` 接力，被 `@` 的成员直接接话，无需通用助手中转。」
- ✅「工作流、触发器卡片重新布局，常用操作可直接在卡片上完成。」
- ❌「模型选择器标出当前模型；文件写入类工具默认展开；下拉选择框显示更完整。」（UI 细节，且一条塞了多个点）
- ❌「新增 `subagent_event` 转发字段，在 stream-json 解析层按 `agentId` 聚合后写入 …」（实现细节）

GitHub Release 页面标题只写版本号（如 `1.2.1`），不带产品名，由 `scripts/publish-release-notes.mjs` 自动处理。

## 3. 更新 CHANGELOG.md

在文件顶部插入新版本小节，格式沿用现有条目：

```markdown
## vX.Y.Z — YYYY-MM-DD

### 新增功能

**功能名**

- 可以比 Release 说明更细，允许写行为边界、实现约束与 UI 调整细节。

### 变更与优化

**内部主题**

- ...

### 修复

- ...

### 升级说明

- ...
```

CHANGELOG 是给开发者看的明细，Release 页面是给用户看的简述；实现细节、迁移、内部调整写在 CHANGELOG，不写进 Release notes。

## 4. 提交并合并到 master

```bash
git add CHANGELOG.md package.json package-lock.json release-notes/release-notes-X.Y.Z.md
git commit -m "发布 X.Y.Z：<一句话主题>"
git push origin dev

git checkout master
git merge --no-ff dev -m "发布 X.Y.Z：<一句话主题>"
git push origin master dev
```

必须用 `--no-ff` 保留版本边界，便于回滚与对比。发布动作只能在 `master` 上执行：GitHub Release 的标签跟的是 master HEAD，别把未合并的 `dev` 提交带进标签。

## 5. 打包发布

打包前先确认没有正在运行的开发实例（`npm run dev` 启动的 Electron 会锁住 `node_modules/better-sqlite3/build/Release/better_sqlite3.node`，导致 electron-builder 重建原生模块失败）：

```powershell
Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Select-Object ProcessId,CommandLine
```

有指向本项目 `node_modules\electron` 的进程时先结束进程树再打包；该环境问题属允许自行处理的情形。

Windows 上 token 通常在用户环境变量里，当前 shell 可能还没继承：

```powershell
$env:GH_TOKEN=[Environment]::GetEnvironmentVariable('GH_TOKEN','User'); npm run package:win:publish
```

这条命令依次完成：`electron-vite build` → `electron-builder --win --publish always` → `node scripts/publish-release-notes.mjs`。

`GH_TOKEN` 没有时先让用户配置（fine-grained PAT，仓库选择 NovaStudio，Contents: Read and write）。也可以用 `git credential fill` 的 GCM token 兜底，但优先用环境变量。

## 6. 发布后核验

不要只看命令退出码。用 API 核对 Release 与说明：

```bash
curl -s https://api.github.com/repos/yangshunling/NovaStudio/releases/tags/vX.Y.Z \
  | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s);console.log('draft:',r.draft,'name:',r.name,'bodyLen:',(r.body||'').length);console.log(r.assets.map(a=>a.name+' '+a.state).join('\n'))})"
```

同时确认：

- `release/latest.yml` 的 `version` 已是新版本；
- `git ls-remote --tags origin` 能看到 `vX.Y.Z`，且指向发布提交；
- Release 标题为纯版本号，正文首行为 `## YYYY-MM-DD`，内容简短且只讲业务功能。

如果 Release 已上传但 `bodyLen` 为 0，补跑：

```bash
npm run release:notes
```

## 7. 收尾

```bash
git checkout dev
```

后续开发继续在 `dev` 上提交。

## 常见问题

| 现象 | 原因 | 处理 |
|---|---|---|
| Release 页面没有说明 | electron-builder 创建 Release 时只传 tag/name，不带 body | 运行 `npm run release:notes`；已默认串联在发布命令末尾 |
| 说明脚本报「还没有 vX.Y.Z 的 Release」 | 刚创建的 Release 短暂不可见，或打包进程异常退出 | 脚本已内置重试；仍失败就等几秒重跑 `npm run release:notes` |
| 说明脚本 404 | GitHub 没有按 tag PATCH 的接口 | 脚本已改为先取 release id 再 PATCH，不要改回按 tag 更新 |
| 重跑发布没有重新上传 | Release 已发布超过 2 小时会被跳过 | 先删除该 Release 再重发，或直接升 PATCH 版本 |
| 打包结尾出现 libuv 断言 | electron-builder 在 Node 24 退出时的清理问题 | 不影响产物与 Release；以第 6 步 API 核验为准 |
| 打包重建 better-sqlite3 失败（EBUSY/EPERM） | 开发实例占用了原生模块 | 关闭 `npm run dev` 进程树后重新打包 |
| 安装包启动黑屏 | markdown 依赖被拆成循环 chunk | 检查 `electron.vite.config.ts` 是否重新拆出 markdown chunk |
| `latest.yml` 没有 releaseNotes | 未配置 `releaseInfo` | 当前应用内不展示更新说明，可忽略 |
