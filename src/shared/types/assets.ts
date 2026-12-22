// ============================================================================
// MCP 资产
// ============================================================================

/** MCP 传输方式 */
export type McpTransport = "stdio" | "http" | "sse";

/**
 * MCP 来源。
 *
 * - claude-global   Claude Code 用户级配置（~/.claude.json 顶层 mcpServers）
 *
 * Nova 不再维护自己的 MCP 库；新增/修改直接写入 Claude 配置。
 */
export type McpSource = "claude-global";

/**
 * 一个 MCP 服务定义。
 *
 * 与 Skill 不同，MCP 不是「复制目录给 Agent 读」，而是 Nova 在每次运行时
 * 把它渲染成目标 Agent 的配置。因此这里只描述服务本身，与具体 Agent 无关。
 */
export interface McpServerAsset {
  /** 稳定引用 id，格式 `${source}:${slug}` */
  id: string;
  /** 库内文件名（library）/ 服务名（发现型） */
  slug: string;
  /** 服务名，决定 Agent 侧的工具命名空间 */
  name: string;
  description: string;
  transport: McpTransport;
  /** stdio 启动命令 */
  command: string;
  args: string[];
  /** 环境变量；值可以是字面量或 ${VAR} 占位符 */
  env: Record<string, string>;
  /** http / sse 端点 */
  url: string;
  /** http / sse 请求头 */
  headers: Record<string, string>;
  /** 定义文件路径（通常为 ~/.claude.json） */
  path: string;
  source: McpSource;
  /** 配置文件里 `mcpServers[name]` 的原始对象，详情页直接展示 / 编辑 */
  definition: Record<string, unknown>;
  /** env / headers 中是否包含字面量密钥（非 ${...} 占位符） */
  hasSecrets: boolean;
  valid: boolean;
  problems: string[];
  updatedAt: number;
}

/** MCP 编辑表单：多值字段用文本编辑，保存时再结构化 */
export interface McpServerDraft {
  name: string;
  description: string;
  transport: McpTransport;
  command: string;
  /** 每行一个参数 */
  args: string;
  /** 每行 KEY=VALUE；值支持 ${VAR} 占位符 */
  env: string;
  url: string;
  /** 每行 KEY=VALUE */
  headers: string;
}

export interface McpImportResult {
  ok: boolean;
  imported: McpServerAsset[];
  error?: string;
}

export type McpWriteResult =
  | { ok: true; asset: McpServerAsset }
  | { ok: false; error: string };

/** MCP 连接测试结果：基于草稿配置实际完成一次 MCP 握手 */
export interface McpTestResult {
  ok: boolean;
  /** 失败原因（已本地化，可多行，含 stderr 尾部） */
  error?: string;
  /** initialize 返回的 serverInfo.name */
  serverName?: string;
  /** initialize 返回的 serverInfo.version */
  serverVersion?: string;
  /** 协商后的协议版本 */
  protocolVersion?: string;
  /** 服务端暴露的工具总数 */
  toolCount?: number;
  /** 工具名预览（有上限） */
  tools?: string[];
  /** 从发起请求到完成握手的耗时（毫秒） */
  elapsedMs: number;
}

// ============================================================================
// 知识库资产
// ============================================================================

/**
 * 知识库 = ~/.novastudio/knowledge/<slug>/ 下的一个资料目录。
 *
 * 与 Skill / MCP 相同，磁盘目录是唯一事实来源；元信息存目录内的 .kb.json。
 * 接受任意格式文件：文本类文件进入全文索引，二进制文件仅存储并供 Agent 读取。
 */
export interface KnowledgeBaseAsset {
  /** 稳定引用 id，格式 knowledge:<slug> */
  id: string;
  /** 目录名，也是知识库在磁盘上的唯一标识 */
  slug: string;
  /** 展示名（.kb.json 里的 name） */
  name: string;
  description: string;
  /** 知识库根目录的绝对路径 */
  path: string;
  /** 文件总数（递归统计，含非文本格式） */
  documentCount: number;
  /** 文件总字节数 */
  totalBytes: number;
  updatedAt: number;
}

