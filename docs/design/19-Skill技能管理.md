# 19 Skill 技能管理

## 1. 目的与边界

技能以磁盘目录为唯一事实来源：

```
~/.claude/skills/
└── <skill-name>/
    ├── SKILL.md
    ├── scripts/
    └── ...
```

Nova 不维护自己的技能主库：

- 新增 / 导入直接写入 `~/.claude/skills`；
- 目录下所有技能都可以在 Nova 中编辑 / 删除；
- 保存时直接写回文件；
- 运行时按员工选择把子集投影到运行时 home：优先创建目录链接，失败时回退复制；
- 设置 `CLAUDE_CONFIG_DIR` 时目录变为 `$CLAUDE_CONFIG_DIR/skills`（见 `src/main/agents/claude/config.ts`）。

---

## 2. 数据模型

```ts
export type SkillOrigin = "claude-global";

export interface SkillAsset {
  id: string;          // `claude-global:<dir-name>`
  slug: string;        // 目录名
  name: string;        // frontmatter name，缺失回退目录名
  description: string;
  origin: SkillOrigin;
  path: string;        // 技能目录绝对路径
  valid: boolean;
  problems: string[];
  fileCount: number;   // 最多统计 200
  hasScripts: boolean;
  updatedAt: number;   // SKILL.md mtime
}

export interface SkillFileDocument {
  relativePath: string;
  path: string;
  content: string;
  truncated: boolean;
  binary: boolean;
}

export type SkillImportKind = "directory" | "file";
```

### 2.1 常量

| 常量 | 值 | 用途 |
|---|---|---|
| `DOCUMENT_LIMIT` | 1MB | SKILL.md / 文件读取上限 |
| `FILE_SCAN_LIMIT` | 200 | 统计文件数上限 |
| `FILE_SCAN_DEPTH` | 3 | 统计深度 |
| `FILE_LIST_LIMIT` | 500 | 文件树上限 |
| `SCRIPT_EXTENSIONS` | `.sh .bash .zsh .fish .ps1 .bat .cmd .py .js .mjs .cjs .ts .rb .pl .lua` | 是否含脚本 |

---

## 3. Frontmatter 解析

文件：`src/main/skills/catalog.ts`

### 3.1 目标

只取 `name` / `description`。技能 frontmatter 字段很少，引入完整 YAML 解析器收益不大。

### 3.2 解析规则

```ts
function parseFrontmatter(raw: string): { name: string; description: string } {
  // 1. 去 BOM，CRLF → LF
  const text = raw.replace(/^﻿/, "").replace(/\r\n?/g, "\n");

  // 2. 允许 frontmatter 前有空白行；`---` 必须在开头
  const start = text.indexOf("---");
  if (start < 0 || text.slice(0, start).trim() !== "") return { name: "", description: "" };

  // 3. 找结束 `\n---`
  const end = text.indexOf("\n---", 3);
  if (end < 0) return { name: "", description: "" };

  // 4. 逐行解析 `key: value`
  for (const line of body.slice(3, end).split("\n")) {
    const match = /^([A-Za-z0-9_-]+)\s*[:：]\s*(.*)$/.exec(line);
    ...
  }
}
```

支持：

- `key: value`
- 引号包裹：`key: "value"` / `key: 'value'`
- 多行块：`key: >`（折叠为空格）/ `key: |`（保留换行）
- 省略指示符的缩进续行
- 中文全角冒号 `：`（输入法误输入）
- `>` / `|` 指示符后的行尾注释 `# ...`
- CRLF 文件（归一化后 `.` 才能匹配）

**为什么不用完整 YAML**：技能 frontmatter 只需要两个字段，完整解析器增加依赖与攻击面。

### 3.3 校验

```ts
if (!declaredName) {
  problems.push("SKILL.md 缺少 name");
  valid = false;
} else if (!/^[a-z0-9][a-z0-9-]*$/.test(declaredName)) {
  problems.push("技能目录名不合法");
  valid = false;
} else if (declaredName !== name) {
  problems.push(`SKILL.md 的 name（${declaredName}）与目录名不一致`);
}

if (!description) {
  problems.push("SKILL.md 缺少 description");
}
```

