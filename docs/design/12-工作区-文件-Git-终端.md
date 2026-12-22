# 12 工作区 — 文件、Git 与终端

## 1. 目的与边界

本层覆盖：

- 工作区（复用项目实体）的登记、排序、切换与删除；
- 工作区文件树与懒加载（含已加载节点搜索、删除到系统回收站）；
- 文件预览与文本编辑（文本 / Markdown / HTML / SVG / 图片 / PDF / 音视频 / 字幕 / 字体 / Office / 二进制）；
- Git 工作区状态与 Git 面板（状态、差异、暂存 / 提交、分支、提交历史、推送 / 拉取、多步操作续止、自动生成提交信息）；
- 基于 node-pty 的系统终端；
- 会话页的右侧文件面板与文件 / 终端标签，以及工作区页的文件 / Git 工作台。

不包含：

- 工作流产物目录（见 15）；
- 知识库 / Skill 文件（见 20 / 19）。

---

## 2. 工作区 = 项目

### 2.1 概念

工作区在 DB 里就是 `projects` 表：

```ts
interface Project {
  id: string;
  name: string;
  cwd: string;
  createdAt: number;
  updatedAt: number;
}
```

- 会话可选绑定工作区；输入框旁的工作区选择器通过 `switchWorkspace` 绑定 / 切换 / 解绑，运行中拦截，已有对话上下文时须二次确认；主进程 `session:setProject` 会校验运行状态、先导入旧 CLI 历史，再落库新目录并在消息流中插入 system 分隔提示；
- 工作流必须归属一个工作区；
- 工作区是文件树、`@` 文件引用、终端、产物目录的根；
- 新增 / 删除统一在「工作区」页面完成，其他页面只读取；工作区列表支持搜索以及拖动 / 右键菜单排序（`project:reorder`）。

### 2.2 创建

`project:create` handler：

```ts
const trimmed = name.trim();
if (!trimmed) throw new Error(t("workspaces.errors.projectNameEmpty"));
if (!cwd || !existsSync(cwd) || !statSync(cwd).isDirectory()) {
  throw new Error(t("workspaces.errors.projectDirInvalid"));
}

const duplicate = listProjects(getDbContext()).find(
  (project) =>
    normalizePathForCompare(project.cwd) === normalizePathForCompare(cwd),
);
if (duplicate) {
  throw new Error(
    t("workspaces.errors.projectDuplicateDir", { name: duplicate.name }),
  );
}

return createProject(getDbContext(), trimmed, cwd);
```

- 目录必须存在且是文件夹；
- 路径归一化（分隔符、尾斜杠、Windows 大小写由 `normalizePathForCompare` 处理）后去重；
- 渲染层同样做一次 `samePath` 检查，避免用户先看到错误再提示。

### 2.3 删除

`project:delete` handler：

```ts
if (runner.hasActiveRunInWorkspace(id)) {
  throw new Error(t("workspaces.errors.projectActiveRuns"));
}
// 同步把该工作区的 pending 自动化任务置为失败，避免清理期间调度器又建会话
for (const task of listAutomationTasks(getDbContext())) {
  if (task.projectId !== id || task.status !== "pending") continue;
  updateAutomationTask(getDbContext(), task.id, {
    status: "failed",
    error: t("workspaces.errors.projectDeletingTaskCancelled"),
    completedAt: Date.now(),
  });
}
await runner.withMaintenance({ workspaceId: id }, () =>
  deleteWorkspaceData(id, { service, ctx: getDbContext() }),
);
```

`deleteWorkspaceData`（见 15）：

1. 删除该工作区下所有工作流（运行记录、节点、事件、尝试、会话、产物）；
2. `releaseProject` 中断并清理普通会话；
3. `db.deleteProject`；
4. 清理各会话的运行时目录 `runtime/<sessionId>`；
5. 删除 `.novastudio/workflows`；若 `.novastudio` 中只剩 Nova 生成的 `.gitignore`，一并移除；
6. **不删除用户目录本身**。

渲染层删除成功后关闭对应工作区的终端标签并清除按工作区保存的 Tab 状态。

### 2.4 打开目录

`project:reveal` → `revealPath`：先 `shell.openPath(project.cwd)`，失败再 `shell.showItemInFolder`。

---

## 3. 文件树

### 3.1 懒加载

`project:listFiles(projectId, subPath?)`：

- 只列当前层，不递归；
- 渲染层根目录与每个展开目录分别请求；
- 最多 200 项。

### 3.2 按需监听

工作区文件面板不再递归监听整棵树，而是由渲染层声明「当前需要监听的目录集合」：

- 根目录 + 当前展开的目录，每个目录一个非递归 `fs.watch`；
- 同一工作区可能同时有多个视图在监听（右侧面板、工作区文件页、当前文件所在目录），渲染层 `lib/file-watch.ts` 按「来源」登记目录集合并取并集后再发给主进程，避免后挂载的视图覆盖前一个；
- 离开文件标签、目录收起、面板 / 视图隐藏或切换工作区时，从集合中移除并释放句柄；
- 目录集合通过 `workspace:watch` 同步给主进程，并集为空等同于关闭监听；
- 主进程按项目合并 250ms 内的多次变化，只推送变化的相对目录（`workspace:changed`）；
- 渲染层只重拉脏目录，展开状态与滚动位置不受影响；展开状态按工作区 + 来源（`workspace-panel` / `files-tab`）持久化到 `localStorage`；
- 监听失败（无权限、inotify 上限）静默跳过，由界面上的手动刷新兜底，不轮询目录。

### 3.3 忽略规则

```ts
// src/main/files/ignore.ts
const IGNORED_DIR_NAMES = new Set([
  "node_modules", ".git", "dist", "build", ".next", ".nuxt", ".output",
  ".svelte-kit", ".turbo", ".vercel", "coverage", ".cache",
  "__pycache__", ".pytest_cache", ".mypy_cache", ".ruff_cache",
  "target", ".gradle", ".idea", ".vscode",
]);
const IGNORED_FILE_PREFIXES = [".DS_Store"];
```