/** 知识库里的一个条目：文件或子文件夹 */
export interface KnowledgeDocument {
  name: string;
  /** 相对知识库根目录的 POSIX 路径 */
  relativePath: string;
  isDirectory: boolean;
  size: number;
  updatedAt: number;
}

/** 数字员工绑定的知识库：只存引用，内容由知识库统一管理 */
export interface EmployeeKnowledge {
  /** KnowledgeBaseAsset.id */
  assetId: string;
  /** 展示名快照，资产失效时仍可显示 */
  name: string;
  enabled: boolean;
}

export type KnowledgeWriteResult =
  | { ok: true; asset: KnowledgeBaseAsset }
  | { ok: false; error: string };

export interface KnowledgeUploadResult {
  ok: boolean;
  uploaded: KnowledgeDocument[];
  /** 部分文件被跳过时的提示（超大 / 同名改名等） */
  warnings: string[];
  error?: string;
}

/** 知识库文档正文（供预览抽屉使用） */
export interface KnowledgeDocumentContent {
  content: string;
  size: number;
  updatedAt: number;
  /** 超过预览上限被截断 */
  truncated: boolean;
}

/** 保存知识库文本文件的结果 */
export type KnowledgeDocumentWriteResult =
  | { ok: true; document: KnowledgeDocumentContent }
  | { ok: false; error: string };

// ============================================================================
// 技能资产
// ============================================================================

/**
 * Skill 来源。
 *
 * - claude-global   Claude Code 全局技能目录 ~/.claude/skills
 *
 * Nova 不再维护自己的技能主库。
 */
export type SkillOrigin = "claude-global";

/**
 * 一个技能资产 = 磁盘上的一个技能目录（含 SKILL.md）。
 *
 * 技能内容始终以文件为准，本结构只是扫描后的索引视图。
 */
export interface SkillAsset {
  /** 稳定引用 id，格式 `${origin}:${slug}` */
  id: string;
  /** 目录名，也是技能在本来源内的唯一标识 */
  slug: string;
  /** SKILL.md frontmatter 里的 name；缺失时回退为目录名 */
  name: string;
  description: string;
  origin: SkillOrigin;
  /** 技能目录的绝对路径 */
  path: string;
  /** 是否可被 Agent 正常加载（缺 SKILL.md 或 name 非法时为 false） */
  valid: boolean;
  /** 校验提示；空数组表示没有发现问题 */
  problems: string[];
  /** 文件数（最多统计 200 个） */
  fileCount: number;
  /** 是否包含可执行脚本（.sh / .ps1 / .py / .js 等） */
  hasScripts: boolean;
  /** SKILL.md 最近修改时间 */
  updatedAt: number;
}

/** 技能目录下的文件内容：供技能页按文件预览 / 编辑 */
export interface SkillFileDocument {
  /** 相对技能目录的路径，统一使用 `/` 分隔 */
  relativePath: string;
  /** 实际文件路径 */
  path: string;
  content: string;
  /** 文件超过读取上限被截断：此时禁止保存，避免用截断内容覆写原文 */
  truncated: boolean;
  /** 二进制文件：不在 Nova 中展示内容，也不允许保存 */
  binary: boolean;
}

export type SkillImportKind = "directory" | "file";

export interface SkillImportResult {
  ok: boolean;
  imported: SkillAsset[];
  error?: string;
}

export type SkillWriteResult =
  | { ok: true; asset: SkillAsset }
  | { ok: false; error: string };

/** 数字员工绑定的技能：只存引用，技能内容由技能库统一管理 */
export interface EmployeeSkill {
  /** Claude Skill 的引用键：通常为 ~/.claude/skills 下的目录名 */
  assetId: string;
  /** 展示名快照，资产失效时仍可显示 */
  name: string;
  /** 旧版路径来源，仅用于迁移兼容 */
  source?: string;
  enabled: boolean;
}