- `name` 与目录名不一致只 warning，不置 `valid=false`；
- 缺 `description` 只 warning；
- 读取失败置 `valid=false`。

---

## 4. 扫描

```ts
async function scanRoot(root, origin): Promise<SkillAsset[]> {
  for (const name of readdir(root)) {
    if (name.startsWith(".")) continue;
    const dir = join(root, name);
    if (!stat(dir).isDirectory()) continue;

    const skillFile = join(dir, "SKILL.md");
    if (!existsSync(skillFile)) continue;  // 没有 SKILL.md 不是可加载技能

    // 解析 frontmatter + 统计文件
    result.push({ id: `${origin}:${name}`, slug: name, ... });
  }
}
```

- 用 `stat` 而非 `lstat`，跟随符号链接 / junction；
- 跳过 `.git` / `node_modules` / `.DS_Store`；
- 文件统计最多 200 个、深度 3；
- `updatedAt` 取 SKILL.md 的 mtime；
- 按 `slug` 排序；
- 列表结果缓存 3 秒；导入 / 删除 / 写入文件后主动失效。

### 4.1 统计脚本

```ts
if (SCRIPT_EXTENSIONS.has(extname(entry.name).toLowerCase())) hasScripts = true;
```

UI 用 `hasScripts` 提醒用户技能包含可执行脚本。

---

## 5. 导入

### 5.1 两种方式

| 方式 | 行为 |
|---|---|
| `directory` | 选中一个技能目录，或一个父目录批量导入其直接子目录中的技能目录 |
| `file` | 选中一个 `.md` 文件，作为 `SKILL.md` 写入新目录 |

### 5.2 查找技能文档

```ts
async function findSkillDocument(dir): Promise<string | null> {
  const exact = join(dir, "SKILL.md");
  if (existsSync(exact)) return exact;

  // 兼容 SKILL.md.txt：Windows 资源管理器默认隐藏扩展名，
  // 用户看到的“SKILL.md”实际可能是 SKILL.md.txt
  const candidate = readdir(dir)
    .filter(name => /^skill\.md(\..+)?$/i.test(name))
    .sort((a, b) => a.length - b.length)[0];
  return candidate ? join(dir, candidate) : null;
}
```

### 5.3 批量目录导入

```ts
async function collectSkillDirs(source) {
  if (await findSkillDocument(source)) return [source]; // 选中目录本身就是技能
  return 直接子目录中所有含 SKILL.md 的目录;              // 父目录批量导入（跳过点目录）
}
```

### 5.4 slug 生成

```ts
function toSlug(raw) {
  return raw.trim().toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "") || "skill";
}

function uniqueSlug(base) {
  let slug = base, index = 2;
  while (existsSync(join(skillsDir, slug))) slug = `${base}-${index++}`;
  return slug;
}
```

- 优先用 frontmatter `name`；
- 目录导入回退目录名；
- 文件导入回退文件名（`skill.md` 时用父目录名）；
- 重名自动加 `-2`、`-3`。

### 5.5 复制

```ts
await mkdir(target, { recursive: true });
await cp(source, target, { recursive: true, filter: copyFilter });

// SKILL.md.txt → SKILL.md
if (copiedName !== "SKILL.md") await rename(join(target, copiedName), join(target, "SKILL.md"));
```

`copyFilter` 跳过 `.git` / `.DS_Store`。

### 5.6 文件导入

```ts
const raw = await readFile(source, "utf8");
const { name } = parseFrontmatter(raw);
const slug = uniqueSlug(toSlug(name || fallback));
await mkdir(target, { recursive: true });
await writeFile(join(target, "SKILL.md"), raw, "utf8");
```

---

## 6. 文件树与编辑

### 6.1 文件树

`listSkillFiles(id)`：

- 返回扁平 `FileEntry[]`，`relativePath` 用 `/`；
- 渲染层拼成目录树；
- 跳过 `.git` / `node_modules` / `.DS_Store`；
- 最多 500 项，深度 12（防符号链接成环）；
- 跟随符号链接判断目录。

### 6.2 读取文件