列目录与监听共用同一份规则：列目录时跳过的目录，监听时也不上报事件，避免安装依赖触发海量刷新。

### 3.4 路径安全

```ts
const cwd = await realpath(project.cwd);
const target = await resolveInsideReal(cwd, subPath ?? "");
if (!target) return [];
```

- `subPath` 由渲染层传入，不可信；
- 词法 + realpath 双重校验；
- 符号链接逃逸被拦截。

### 3.5 排序

- 文件夹在前；
- 同类型按名称 `localeCompare`。

### 3.6 Git 状态覆盖

右侧文件面板（`WorkspacePanel`）与工作区页文件树（`FilesTab`）共用 `useFileTree` 的 Git 状态索引：

- `statusByPath`：文件 → 状态；
- `directoryStatusByPath`：目录 → 最高优先级状态 + 文件计数（优先级：冲突 > 删除 > 新增 / 未跟踪 > 重命名 > 复制 > 修改 > 其它）；
- 右侧面板额外用 `deletedEntriesByDir` / `mergeDeletedEntries` 把被 Git 标记删除、但已不在目录列表中的路径补为占位行，显示为 `D` 且不可打开 / 定位 / 删除；工作区页文件树直接使用 `GitStatusDetail`（`displayStatus` 优先取工作区状态）映射；
- 工作区页文件树还通过 `isDirty` 在行尾显示未保存圆点。

状态标记：

| 状态 | 标记 | 颜色 |
|---|---|---|
| untracked | U | git-added |
| added | A | git-added |
| modified | M | git-modified |
| deleted | D | git-deleted |
| renamed | R | git-renamed |
| copied | C | git-copied |
| conflicted | ! | git-conflicted |
| changed | M（右侧面板文件树）/ T（工作区页文件树与 Git 面板） | text-secondary |

Git 状态色是独立的固定语义色（暗色 / 浅色各一套），不随皮肤强调色变化；
强调色调整不会影响 M / A / D / R / C / ! 的辨识。

### 3.7 搜索、错误与删除

- 搜索只在已加载的节点内按名称 / 路径过滤（不额外扫描磁盘），最多展示 300 条；
- 目录读取失败只在对应目录行下提示错误并可就地重试，不替换整棵树；
- 文件 / 文件夹右键可「引用到输入框」（`@路径`）、「在文件夹中显示」、「删除」；
- 删除走 `project:deleteFile`：主进程重新 `resolveProjectFile`（词法 + realpath 校验）、拒绝空路径删除根目录，使用 `shell.trashItem` 移入系统回收站（目录整棵子树可整体找回）；
- 删除前二次确认并检查未保存草稿；成功后摘除树缓存与展开记录，关闭指向该路径（含目录下后代）的预览标签并清理脏登记；
- 当前没有文件 / 目录重命名能力。

---

## 4. 文件预览

### 4.1 类型

```ts
type FilePreviewKind =
  | "text"
  | "markdown"
  | "html"
  | "image"
  | "pdf"
  | "audio"
  | "video"
  | "svg"
  | "font"
  | "subtitle"
  | "office"     // Word / Excel / PPT，交给独立查看器
  | "binary";
```

Office 文档与 PDF 由 `OfficeViewer` 渲染：主进程只返回类型与大小，不读取正文；查看器页面跑在主进程 127.0.0.1 回环服务里（开发期由 Vite 提供同源页面），通过 postMessage 与宿主通信；PDF 查看器加载失败时回落到 Chromium 内置查看器（`PdfEmbed`）。

`html`（`.html / .htm / .xhtml`）与 Markdown、`svg` 一样提供「渲染 / 源码」切换；
编辑态下三类文档还额外提供源码 / 预览 / 分屏切换（预览草稿按 300ms 节流）。

### 4.2 大小限制

| 常量 | 值 |
|---|---|
| `MAX_TEXT_BYTES` | 2MB（文本 / Markdown / HTML / SVG / 字幕读取与编辑基线） |
| `MAX_EMBED_BYTES` | 25MB（仅用于需要 base64 内联的 Markdown 内嵌图片；图片 / PDF 预览已改走流式协议，不再受此限） |
| `MAX_WRITE_BYTES` | 10MB（单次保存写入上限） |

### 4.3 分支

图片与 PDF 不再返回 base64 data URL（Chromium 的 URL 上限 2MB，
稍大的文件会静默失败成白框），只返回元信息；渲染层通过
`nova-preview://file/<文件名>?project=<id>&path=<相对路径>` 按需读取：

- `<img src>` 直接使用该协议（主进程流式返回，支持 Range）；
- PDF 优先交给独立查看器（`OfficeViewer` 的 PDF 路由）通过该协议按需拉取；查看器失败时回落 `PdfEmbed`：`fetch` 该协议后转成 Blob URL 交给 `<embed>`；
- `<audio>` / `<video>` 直接使用该协议，206 分段响应让进度条可拖动；
- 协议层返回 `content-type / accept-ranges / cache-control: no-store` 与 CORS 头，支持单段 Range 与跨源 `OPTIONS` 预检（供 PDF.js / 查看器使用）。

音视频只收录 Chromium 能解码的容器（音频：mp3 / wav / ogg / m4a / aac / flac /
opus / weba；视频：mp4 / m4v / webm / ogv / mov）。mkv / avi 等容器仍归为
`binary`；HEVC、AC-3 等编码不支持时，`<audio>` / `<video>` 的 `onError`
会提示改用系统程序打开。

字体（ttf / otf / woff / woff2）只返回元信息，渲染层用 `FontFace` 加载后展示
样张；不引入字体解析库。

字幕（srt / vtt / ass / ssa）按纯文本读取，渲染层解析成时间轴。视频同目录下
存在同名 `.vtt` / `.srt` 时（精确同名优先于 `movie.zh.srt`），会自动挂到
`<video>` 的 `<track>` 上：`.vtt` 直接使用，`.srt` 由渲染层转成 WebVTT 后
以 Blob URL 传入。ASS / SSA 只做时间轴预览，不自动挂载。

未知二进制不再只有「不支持预览」兜底：渲染层通过协议读取前 32KB，展示
十六进制与 ASCII。图片 / PDF 预览加载失败时界面提供重试与「用系统默认程序打开」入口，
不再受 base64 内联大小限制。

HTML 页面预览另走路径式地址 `nova-preview://<projectId>/<相对路径>`：
项目 id 放在 host 上，页面里的 `./style.css`、`../img/a.png` 等相对引用解析后
仍落在同一项目内。协议层为 html / css / js / json / 字体 返回正确的 MIME，
否则 Chromium 会以 MIME 不匹配拒绝样式表或模块脚本。

```ts
const officeKind = officeKindOf(extension);
if (officeKind) {
  return { kind: "office", officeKind, mimeType, size, mtimeMs };
}

if (AUDIO_MIME_TYPES[extension]) {
  return { kind: "audio", mimeType, size, mtimeMs };
}

if (VIDEO_MIME_TYPES[extension]) {
  const subtitle = await findSiblingSubtitle(fullPath);
  return {
    kind: "video",
    mimeType,
    size,
    mtimeMs,
    ...(subtitle ? { subtitlePath, subtitleKind } : {}),
  };
}

if (FONT_MIME_TYPES[extension]) {
  return { kind: "font", mimeType, size, mtimeMs };
}

if (extension === "svg") {
  return { kind: "svg", mimeType, size, mtimeMs, content, truncated };
}

if (IMAGE_MIME_TYPES[extension] || extension === "pdf") {
  return {
    kind: extension === "pdf" ? "pdf" : "image",
    mimeType,
    size,
    mtimeMs,
  };
}

const knownText = isTextFile(name);
if (!knownText && size > MAX_TEXT_BYTES) return binaryPreview(...);

const buffer = await readPrefix(fullPath, Math.min(size, MAX_TEXT_BYTES));
if (!knownText && looksBinary(buffer)) return binaryPreview(...);

const kind = isMarkdownFile(name)
  ? "markdown"
  : isHtmlFile(name)
    ? "html"
    : isSubtitleFile(name)
      ? "subtitle"
      : "text";
return {
  kind,
  content,
  language: languageForFile(name),
  truncated: size > MAX_TEXT_BYTES,
};
```

### 4.4 文本解码

```ts
function decodeText(buffer) {
  if (UTF-16 LE BOM) return buffer.subarray(2).toString("utf16le");
  if (UTF-16 BE BOM) swap(buffer.subarray(2)) + utf16le;
  if (UTF-8 BOM) return buffer.subarray(3).toString("utf8");
  return buffer.toString("utf8");
}
```

### 4.5 语言映射

`src/shared/code-language.ts` 的 `languageForFile(fileName)` 是主进程读取工作区文件、渲染层文件预览与知识库代码高亮共用的文件名 → Shiki 语言 ID 映射：

- 先按完整文件名匹配：`dockerfile` / `containerfile` → `dockerfile`、`makefile` / `gnumakefile` → `makefile`、`nginx.conf` → `nginx`；
- 再按小写扩展名映射，覆盖 js/mjs/cjs/jsx/ts/mts/cts/tsx/vue/svelte/py/rb/php/go/rs/java/kt/kts/scala/groovy/gradle/c/h/cc/cpp/cxx/hpp/hh/cs/swift/dart/lua/pl/r/jl/m/mm/sh/bash/zsh/fish/ps1/bat/cmd/sql/graphql/gql/proto/diff/patch/xml/svg/html/htm/xhtml/css/scss/sass/less/md/markdown/mdx/mdown/rst/adoc/tex/bib/json/jsonc/jsonl/ndjson/yaml/yml/toml/ini/cfg/conf/config/properties/env/csv/tsv 等；
- 无法识别时返回 `"text"`；
- `lib/shiki.ts` 显式引入常用语言包并按依赖整体注册、去重（避免 html / cpp 只注册依赖语法），渲染层 `ui/CodeView.tsx` 统一文件预览与知识库的只读高亮，加载中 / 超大 / 高亮失败时退回等宽纯文本。

### 4.6 二进制探测

前 8KB 出现 NUL → 二进制。

### 4.7 路径安全

```ts
async function resolveInside(root, candidate) {
  if (!isInside(root, candidate)) throw new Error("文件路径超出项目目录");
  const fullPath = await realpath(candidate);
  if (!isInside(root, fullPath)) throw new Error("文件路径超出项目目录");
  return fullPath;
}
```

### 4.8 Markdown 内嵌图片

`file:readEmbeddedImage(projectId, markdownPath, src)`：

- 远程 URL / data URL / `//` / `#` → 不处理；
- 去掉 `?query` / `#hash`，`decodeURIComponent`；
- `/` 开头按项目根解析，否则相对 Markdown 文件目录；
- 再次 `resolveInside`；
- 25MB 上限；
- 返回 data URL。

**为什么主进程读**：渲染进程无法直接访问本地文件（页面基址是 dev server / 应用目录）。

### 4.9 系统程序打开

- `file:openExternal` → `shell.openPath`；返回 `{ ok, error? }`；
- `file:reveal` → 在系统文件管理器中定位并选中文件（`shell.showItemInFolder`）；返回 `{ ok, error? }`；
- `project:reveal` → 用系统文件管理器打开工作区目录（`revealPath`：先 `shell.openPath`，失败再 `shell.showItemInFolder`）。

### 4.10 编辑与保存