```ts
readSkillFile(id, relativePath) {
  const asset = await getSkillAsset(id);
  if (!asset) return null;

  const filePath = resolveInside(asset.path, relativePath);
  if (!filePath || !(await isInsideReal(asset.path, filePath))) return null;

  const snapshot = await readTextFileLimited(filePath, DOCUMENT_LIMIT);
  if (!snapshot) return null;

  return {
    relativePath,
    path: filePath,
    content: snapshot.content,
    truncated: snapshot.truncated,
    binary: snapshot.binary,
  };
}
```

- 词法 + realpath 双重越界校验；
- 行尾统一为 LF；
- 前 8KB 出现 NUL 视为二进制，`content` 为空；
- 超过 1MB 截断，`truncated=true`。

### 6.3 写入文件

```ts
writeSkillFile(id, relativePath, content) {
  // 1. 资产存在
  // 2. resolveInside + isInsideReal
  // 3. 目标必须是已存在的普通文件
  // 4. writeTextFileLimited（1MB 上限，原子写）
  // 5. 重新扫描返回最新资产
}
```

**只允许覆盖已存在文件**，不创建新文件。

### 6.4 截断保护

`truncated=true` 时 UI 禁止保存，避免用截断内容覆写原文。

---

## 7. 删除

```ts
async function deleteSkill(id) {
  const asset = await getSkillAsset(id);
  if (!asset) return false;
  await rm(asset.path, { recursive: true, force: true });
  return true;
}
```

**直接删整个技能目录**。没有“只读 / 内置”概念：所有技能都可编辑、可删除。

> 与旧版不同：当前实现不再区分 Nova 创建 / Claude 创建，所有条目都可写。

---

## 8. 运行时投影

### 8.1 聊天

- 未指定员工时，base home `~/.novastudio/runtime/<sessionId>/claude-home/` 通过链接使用 `~/.claude/skills` 的全部技能；
- `@` 员工时，员工 home `~/.novastudio/runtime/<sessionId>/employees/<employeeId>/claude-home/skills` 只投影该员工启用的技能，其余全局技能不泄漏。

### 8.2 工作流节点

Claude provider 的 `prepareRun`（投影逻辑在 `src/main/employees/runtime.ts`）：

1. 创建 `~/.novastudio/runtime/<employeeId>/claude-home/skills`；
2. 遍历员工 `skills` 中 `enabled` 的项；
3. 新版 `assetId` → `~/.claude/skills/<key>`；
4. 旧版（无 `assetId`）`source` 存在且位于 `~/.claude/skills` 内 → 直接用该路径，目标目录名取 `basename(source)`；越界则 warning 并跳过；
5. 引用非法 / `targetKey` 非法 / 源目录不存在 → warning 并跳过（已投影的旧目标会被移除）；
6. 在 `skills/<targetKey>` 创建指向源目录的链接（Windows 为 junction）；跨盘 / 权限失败时回退复制；
7. 每次同步都会删除不再被员工选中的链接或旧副本；
8. `CLAUDE_CONFIG_DIR` 指向 `~/.novastudio/runtime/<employeeId>/claude-home`。

**为什么只投影子集**：员工只应看到自己绑定的技能，不能让全局技能泄漏给节点。

**目录生命周期**：`~/.novastudio/runtime/<employeeId>/` 是员工常驻运行时，不是 attempt 临时目录；运行结束不删除，删除员工时才整体清理。旧目录 `~/.novastudio/employee/<employeeId>/`、`employee-runtime/<employeeId>/` 会在首次运行时迁移，`claude-home/projects` 整体保留，skills 等派生物按数据库重新生成。

### 8.3 去重

`src/main/employees/assets.ts` 的 `resolveEmployeeSkills` 负责解析与去重，`runtime.ts` 的 `projectSkills` 负责建链 / 回退复制：