文本类预览（`text` / `markdown` / `html` / `svg` / `subtitle`）在标题栏提供
「编辑」，进入后以等宽文本域展示完整内容，`Ctrl / ⌘ + S` 或编辑器工具栏
「保存」调用 `file:write`；标题栏同时显示「未保存 / 已保存」、「退出编辑」。

- **可编辑范围**：带有完整文本正文的预览类型；`truncated`（超过 2MB）只读；
  主进程保存前再探测一次，UTF-8 文件前 8KB 出现 NUL 视为二进制并拒绝；
  主进程同样拒绝磁盘上已超过 2MB 的文件；
- **路径校验**：主进程重新 `resolve` + `realpath`，越界 / 符号链接逃逸 /
  非普通文件一律拒绝；
- **编码与行尾**：渲染层草稿统一 LF；主进程读取原文件后按原编码
  （UTF-8 / UTF-16 LE / BE，含 BOM）与原行尾（LF / CRLF）重新编码，
  避免 Windows 文件保存后整篇变成「已修改」；
- **外部变更冲突**：读取时记下 `mtimeMs` 作为保存基线，保存时主进程比较磁盘
  mtime（阈值 1ms）并拒绝覆盖冲突（`conflict: true`）；界面监听文件所在目录，
  编辑期间外部变更时提示冲突，提供「重新加载（丢弃草稿）」或「覆盖保存」；
- **原子写入**：临时文件 + rename，并保留原文件权限；进程中断不会留下半截
  文件；单次写入上限 10MB；
- **未保存保护**：编辑态有改动时登记到 `lib/file-dirty.ts`，切换 / 关闭标签、
  关闭窗口前统一做三态确认（保存并关闭 / 不保存 / 取消）；
  草稿按标签暂存（`lib/file-draft-cache.ts`），组件因切换标签卸载后，只要磁盘
  内容仍与基线一致就恢复；若磁盘已变化则保留草稿并进入冲突提示。
  关窗确认时主进程询问未保存清单，已卸载标签的草稿仍可直接从缓存写回磁盘；
- **Markdown / HTML / SVG**：编辑的是源码，编辑态可在源码 / 预览 / 分屏之间切换
  实时预览编辑草稿；保存后仍停留在编辑态（显示已保存），也可退出编辑回到
  渲染 / 源码视图，不额外维护富文本编辑态。

---

## 5. Git 状态与操作

文件：`src/main/git/exec.ts`（命令执行）、`src/main/git/detail.ts`（状态扫描 / 操作）、`src/main/git/status.ts`（文件树轻量摘要）、`src/main/git/message.ts`（自动生成提交信息）、`src/shared/git.ts`（共享数据模型）、`src/main/ipc/handlers/git.ts`（IPC）。

### 5.1 命令

所有 Git 命令通过 `execFile("git", ["-C", cwd, ...args])` 以参数数组执行，不经过 shell：

- 默认超时 20 秒（`GIT_DEFAULT_TIMEOUT_MS`），推送 / 拉取等远端操作 120 秒（`GIT_REMOTE_TIMEOUT_MS`）；
- 输出缓冲上限 64MB（`GIT_MAX_BUFFER`）；
- `windowsHide: true`，并固定注入 `GIT_LITERAL_PATHSPECS=1`，路径按字面量解释，禁止 `:(top)` / 通配符等 pathspec 魔法越界；
- `status.ts` 复用 `detail.ts` 的 `readStatusDetail`，不单独 spawn / 缓存 git。

`detail.ts` 中状态扫描使用：

```ts
git rev-parse --show-toplevel --git-dir      // 一次取仓库根与 git-dir，按行数异常时退回两次调用
git status --porcelain=v1 -z --branch --untracked-files=all
```

- `-z`：NUL 分隔，避免空格 / 引号 / 换行破坏解析；
- `--branch`：取分支名、detached / 空仓库状态与 ahead / behind；
- `--untracked-files=all`：列出未跟踪文件；
- 同时在 `git-dir` 下检测 merge / rebase / am / cherry-pick / revert / bisect 进行中状态（含 rebase 的进度 `current/total`，`am` 用 `applying` 文件区分，bisect 不支持 continue）；
- 状态结果带 400ms 短 TTL 缓存与并发请求去重；写操作（`git:stage` / `unstage` / `commit` / `checkoutBranch` / `createBranch` / `init` / `push` / `pull` / `discard` / `continueOperation` / `abortOperation`）结束后立即 `invalidateGitCaches`；
- 失败返回 `available: false` 及 `errorCode`（`git-not-installed` / `not-repo` / `workspace-outside`）；文件树摘要失败返回 `{ available: false, branch: null, files: [] }`。

### 5.2 项目前缀

`exec.ts` 的 `resolveWorkspaceRoot(cwd, repoRoot)` 对两侧都先 `realpath`（兼容 Windows 8.3 短路径），再计算相对仓库根目录的 POSIX 前缀；工作区不在仓库内时返回 `null`，状态标记为 `workspace-outside`。`relativeToWorkspace` 只保留位于工作区前缀下的路径：

```ts
const prefix = relative(realRoot, realCwd).replace(/\\/g, "/").replace(/\/+$/, "");
if (prefix === ".." || prefix.startsWith("../")) return null;
// repoPath 不以 `${prefix}/` 开头（或恰好等于前缀）时返回 null
```

工作区可以是 Git 仓库的子目录，路径统一相对于工作区根目录返回；对应单测 `tests/git-exec.test.ts`。

### 5.3 解析

```ts
for (let i = 0; i < records.length; i += 1) {
  const record = records[i];
  if (record.startsWith("## ")) {
    // detached / 空仓库（No commits yet / Initial commit）/ 普通分支与 ahead/behind
    continue;
  }
  const indexChar = record[0];
  const worktreeChar = record[1];
  const repoPath = record.slice(3).replace(/\\/g, "/");

  // 重命名 / 复制记录后面还跟一个原路径，记录下来并跳过
  if (indexChar === "R" || indexChar === "C") {
    const oldRepoPath = records[i + 1]?.replace(/\\/g, "/");
    i += 1;
    // originalPath = relativeToWorkspace(oldRepoPath, prefix)
  }

  const relativePath = relativeToWorkspace(repoPath, prefix);
  if (!relativePath) continue; // 仓库内、但不在工作区子目录下的变更忽略

  if (indexChar === "?" && worktreeChar === "?") { /* untracked */ continue; }
  if (indexChar === "!" && worktreeChar === "!") continue; // ignored
  // 冲突：U / AA / DD；其余按 indexStatus / worktreeStatus 映射
}
```

### 5.4 状态分类

`GitFileStatus` 同时保留 `indexStatus` 与 `worktreeStatus`（`"changed"` 对应 porcelain 的 `T`），冲突文件两者置 `null` 并标 `conflicted`：

| porcelain 字符 | 状态 |
|---|---|
| `M` | modified |
| `A` | added |
| `D` | deleted |
| `R` | renamed |
| `C` | copied |
| `U` | conflicted |
| `T` | changed |
| 其他 | `null` |

文件树使用的单一状态由 `classifyDetailStatus` 按优先级归并（`tests/git-status-mapping.test.ts`）：

| 条件（按顺序） | 状态 |
|---|---|
| untracked | untracked |
| conflicted（`U` / `AA` / `DD`） | conflicted |
| 任一 `D` | deleted |
| `R` | renamed |
| `C` | copied |
| `A` | added |
| `M` / `T`（modified / changed） | modified |
| 其他 | changed |

### 5.5 Git 操作

`git:statusDetail` / `git:branches` / `git:log` / `git:commitFiles` / `git:diff` / `git:commitFileDiff` 负责读取；写操作统一经 `mutate` 包装并在结束后失效缓存：

- **暂存 / 取消暂存**：`git add -A -- <paths>`；取消暂存优先 `git reset HEAD -- <paths>`，空仓库（无 HEAD）退回 `git rm --cached -r -- <paths>`；
- **提交**：`git commit -m <message>`，拒绝空提交信息；
- **放弃修改**：`discardPaths` 按当前状态分流 —— 未跟踪 `git clean -f --`、新增 / 复制 `git rm -f --`、重命名恢复原路径并删除新路径、其余已跟踪文件 `git restore --source=HEAD --staged --worktree --`；冲突文件、进行中的多步操作、请求路径已不在当前状态中时拒绝；
- **分支 / 初始化**：`listBranches` 读取本地分支（当前分支 / upstream）、`checkoutBranch`、`createBranch`（`checkout -b`）、`initRepository`（`git init`）；
- **远端**：`pull` 仅 `--ff-only` 且要求已有 upstream；`push` 已有 upstream 时直接推送，首次推送自动选 `origin`（否则首个 remote）并 `-u` 建立跟踪；detached HEAD 拒绝推送；
- **多步操作**：`continueOperation` 按检测到的 merge / rebase / am / cherry-pick / revert 执行 `--continue`（设置 `GIT_EDITOR=true`、`GIT_SEQUENCE_EDITOR=true`，bisect 拒绝 continue）；`abortOperation` 执行 `--abort` 或 `bisect reset`；
- **提交历史 / 差异**：`log` 条数限制 1–100；提交文件清单仅接受 4–64 位十六进制哈希，使用 `--relative --first-parent --find-renames -z`；单文件 diff 支持工作区 / 暂存区（`--cached`）与提交内文件（重命名带旧路径），超过 400,000 字符截断并标记 `truncated`，识别 binary。

### 5.6 参数校验