```ts
const skillsRoot = resolve(claudeSkillsDir());
const key = sanitizeSkillKey(ref.assetId || ref.name || "");
if (!key) { warnings?.push(...); continue; }
if (seenKeys.has(key)) continue;
seenKeys.add(key);

let source = join(skillsRoot, key);
if (!ref.assetId && ref.source && existsSync(ref.source)) {
  const candidate = resolve(ref.source);
  if (!isInside(skillsRoot, candidate)) { warnings?.push(...); continue; }
  source = candidate;
}

const targetKey = ref.assetId ? key : sanitizeSkillKey(basename(source) || key);
if (!targetKey) { warnings?.push(...); continue; }
if (seenTargets.has(targetKey)) continue;
seenTargets.add(targetKey);
```

- 引用键与目标目录名都要经过 `sanitizeSkillKey` 校验（拒绝路径分隔符、`..`、Windows 非法字符等）；
- 同时按源 key 与目标 key 去重；
- 旧版 `source` 必须落在 `~/.claude/skills` 内，拒绝指向任意路径的历史数据；
- 旧版路径可能指向同名不同位置，避免覆盖；
- `resolveEmployeeSkills` 只产出解析结果，不复制文件。

### 8.4 注入清单

```ts
return {
  injected: { mcpServers: [...], skills: injectedSkills },
};
```

写入 `execution.md`，运行详情可见“实际加载了哪些技能”。

---

## 9. UI

`components/skills/SkillsView.tsx`（复用 `components/asset/EditorUi.tsx` 的 `CodeTextarea`、`components/ui/CodeView.tsx`、`components/ui/MarkdownRenderer.tsx`）：

- 技能卡片：名称、目录名（slug）、描述、文件数、是否含脚本、校验状态、使用人数；
- 异常技能标「需处理」并在卡片上直接展示第一条 `problems`；
- 详情抽屉（`width="xl"`）：
  - 顶部：技能路径、更新时间、文件数、使用员工；`problems` 逐条列出；
  - 左侧文件栏固定宽度 `w-52`，展示技能目录下的全部文件树；打开时默认展开全部目录并选中 `SKILL.md`（没有时选第一个文件），存在未保存草稿的文件带圆点标记；
  - 右侧文件区默认渲染**只读预览**：Markdown 文件（`isMarkdownFile`）走 `MarkdownRenderer`，其余文本走 `CodeView` 并按 `languageForFile` 做代码高亮；
  - 点「编辑」才进入 `CodeTextarea` 文本域编辑，可切回「预览」；「保存」或 Ctrl/Cmd+S 把内容写回当前文件；二进制文件或超过 1MB 被截断的文件（`canEdit` 为假）不提供编辑 / 保存入口；
  - 切换文件时保留各文件的未保存草稿并回到预览模式；关闭抽屉 / 切换页面 / 退出前经统一脏稿守卫确认，保存期间的新输入保留为草稿；
  - 底部操作：从技能库删除、打开目录。
- 导入：界面只提供「导入技能 SKILL」目录导入（选中父目录可批量导入其直接子目录中的技能）；单文件导入保留在 `skills:import` IPC 层（`kind: "file"`），未在界面暴露；
- 删除：二次确认；被员工使用时在确认框中提示使用人数。
- 员工绑定：`components/employees/skills/SkillsTab.tsx` 直接展示技能库并勾选启用 / 移除；旧版 `source` 绑定会标记「旧版路径」并提示迁移。

`components/asset/EditorUi.tsx` / `AssetUi.tsx` 提供通用编辑布局与元信息组件。

---

## 10. 关键文件索引

| 功能 | 文件 |
|---|---|
| 资产扫描 / 导入 / 编辑 | `src/main/skills/catalog.ts` |
| 路径安全 | `src/main/utils/paths.ts` |
| 文件读写上限 | `src/main/utils/fs.ts` |
| 运行时投影 | `src/main/employees/runtime.ts`、`src/main/employees/assets.ts` |
| Claude 接入 | `src/main/agents/claude/prepare.ts`、`src/main/agents/claude/chat-runtime.ts` |
| IPC | `src/main/ipc/handlers/skill.ts` |
| UI | `src/renderer/components/skills/SkillsView.tsx` |
| 文件预览 / 高亮 | `src/renderer/components/ui/CodeView.tsx`、`MarkdownRenderer.tsx`，`src/shared/code-language.ts`、`src/shared/file-kinds.ts` |