- 文件路径统一调用 `validatePath`：拒绝空路径、NUL、绝对路径 / 盘符、以 `:` 开头的 pathspec 魔法；`resolve(root, normalized)` 后必须仍在工作区词法范围内；不要求文件存在（已删除 / 重命名旧路径也要能操作）；Git 侧再以 `GIT_LITERAL_PATHSPECS=1` 兜底；
- 分支名：拒绝空、`-` 开头、`/` 结尾、`..`、`//`、`.lock` 结尾、空白与 `~^:?*[\]\` 等非法字符；
- remote 名（来自 `git remote`）：再按引用规则校验，拒绝 `-` 开头、`..` 与非法字符；
- 提交哈希只接受 `${4,64}` 位十六进制。

### 5.7 自动生成提交信息

`git/message.ts` → `git:generateCommitMessage`：

- 只依据已暂存内容：先校验仓库可用、无未解决冲突、存在暂存项，再读取暂存区完整 diff 与最近 8 条提交主题；
- diff 送 prompt 前截断到 48,000 字符；调用 `provider.complete`（一次性文本生成，不建会话、不开工具），超时 120 秒；
- 清理代码块围栏、「提交信息：」等前缀与成对引号，最终上限 1200 字符；所有失败收敛为 `{ ok: false, error }`。

### 5.8 Git 面板 UI

`GitTab`（`components/workspaces/GitTab.tsx` + `git/` 子目录）：

- 左栏：冲突 / 已暂存 / 未暂存（含未跟踪）分组 + 最近提交历史（`CommitHistory`，提交图、引用徽标、按哈希懒加载文件清单并预览提交内文件 diff）；
- 右栏：选中文件 diff（`DiffViewer`，支持工作区 / 暂存区 / 未跟踪文件「全部新增」预览，二进制 / 截断 / 空 diff 提示，可从工作区文件跳转到文件页）+ 提交区（`CommitBox`：提交草稿按工作区持久化、自动生成提交信息、提交错误内联展示）；
- 勾选框只表示选中，工具栏「加入暂存 / 取消暂存 / 放弃修改」批量执行，另有全部暂存 / 全部取消暂存、刷新、新建分支、拉取、推送；
- 顶栏分支选择器：切换分支时如有未提交变更弹出确认（可先提交再切换）；进行中的 merge / rebase 等用 `OperationBanner` 展示进度并提供继续 / 中止；
- 未初始化仓库展示 `GitInitPanel`（git 未安装时不给初始化按钮）；
- 操作互斥与 busy 状态由 `useGitActions` 统一管理；分支切换 / 初始化会通知 `WorkspaceConsole` 递增 `revision`，让文件页重新加载目录树。

---

## 6. 终端

### 6.1 主进程

文件：`src/main/terminal/manager.ts`（通过 `createTerminalManager(emit)` 装配，状态收在闭包内，可脱离 Electron 单测）

```ts
interface ManagedTerminal {
  pty: pty.IPty;
  cwd: string;
  shell: string;
  pending: string;      // 待冲刷输出，按终端分桶
}
const MAX_TERMINALS = 12;
```

#### 创建

```ts
create(id, cwd?, cols = 80, rows = 24) {
  const existing = terminals.get(id);
  if (existing) return { id, cwd: existing.cwd, shell: existing.shell };

  if (terminals.size >= MAX_TERMINALS) {
    throw new Error(t("workspaces.terminal.errors.limit", { count: MAX_TERMINALS }));
  }
  if (!cwd) throw new Error(t("workspaces.terminal.errors.cwdMissing"));
  if (!existsSync(cwd) || !statSync(cwd).isDirectory()) {
    throw new Error(t("workspaces.terminal.errors.cwdNotFound", { cwd }));
  }

  const shell = resolveShell();
  const proc = pty.spawn(shell.file, shell.args, {
    name: "xterm-256color",
    cols: clampDimension(cols, 80),
    rows: clampDimension(rows, 24),
    cwd,
    env: process.env as Record<string, string>,
  });

  terminals.set(id, { pty: proc, cwd, shell: shell.file, pending: "" });
  proc.onData((data) => enqueueTerminalData(id, proc, data));
  proc.onExit(({ exitCode, signal }) => {
    // 已被 kill / 被同 id 新终端替换时，旧进程回调不得清理新终端
    const current = terminals.get(id);
    if (!current || current.pty !== proc) return;
    flushTerminal(id, current);
    terminals.delete(id);
    emit("terminal:exit", { id, exitCode, signal });
  });
  return { id, cwd, shell: shell.file };
}
```

- 不静默回退到 `homedir()`：目录被移动 / 删除时要让用户看到原因；
- 尺寸限制 2–1000；
- PTY 输出按 16ms 窗口合并后推送 `terminal:data`；单终端待冲刷缓冲上限 256KB（超限只保留尾部），旧进程的迟到输出不会串到同 id 新终端；
- `terminal:create` 的 `cwd` 由 handler 先用 `resolveWorkspaceCwd` 校验必须是已登记工作区的目录（Windows 下忽略大小写与分隔符差异），并校验 `id` 非空。

#### Shell

```ts
if (win32) return { file: "powershell.exe", args: ["-NoLogo"] };
return { file: process.env.SHELL || "/bin/bash", args: [] };
```

#### 写 / 调整 / 关闭

```ts
write(id, data) → pty.write(data)                         // 返回 boolean
resize(id, cols, rows) → pty.resize(clamp(cols), clamp(rows))
kill(id) → flush 缓冲 + delete + pty.kill()（捕获已退出异常）
stopAll() → 全部 kill
```

#### 生命周期

- 窗口关闭 / 渲染进程崩溃 → `stopTerminals()`（`main/index.ts` 的 `closed` / `render-process-gone` 回调，同时 `denyPendingPermissions()`）；
- 应用退出 → `appLifecycle` 注册的 `terminals` 清理步骤调用 `stopTerminals()`；
- 默认同一工作区复用一个终端；中心标签栏「新建终端」传 `forceNew` 可并排开多个，全局上限 12。

### 6.2 渲染层 store

`stores/terminal.ts`：

```ts
interface TerminalSession {
  id: string;                    // `terminal:${newId()}`
  workspaceId: string | null;
  cwd: string;
  name: string;
  generation: number;            // 重启计数
  exited?: number | null;        // 最近退出码；null / undefined 表示运行中
}
```

- `open({workspaceId, cwd, name, forceNew?})`：传了 `workspaceId` 且该工作区已有终端、未传 `forceNew` 时返回已有 id；否则新建；
- `close(id)` / `closeMany(ids)`：关闭标签（PTY 由 `TerminalView` 卸载 / generation 变化时销毁）；
- `restart(id)`：`generation+1` 并清空 `exited`，`TerminalView` 感知后重开 PTY；
- `rename(id, name)`：重命名终端标签；
- `setExited(id, code)`：同步 PTY 退出码（`null` 表示运行中 / 已重置）；
- `closeByWorkspace(workspaceId)`：删除工作区时关闭对应终端；
- 终端标签跨页面常驻（会话页在 `App` 中首次进入后常驻挂载、切换侧栏只隐藏不卸载）。

### 6.3 `TerminalView`

- `@xterm/xterm` 6 + `FitAddon`；每个标签一个终端实例，重启 PTY 复用同一 xterm 实例并保留回滚缓冲（`scrollback: 10000`、`overviewRuler.width: 1`、`lineHeight: 1.25`）；
- `processId = ${tab.id}:${tab.generation}:${newId()}`，输入 / 输出 / 退出均按它匹配；
- 订阅 `terminal:data` / `terminal:exit`（退出时写入退出提示并同步 store）；
- `term.onData` → `ipc.writeTerminal`；
- `ResizeObserver` + `requestAnimationFrame` 适配尺寸并 `ipc.resizeTerminal`；
- 容器 `display:none` 时跳过 fit（避免按 0 列 resize）；
- PTY 创建完成后再次 fit（第一帧可能早于 PTY）；
- 启动失败置 `exited = -1` 并输出错误；顶栏显示 shell / cwd，退出后显示退出码 / 启动失败状态并提供「重新启动」按钮；
- 顶栏在未退出且工作区面板收起时显示「显示工作区文件」开关（不再提供字号缩放按钮）；右键菜单提供复制选区 / 粘贴 / 清空；
- 组件卸载时 `killTerminal`（generation 变化时旧 processId 也被清理后重新创建）。

#### 字体

```ts
const SYSTEM_MONO_FONT =
  'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';
```

终端固定使用系统等宽字体，不跟随皮肤的 `--c-font-mono`（避免开发字体导致观感不一致）。

#### 剪贴板

xterm 默认把 `Ctrl+V` 当控制字符 `0x16` 发给 PTY，不会粘贴。这里显式处理：

- `Ctrl/Cmd+V`、`Ctrl+Shift+V`、`Shift+Insert` → 粘贴（`Alt` 组合不拦截）；
- `Ctrl+Shift+C`、`Ctrl+Insert`、`Cmd+C` → 复制选中内容（仅在有选区时接管）；
- 剪贴板无文本（例如图片）→ 原样发 `0x16`，保留 Claude Code 的图片粘贴能力。

#### 字号

- 自 1.3.4 起终端字号跟随全局界面字号设置（`useTheme()` 的 `fontSize`，默认 12px，设置中可选 12–16px）；聊天记录区域有独立字号，终端不跟随聊天字号；
- 不再提供独立的 11–24px 缩放、顶栏 / 右键 / 快捷键缩放或 `localStorage` 持久化（旧 `KEY_TERMINAL_FONT_SIZE` 已移除）；
- 字号变化只更新 `options.fontSize` 并重新 fit、同步 `terminal:resize`，不重建终端、不重启 PTY。

#### 主题

终端配色跟随皮肤，`terminalTheme(appearance)` 负责取色：

- 背景取 `--c-surface`、前景取 `--c-text`，浅色皮肤下即为浅底深字；
- 光标取 `--c-accent`，选区取 `--c-selection-bg`；
- ANSI 十六色按 `appearance` 选用 GitHub Dark / Light；
- 换肤时只更新 `options.theme` 与 `--c-terminal-bg`，不重建终端、不重启 PTY。

### 6.4 终端标签布局

终端没有独立侧栏页面，而是会话页中间区域的标签：

- `CenterTabs` 列出「对话」入口、已打开文件与终端标签（文件在前、终端在后），支持右键关闭 / 关闭其他 / 关闭左侧 / 关闭右侧 / 全部关闭、中键关闭；终端标签可双击或右键重命名、显示运行（绿点）/ 退出（灰点）状态，并有 `+` 新建终端；
- `CenterPane` 中对话常驻并以 `hidden` 切换；终端实例全部保持挂载、切换只改显隐，不重启 PTY；文件预览仅渲染活动标签（见 7.2）；
- 右侧仍是 `WorkspacePanel`，终端选中时会跟随终端所属工作区（`App` 根据活动终端查找项目）；
- 在工作区列表右键「打开终端」会切换到会话页并激活对应终端标签（默认复用该工作区终端）；
- 关闭标签直接销毁对应 PTY；关闭仍在运行的终端前二次确认，已退出的终端直接关闭。

---

## 7. 文件标签与预览

### 7.1 store

`stores/fileViewer.ts`：

```ts
interface FileTab {
  kind: "file";
  id: string;            // `${projectId}:${relativePath}`
  projectId: string;
  relativePath: string;
  name: string;
}
```

- `openFile`：已存在则激活，不重复添加；
- `activeTabId=null` 表示显示对话；
- `closeTab`：关闭当前后激活相邻标签；
- `closeTabs(ids)`：批量关闭（关闭其他 / 左侧 / 右侧 / 全部），活动标签由标签栏统一挑选；
- `activateTab(id)`：切换活动标签（含终端标签 id）；
- 工作区页 `FilesTab` 另有独立的一套文件预览标签（id 带 `files:` 前缀，按工作区持久化到 `localStorage`），不与会话中心标签混用；标签栏支持右键关闭其他 / 左侧 / 右侧 / 全部关闭与中键关闭，未保存标签显示圆点，切换 / 关闭前做三态确认。

### 7.2 会话页

`CenterPane`：

- 顶部 `CenterTabs`：对话 + 已打开文件 + 终端；
- 对话常驻，以 `hidden` 切换；文件预览只渲染活动文件标签，非活动标签卸载（草稿由 `file-draft-cache` 暂存，切回时恢复），避免多个大文件常驻内存；
- 终端实例全部保持挂载，仅切换显隐；
- 活动标签被外部关闭（如删除工作区）时自动回落到对话，避免空白；
- 文件 / 终端标签随会话页常驻（侧栏切换页面不会丢失）。

### 7.3 终端标签

文件标签与终端标签是并列的中心标签（`CenterTabs`），不是覆盖层；关闭文件标签后回到终端，PTY 仍在后台运行。

### 7.4 `FilePreview`

根据 `kind` 渲染：

- `text`：`CodeView`（Shiki 高亮，语言取自主进程 `language`，缺失时回退 `languageForFile`；加载中 / 高亮失败退回等宽纯文本）；
- `markdown`：MarkdownRenderer（可切源码 / 分屏，编辑态可实时预览草稿）；
- `html`：沙箱 iframe（`sandbox="allow-scripts"`，不给 same-origin）加载
  `nova-preview://<projectId>/<相对路径>`（可切源码 / 分屏，编辑态用 `srcDoc`）；
- `svg`：渲染预览 / 源码 / 分屏；
- `image`：`nova-preview://` 流式读取；
- `pdf`：优先 `OfficeViewer`（独立查看器 PDF 路由），失败时回落为 `nova-preview://` 读取后转 Blob URL 再交给 `<embed>`；
- `audio` / `video`：原生播放器；`subtitle`：按时间轴列出，可挂到同名视频；播放失败提示改用系统程序打开；
- `font`：`FontFace` 加载后按多字号展示样张；
- `office`：独立查看器（Word / Excel / PPT）；
- `binary`：大小与说明；未知二进制按前 32KB 十六进制查看（图片 / PDF 类 MIME 的二进制回退为「无内建预览」并提供系统程序打开）；
- 顶部工具条：编辑（文本类）、渲染 / 源码（文档编辑态为源码 / 预览 / 分屏）切换、
  重新读取、在文件夹中显示、用系统默认程序打开、关闭；编辑态显示「未保存 / 已保存」与「退出编辑」，外部修改时显示冲突横幅（重新加载 / 覆盖保存）。

---

## 8. 工作区文件面板与工作区页

### 8.1 `WorkspacePanel`（会话页右侧面板）

- 右侧第三栏，默认宽度 320，范围 240–560，宽度存 `localStorage`；支持拖拽 / 键盘（`←` / `→` 每次 24，`Home` 重置）调整，双击分隔条恢复默认；
- 根目录与展开目录分别 `project:listFiles`；
- 只监听根目录与当前展开目录；目录收起 / 面板隐藏 / 离开页面时释放；
- 收到 `workspace:changed` 后只重拉脏目录；
- 顶部搜索框在已加载节点中过滤；
- Git 状态索引 + 目录汇总；已删除文件覆盖显示；Git 状态由 `useGitStatusRefresh` 合并 Agent 结束 / 工作流结束 / 文件变化信号刷新，运行中页面（`liveRefresh`）另有 30 秒兜底轮询；
- 点击文件 → `openFile` 或外部 `onOpenFile`；右键可「引用到输入框」（同一工作区用相对路径，跟随终端展示别的工作区时用绝对路径）、「在文件夹中显示」、「删除文件 / 文件夹」（移入回收站，二次确认并检查未保存草稿，成功后清理对应预览标签）；
- 顶部左侧（`closable` 时）是收起面板按钮，标题为工作区名与压缩显示的路径；右侧有「刷新目录树」与「在资源管理器中打开」两个 `IconButton`；
- 对话 / 终端顶栏只在面板收起时显示「显示工作区文件」入口，面板打开时不再保留重复的关闭按钮。

### 8.2 工作区页（`WorkspacesView` / `WorkspaceConsole`）

- 左侧工作区列表：搜索、拖动排序、右键菜单（打开终端 / 打开工作区 / 置顶·上移·下移 / 删除工作区）；
- 右侧 `WorkspaceConsole`：头部（工作区名 / 路径）+「文件 / Git」两个分段 Tab，两个 Tab 常驻挂载，切换不丢文件预览标签与 Git 提交草稿；Git Tab 上显示变更数与进行中操作图标；
- `FilesTab`：左侧文件树（搜索、刷新、拖拽调整宽度默认 340、范围 220–560、存入 `localStorage`）+ 右侧预览标签与 `FilePreview`；预览标签按工作区持久化，切换目录 / 分支后按 `revision` 重新加载；
- 文件树宽度与展开状态、Git 分组折叠状态、各工作区所属 Tab 都会在会话内保留（页面首次进入后常驻挂载）；
- 分支切换 / 初始化等会改变工作区文件的操作会同时刷新 Git 与文件树。

---

## 9. 关键文件索引

| 功能 | 文件 |
|---|---|
| 项目 CRUD / 排序 / Git 摘要 | `src/main/ipc/handlers/project.ts` |
| 工作区数据清理 | `src/main/workflow/cleanup.ts` |
| 文件列表（`project:listFiles`） | `src/main/ipc/handlers/dialog.ts` |
| 目录监听 | `src/main/files/watcher.ts` / `src/renderer/lib/file-watch.ts` |
| 忽略规则 | `src/main/files/ignore.ts` |
| 文件读取 / 写入 / 预览 / 删除 | `src/main/files/access.ts`、`src/main/ipc/handlers/file.ts` |
| 预览协议 | `src/main/files/protocol.ts` |
| 共用文件类型判定 | `src/shared/file-kinds.ts` |
| Git 命令底层 / 操作 / 摘要 | `src/main/git/exec.ts` / `detail.ts` / `status.ts` / `message.ts` |
| Git 共享模型 | `src/shared/git.ts` |
| Git IPC | `src/main/ipc/handlers/git.ts` |
| 终端管理 | `src/main/terminal/manager.ts` |
| 终端 IPC | `src/main/ipc/handlers/terminal.ts` |
| 工作区页 | `components/workspaces/WorkspacesView.tsx` / `WorkspaceConsole.tsx` |
| 工作区文件页 | `components/workspaces/FilesTab.tsx` |
| 工作区 Git 面板 | `components/workspaces/GitTab.tsx` / `git/*` |
| 文件树（公共） | `components/workspaces/file-tree/FileTree.tsx` / `useFileTree.ts` / `useFileDeletion.ts` |
| 文件面板 | `components/workspaces/WorkspacePanel.tsx` / `WorkspacePanelContainer.tsx` |
| 终端组件 | `components/terminal/TerminalView.tsx` |
| Office / PDF 查看器 | `src/renderer/viewer/main.ts`、`src/main/viewer/server.ts`、`components/files/OfficeViewer.tsx` |
| 终端标签 | `components/chat/CenterTabs.tsx` / `CenterPane.tsx` |
| 终端 store | `stores/terminal.ts` |
| 文件标签 store | `stores/fileViewer.ts` |
| 文件预览 | `components/files/FilePreview.tsx` / `PreviewExtras.tsx` |
| 代码高亮 / 语言映射 | `components/ui/CodeView.tsx`、`src/shared/code-language.ts`、`lib/shiki.ts` |
| 未保存草稿与保护 | `lib/file-dirty.ts` / `lib/file-draft-cache.ts` |
| 相关测试 | `tests/git-exec.test.ts`、`git-status-mapping.test.ts`、`watchers.test.ts` |
