/**
 * IPC 契约层
 *
 * 唯一的通道定义来源。preload 与主进程 handler 都从这里取参数/返回类型，
 * 任何一方改了通道名或参数形状，另一方立即编译报错 —— 杜绝字符串字面量漂移。
 */

import type {
  PermissionPromptDecision,
  PermissionPromptResolved,
  PermissionPromptView,
  PermissionRespondResult,
} from "../permission-prompt";
import type {
  AgentEvent,
  AppInfo,
  AppSettings,
  Issue,
  IssueComment,
  IssueEvent,
  DigitalEmployee,
  DigitalEmployeeDraft,
  DisplayReference,
  FileEntry,
  GitStatusSummary,
  GroupAssignmentMeta,
  GroupChainSnapshot,
  GroupMemberSnapshot,
  GroupSummary,
  InputImage,
  KnowledgeBaseAsset,
  KnowledgeDocument,
  KnowledgeDocumentContent,
  KnowledgeDocumentWriteResult,
  KnowledgeUploadResult,
  KnowledgeWriteResult,
  McpImportResult,
  McpServerAsset,
  McpServerDraft,
  McpTestResult,
  McpWriteResult,
  Message,
  MemoryDraft,
  MemoryDraftUpdate,
  MemoryItem,
  MemoryKind,
  MemoryScopeKind,
  OpenFileExternalResult,
  OrgPlacementInput,
  OrgSummary,
  Project,
  PromptDraft,
  PromptItem,
  ReadEmbeddedImageResult,
  ReadFileResult,
  Session,
  SessionProjectSwitch,
  SkillAsset,
  TodoDraft,
  TodoItem,
  SkillFileDocument,
  SkillImportKind,
  SkillImportResult,
  SkillWriteResult,
  TerminalCreateResult,
  TerminalDataPayload,
  TerminalExitPayload,
  UpdaterState,
  Workflow,
  WorkflowDraft,
  WorkflowNodeRunDetail,
  WorkflowRun,
  WorkflowRunDetail,
  WorkflowRunEvent,
  WorkflowTrigger,
  WorkflowTriggerBinding,
  WorkflowTriggerDraft,
  WriteFileResult,
} from "../types";
import type { WeeklyReportOptions, WeeklyReportResult } from "../report";
import type {
  AgentAuthMode,
  AgentInfo,
  AgentInstallResult,
  AgentModelListResult,
  AgentSettingsDraft,
  AgentSettingsView,
  AgentUpgradeCheck,
  AgentUpgradeResult,
} from "./agent";
import type {
  GitBranchInfo,
  GitCommitFile,
  GitCommitMessageResult,
  GitCommitSummary,
  GitDiffResult,
  GitOperationResult,
  GitStatusDetail,
} from "../git";
import type {
  UsageFacets,
  UsageQuery,
  UsageRange,
  UsageSummary,
} from "../usage";

/**
 * 渲染层登记的一条「未保存改动」。
 *
 * 主进程在关窗 / 退出前询问一次；只有登记表非空时才弹确认框。
 * label 用于告诉用户丢的是哪一份内容，canSave 决定是否给出「保存并退出」。
 */
export interface UnsavedEntry {
  id: string;
  /** 展示用名称，例如「工作流「客户回访」」 */
  label: string;
  /** 是否提供了保存回调（决定退出确认框里有没有「保存并退出」） */
  canSave: boolean;
}

/** agent:send 的返回：显式区分成功与业务失败 */
export type SendAgentResult =
  /**
   * canceled = 用户在准备阶段点了停止，本轮没有拉起进程、也没有落用户消息。
   * 渲染层据此移除乐观消息，不写错误气泡。
   */
  | { ok: true; exitCode: number; duration: number; canceled?: boolean }
  | { ok: false; error: string };

/**
 * 渲染进程 → 主进程（invoke）通道表。
 * args 为元组，与 ipcRenderer.invoke(channel, ...args) 一一对应。
 */
interface IpcInvokeMap {
  /** 检测本机已安装的 Agent，并附带本机配置路径 */
  "agent:detect": { args: []; result: AgentInfo[] };
  /** 在文件管理器中打开某个 Agent 的本机配置目录 */
  "agent:openConfigDir": { args: [{ agentId: string }]; result: boolean };
  /**
   * 某个 Agent 的运行配置摘要（只读快照，provider.describeRuntimeConfig）。
   * 未实现该能力的 provider 返回空对象。
   */
  "agent:runtimeConfig": {
    args: [{ agentId: string }];
    result: Record<string, string>;
  };
  /**
   * 读取 / 保存 Agent 的本机配置（当前只有 Claude Code 有这套可编辑配置）。
   * 非 Claude 的 Agent 没有该视图：读取返回 null（不支持不是错误，避免
   * 用 Agent 无关的读取刷主进程 handler 异常日志），保存仍显式拒绝。
   */
  "agent:settings:get": {
    args: [{ agentId: string }];
    result: AgentSettingsView | null;
  };
  "agent:settings:save": {
    args: [{ draft: AgentSettingsDraft }];
    result: AgentSettingsView;
  };
  /**
   * 按当前 Base URL / API Key 拉取可用模型列表（鉴权方式与自定义请求头需与 CLI 一致）。
   * 接入点没有 /v1/models 时返回 unsupported 说明，由界面降级为手动输入。
   */
  "agent:models:list": {
    args: [
      {
        agentId: string;
        baseUrl: string;
        apiKey: string;
        authMode?: AgentAuthMode;
        customHeaders?: string;
      },
    ];
    result: AgentModelListResult;
  };
  /** 安装 Agent 到本机；过程文本经 agent:install:progress 推送 */
  "agent:install:run": {
    args: [{ agentId: string }];
    result: AgentInstallResult;
  };
  /** 检查 Agent 是否有新版本；无副作用 */
  "agent:upgrade:check": {
    args: [{ agentId: string }];
    result: AgentUpgradeCheck;
  };
  /** 升级 Agent 到最新版本；过程文本经 agent:upgrade:progress 推送 */
  "agent:upgrade:run": {
    args: [{ agentId: string }];
    result: AgentUpgradeResult;
  };
  /** 统一发送：主进程按会话是否已有会话引用决定新建 / 恢复 */
  "agent:send": {
    args: [
      {
        sessionId: string;
        prompt: string;
        /** 聊天里展示的正文；缺省为 prompt。引用说明不进入展示正文 */
        display?: string;
        /** 随消息发送的图片（base64）；与 prompt 一起落库并送入 Agent */
        images?: InputImage[];
        /**
         * 引用标签的展示信息：只落库供界面渲染成块，不送给 Agent。
         * 实际送入 CLI 的仍是 prompt 里的引用说明。
         */
        references?: DisplayReference[];
        /**
         * 群聊本轮 @ 指派目标（按出现顺序）：仅团队群聊使用。
         * 不传或空数组 = 自动路由；数组元素 null = 通用助手，员工 id = @ 指定成员。
         * 多位成员按顺序串行：第一位直接执行，其余交由通用助手在交接时安排。
         * 普通会话忽略该字段，固定由默认回答者回复。
         */
        employeeIds?: Array<string | null>;
        /**
         * 重试已有轮次时不重复记录用户消息（也不增加消息计数）。
         * 原用户消息已在上一轮落库，重试只产生新的助手回复。
         */
        skipUserRecord?: boolean;
        /**
         * 渲染层为本次用户消息生成的 id（乐观消息 id）。
         * 主进程落库时沿用同一个 id，保证前端内存消息与数据库记录 id 一致，
         * 分页游标 / 重试 / 合并去重才不会因为 id 不同而失配。
         */
        userMessageId?: string;
      },
    ];
    result: SendAgentResult;
  };
  /** 中断指定会话（多会话并发时互不影响） */
  "agent:abort": { args: [{ sessionId: string }]; result: boolean };
  /** 回答一次工具授权询问；请求可能已超时/中断，返回 ok:false 时界面据此清理 */
  "agent:permission:respond": {
    args: [
      {
        sessionId: string;
        requestId: string;
        decision: PermissionPromptDecision;
      },
    ];
    result: PermissionRespondResult;
  };
  /** 渲染层重载后补齐仍待处理的授权询问 */
  "agent:permission:list": {
    args: [];
    result: PermissionPromptView[];
  };

  "project:list": { args: []; result: Project[] };
  "project:create": { args: [{ name: string; cwd: string }]; result: Project };
  /** 按传入顺序持久化工作区列表（工作区页拖动排序，重启后仍生效） */
  "project:reorder": { args: [{ ids: string[] }]; result: boolean };
  "project:delete": { args: [{ id: string }]; result: boolean };
  /** 列出项目目录下的文件（忽略 node_modules / dist 等依赖与构建目录） */
  "project:listFiles": {
    args: [{ projectId: string; subPath?: string }];
    result: FileEntry[];
  };
  /**
   * 删除工作区内的单个文件或文件夹。
   * 只接受项目内路径（越界 / 符号链接逃逸 / 工作区根目录一律拒绝），
   * 实际删除走系统回收站，失败时抛错由渲染层提示。
   */
  "project:deleteFile": {
    args: [{ projectId: string; relativePath: string }];
    result: boolean;
  };
  /**
   * 声明当前需要监听的目录集合（相对路径，空串表示根目录）。
   * 传空数组等于关闭监听；多次调用以最后一次为准。
   */
  "workspace:watch": {
    args: [{ projectId: string; dirs: string[] }];
    result: void;
  };
  /** 在系统文件管理器中定位到工作区根目录 */
  "project:reveal": { args: [{ id: string }]; result: boolean };
  /** 读取当前项目的 Git 状态，供文件树显示新增 / 修改 / 删除等标记 */
  "project:gitStatus": {
    args: [{ projectId: string }];
    result: GitStatusSummary;
  };
  /** Git：完整状态 / 分支 / 历史 / diff / 暂存 / 提交 / 切换分支 */
  "git:statusDetail": { args: [{ projectId: string }]; result: GitStatusDetail };
  "git:branches": { args: [{ projectId: string }]; result: GitBranchInfo[] };
  "git:log": {
    args: [{ projectId: string; limit?: number }];
    result: GitCommitSummary[];
  };
  /** Git：单个提交涉及的文件清单（最近提交展开用） */
  "git:commitFiles": {
    args: [{ projectId: string; hash: string }];
    result: GitCommitFile[];
  };
  "git:diff": {
    args: [
      {
        projectId: string;
        relativePath: string;
        staged: boolean;
        /** 重命名条目的旧路径：一起传给 git diff 才能得到 rename 信息 */
        originalPath?: string;
      },
    ];
    result: GitDiffResult;
  };
  /** Git：某个提交内单个文件的 diff（最近提交展开后的文件预览） */
  "git:commitFileDiff": {
    args: [
      {
        projectId: string;
        hash: string;
        relativePath: string;
        oldPath?: string;
      },
    ];
    result: GitDiffResult;
  };
  "git:stage": {
    args: [{ projectId: string; paths: string[] }];
    result: GitOperationResult;
  };
  "git:unstage": {
    args: [
      {
        projectId: string;
        paths: string[];
        /** 重命名条目的旧路径：一并从索引恢复，避免残留旧路径的暂存删除 */
        originalPaths?: string[];
      },
    ];
    result: GitOperationResult;
  };
  "git:commit": {
    args: [{ projectId: string; message: string }];
    result: GitOperationResult;
  };
  /** 根据已暂存差异自动生成提交信息（使用默认 Agent 的一次性调用） */
  "git:generateCommitMessage": {
    args: [{ projectId: string }];
    result: GitCommitMessageResult;
  };
  "git:checkoutBranch": {
    args: [{ projectId: string; branch: string }];
    result: GitOperationResult;
  };
  "git:createBranch": {
    args: [{ projectId: string; name: string }];
    result: GitOperationResult;
  };
  "git:init": { args: [{ projectId: string }]; result: GitOperationResult };
  /** Git 远端：推送（无 upstream 时自动建立跟踪） / 拉取 */
  "git:push": {
    args: [{ projectId: string; branch: string }];
    result: GitOperationResult;
  };
  "git:pull": { args: [{ projectId: string }]; result: GitOperationResult };
  /** 丢弃文件修改（未跟踪 → clean，新增 → rm，其它 → restore） */
  "git:discard": {
    args: [{ projectId: string; paths: string[] }];
    result: GitOperationResult;
  };
  /** 继续 / 中止进行中的 merge、rebase、cherry-pick、revert、bisect */
  "git:continueOperation": {
    args: [{ projectId: string }];
    result: GitOperationResult;
  };
  "git:abortOperation": {
    args: [{ projectId: string }];
    result: GitOperationResult;
  };
  /** 读取项目内文件，供中间区域预览与编辑 */
  "file:read": {
    args: [{ projectId: string; relativePath: string }];
    result: ReadFileResult;
  };
  /**
   * 保存项目内文本文件。
   * 路径由主进程重新解析并校验，只接受文本类文件；保留原文件的编码与行尾。
   */
  "file:write": {
    args: [
      {
        projectId: string;
        relativePath: string;
        content: string;
        /** 读取时的文件 mtime；传入时主进程检测外部修改，冲突则拒绝覆盖 */
        expectedMtimeMs?: number;
      },
    ];
    result: WriteFileResult;
  };
  /** 读取 Markdown 内引用的本地图片，按文档所在目录解析后返回 data URL */
  "file:readEmbeddedImage": {
    args: [{ projectId: string; markdownPath: string; src: string }];
    result: ReadEmbeddedImageResult;
  };
  /** 使用系统默认程序打开项目内文件 */
  "file:openExternal": {
    args: [{ projectId: string; relativePath: string }];
    result: OpenFileExternalResult;
  };
  /** 在系统文件管理器中定位并选中项目内文件 */
  "file:reveal": {
    args: [{ projectId: string; relativePath: string }];
    result: OpenFileExternalResult;
  };
  "terminal:create": {
    args: [{ id: string; cwd?: string; cols?: number; rows?: number }];
    result: TerminalCreateResult;
  };
  "terminal:write": {
    args: [{ id: string; data: string }];
    result: boolean;
  };
  "terminal:resize": {
    args: [{ id: string; cols: number; rows: number }];
    result: boolean;
  };
  "terminal:kill": {
    args: [{ id: string }];
    result: boolean;
  };

  /** 预创建空会话，拿到 sessionId 后再 agent:send，事件才能按会话路由 */
  "session:create": {
    args: [
      {
        projectId: string | null;
        agentId: string;
        /**
         * 会话级权限模式（settings 命名）。
         * 缺省时取 Agent 配置的默认值。
         */
        permissionMode?: string | null;
        /** 会话级模型覆盖；缺省 / null 表示跟随 Agent 配置的默认模型 */
        model?: string | null;
        /** 会话级推理档位覆盖；缺省 / null 表示跟随 Agent 配置的默认档位 */
        effortLevel?: string | null;
      },
    ];
    result: Session;
  };
  "session:list": { args: []; result: Session[] };
  /**
   * 返回带历史消息的会话。
   * 传 limit 时按页返回最近 N 条，并给出 hasMoreMessages；
   * 更早的消息用 before / beforeId 游标继续取。
   */
  "session:get": {
    args: [
      {
        id: string;
        limit?: number;
        before?: number;
        beforeId?: string;
      },
    ];
    result: Session | null;
  };
  /**
   * 读取某个子代理的完整对话（历史会话详情懒加载）。
   * 找不到子代理文件时返回 null。
   */
  "session:subagentTranscript": {
    args: [{ sessionId: string; agentId: string }];
    result: Message[] | null;
  };
  "session:rename": { args: [{ id: string; title: string }]; result: boolean };
  /**
   * 导出完整会话过程为 Markdown，弹出原生「另存为」对话框。
   * 返回保存路径；用户取消返回 null。
   */
  "session:export": { args: [{ id: string }]; result: string | null };
  /**
   * 取会话原始存储文件的绝对路径，供输入框 `@` 引用使用。
   * 引用只把路径交给 Agent，由它自己读取；找不到文件返回 null。
   */
  "session:filePath": { args: [{ id: string }]; result: string | null };
  /**
   * 批量删除会话。
   *
   * 与单个删除语义一致：逐个先中断运行、清理 CLI 侧数据，再删索引行。
   * 单个失败不阻断其余会话，调用方按返回的 id 列表精确更新界面。
   */
  "session:deleteMany": {
    args: [{ ids: string[] }];
    result: { deleted: string[]; failed: string[] };
  };
  /** 置顶 / 取消置顶会话；不改变 updated_at，不影响时间分组 */
  /**
   * 改写会话级权限模式；下一轮运行生效。
   * 只改会话记录，不写回 ~/.claude/settings.json。
   */
  "session:setPermissionMode": {
    args: [{ sessionId: string; permissionMode: string }];
    result: Session | null;
  };
  /**
   * 改写会话级模型；下一轮运行生效。
   * 传 null 表示恢复「跟随 Agent 配置的默认模型」，不写回 settings.json。
   */
  "session:setModel": {
    args: [{ sessionId: string; model: string | null }];
    result: Session | null;
  };
  /**
   * 改写会话级推理档位（low / medium / high / xhigh / max）；下一轮运行生效。
   * 传 null 表示恢复「跟随 Agent 配置的默认档位」，不写回 settings.json。
   */
  "session:setEffort": {
    args: [{ sessionId: string; effortLevel: string | null }];
    result: Session | null;
  };
  "session:setPinned": {
    args: [{ id: string; pinned: boolean }];
    result: boolean;
  };
  /**
   * 绑定 / 切换 / 解绑会话的项目（工作目录）。
   * 会话已有 Agent 上下文时切换目录会清空 CLI 会话引用，开启新上下文，
   * 同时在消息流里写入一条 system 分隔提示。
   */
  "session:setProject": {
    args: [{ sessionId: string; projectId: string | null }];
    result: SessionProjectSwitch | null;
  };
  /** 未绑定工作区时实际使用的默认目录（供选择器展示具体路径） */
  "session:defaultCwd": { args: []; result: string };

  // === AI 团队（群组协作） ===
  /** 群列表（含成员、共享会话与最后一条消息摘要），置顶在前、其余按最近活动倒序 */
  "group:list": { args: []; result: GroupSummary[] };
  /**
   * 新建群：同时创建群、成员与共享会话（source = 'group'）。
   * 通用助手固定在场，不写入 employeeIds。
   */
  "group:create": {
    args: [
      {
        name: string;
        /** 绑定的工作区（必选，产物写入目录） */
        projectId: string;
        agentId: string;
        employeeIds: string[];
        /** 团队章程（选填）：用户自定义的团队规则 */
        charter?: string;
        /** 群组类型（缺省 internal） */
        groupType?: "company" | "department" | "internal";
      },
    ];
    result: GroupSummary;
  };
  /** 重命名群（同步会话标题） */
  "group:rename": {
    args: [{ groupId: string; name: string }];
    result: GroupSummary;
  };
  /** 更新群名称 / 团队章程（仅更新传入的字段） */
  "group:update": {
    args: [{ groupId: string; name?: string; charter?: string }];
    result: GroupSummary;
  };
  /** 添加成员（幂等）；新成员立即共享已有上下文 */
  "group:addMembers": {
    args: [{ groupId: string; employeeIds: string[] }];
    result: GroupSummary;
  };
  /** 移出成员（幂等） */
  "group:removeMember": {
    args: [{ groupId: string; employeeId: string }];
    result: GroupSummary;
  };
  /** 清空团队的全部聊天历史（运行中拒绝） */
  "group:clearHistory": {
    args: [{ groupId: string }];
    result: GroupSummary;
  };
  /** 删除群：中断运行并清理会话、成员与运行时 */
  "group:delete": { args: [{ groupId: string }]; result: boolean };
  /** 置顶 / 取消置顶群：只影响列表顺序，不改群活跃时间；群不存在返回 false */
  "group:setPinned": {
    args: [{ groupId: string; pinned: boolean }];
    result: boolean;
  };

  // === 智能组织（公司 + 部门树 + 汇报线） ===
  /** 智能组织完整快照：公司根节点（未创建公司时为 null）、部门列表与全部员工 */
  "org:get": { args: []; result: OrgSummary };
  /** 创建公司（单公司模型，已存在公司时拒绝） */
  "org:createCompany": {
    args: [{ name: string }];
    result: OrgSummary;
  };
  /** 公司改名 */
  "org:updateCompany": {
    args: [{ name: string }];
    result: OrgSummary;
  };
  /** 新建部门 / 小组 */
  "org:createUnit": {
    args: [{ name: string; parentId: string }];
    result: OrgSummary;
  };
  /** 编辑部门：修改名称与上级组织（不能把部门挂到自己或子部门下） */
  "org:updateUnit": {
    args: [{ id: string; name: string; parentId: string }];
    result: OrgSummary;
  };
  /** 删除部门（有子部门或成员时拒绝） */
  "org:deleteUnit": {
    args: [{ id: string }];
    result: OrgSummary;
  };
  /** 调整员工所属组织与直接上级（含成环校验） */
  "org:placeEmployee": {
    args: [OrgPlacementInput];
    result: OrgSummary;
  };

  /** 原生目录选择器 */
  "dialog:pickDirectory": { args: []; result: string | null };
  /** 原生文件选择器：引用工作区外的文件，支持多选；取消返回 null */
  "dialog:pickFiles": { args: []; result: string[] | null };

  "settings:get": { args: []; result: Partial<AppSettings> };
  "settings:set": { args: [Partial<AppSettings>]; result: boolean };
  /**
   * 系统已安装字体族（界面字体下拉用）。
   * 枚举失败或平台不支持时返回空数组，渲染层回退到内置预设。
   */
  "settings:fonts": { args: []; result: string[] };
  /** 把当前皮肤的明暗同步给主进程，驱动原生标题栏 / 系统控件配色 */
  "window:setAppearance": {
    args: [{ appearance: "light" | "dark" }];
    result: boolean;
  };
  /*
   * 窗口控制：Windows 使用自绘标题栏，最小化 / 最大化 / 关闭由渲染层按钮
   * 通过这里转给主进程。关闭走 win.close()，仍然会触发主进程的未保存确认。
   */
  "window:minimize": { args: []; result: boolean };
  "window:toggleMaximize": { args: []; result: { maximized: boolean } };
  "window:close": { args: []; result: boolean };
  /** 初始窗口状态：渲染层挂载时用来画对最大化按钮图标 */
  "window:state": { args: []; result: { maximized: boolean } };
  /**
   * 对当前聚焦的输入框执行原生编辑命令（自定义横排右键菜单用）。
   * 走 WebContents 而非渲染层手工改值，粘贴事件 / 图片粘贴 / 撤销栈保持一致。
   */
  "window:editCommand": {
    args: [{ command: "paste" | "copy" | "cut" | "selectAll" }];
    result: boolean;
  };

  /** 应用与运行环境信息（关于页） */
  "app:info": { args: []; result: AppInfo };
  /** 渲染层错误上报：写入主进程 lifecycle.log，便于客户现场追溯 */
  "app:logRendererError": {
    args: [{ message: string; detail?: string }];
    result: boolean;
  };

  /*
   * 未保存改动协议（主进程询问 → 渲染层应答）
   *
   * 关闭窗口 / 退出应用的**决定权只在主进程**：渲染层只登记「哪里还有
   * 未保存内容」，不再用 beforeunload 否决关闭 —— Electron 对
   * beforeunload 的处理是静默取消窗口关闭，用户看不到任何提示。
   */
  "app:unsaved:answer": {
    args: [{ requestId: string; entries: UnsavedEntry[] }];
    result: boolean;
  };
  /** 「保存并退出」的保存结果；失败时主进程保留窗口 */
  "app:unsaved:saveResult": {
    args: [{ requestId: string; ok: boolean; error: string | null }];
    result: boolean;
  };

  /** 应用更新：查询当前状态 / 主动检查 / 下载 / 重启安装 */
  "updater:state": { args: []; result: UpdaterState };
  "updater:check": { args: []; result: UpdaterState };
  "updater:download": { args: []; result: boolean };
  "updater:install": { args: []; result: boolean };

  "issues:list": { args: []; result: Issue[] };
  /** 某个 Issue 的完整生命周期事件（按发生顺序） */
  "issues:events": { args: [{ id: string }]; result: IssueEvent[] };
  /** 某个 Issue 的评论列表 */
  "issues:comments": { args: [{ id: string }]; result: IssueComment[] };
  /** 发表评论：执行结束且已指派时写入并自动继续执行；不可评论返回 null */
  "issues:comment": {
    args: [{ id: string; content: string }];
    result: IssueComment | null;
  };
  "issues:create": {
    args: [
      {
        prompt: string;
        projectId: string;
        agentId: string;
        /** 选填：创建时直接指定的执行人（数字员工 id 或通用助手保留值）；不传 / null 则待指派 */
        employeeId?: string | null;
      },
    ];
    result: Issue;
  };
  /** 编辑待指派 Issue 的描述、工作区与执行人；仅 pending 且未指派时允许，不可编辑返回 null */
  "issues:update": {
    args: [
      {
        id: string;
        prompt: string;
        projectId: string;
        /** 选填：编辑时指定的执行人；不传 / null 表示保持未指派 */
        employeeId?: string | null;
      },
    ];
    result: Issue | null;
  };
  /** 指派数字员工：指派成功后 Issue 立即开始执行 */
  "issues:assign": { args: [{ id: string; employeeId: string }]; result: boolean };
  "issues:delete": { args: [{ id: string }]; result: boolean };
  "issues:retry": { args: [{ id: string }]; result: boolean };
  /** 手动停止一个执行中的任务 */
  "issues:stop": { args: [{ id: string }]; result: boolean };
  /** 验证通过：待处理（review）归档为已完成，此后不可再修改 */
  "issues:verify": { args: [{ id: string }]; result: boolean };

  /** 数字员工：列表 / 新建 / 更新 / 删除 */
  "employees:list": { args: []; result: DigitalEmployee[] };
  "employees:create": {
    args: [{ draft: DigitalEmployeeDraft }];
    /** 只落库；员工目录在下一次运行时按数据库内容物化 */
    result: DigitalEmployee;
  };
  "employees:update": {
    args: [{ id: string; draft: DigitalEmployeeDraft }];
    result: DigitalEmployee | null;
  };
  "employees:delete": {
    args: [{ id: string }];
    result: boolean;
  };

  /** MCP 资产：扫描 / 新建 / 更新 / 删除 / 导入 / 打开目录 */
  "mcp:list": { args: []; result: McpServerAsset[] };
  "mcp:create": {
    args: [{ draft: McpServerDraft }];
    result: McpWriteResult;
  };
  /** 按原始 JSON 保存服务定义（详情页直接编辑 mcpServers[name]） */
  "mcp:saveDefinition": {
    args: [{ id: string | null; name: string; definition: string }];
    result: McpWriteResult;
  };
  "mcp:delete": { args: [{ id: string }]; result: boolean };
  "mcp:import": { args: [{ json: string }]; result: McpImportResult };
  /** 从 JSON 文件导入（主进程弹选择框） */
  "mcp:importFile": { args: []; result: McpImportResult };
  "mcp:reveal": { args: [{ id: string }]; result: boolean };
  /** 用当前草稿配置发起一次 MCP 握手，验证命令 / 端点是否可用 */
  "mcp:test": {
    args: [{ name: string; definition: string }];
    result: McpTestResult;
  };

  /** 技能资产：聚合扫描 / 导入主库 / 删除 / 文档读写 / 打开目录 */
  "skills:list": { args: []; result: SkillAsset[] };
  "skills:import": {
    args: [{ kind: SkillImportKind }];
    result: SkillImportResult;
  };
  "skills:delete": { args: [{ id: string }]; result: boolean };
  /** 列出技能目录下的全部文件（目录树由渲染层拼装） */
  "skills:listFiles": { args: [{ id: string }]; result: FileEntry[] | null };
  "skills:readFile": {
    args: [{ id: string; relativePath: string }];
    result: SkillFileDocument | null;
  };
  "skills:writeFile": {
    args: [{ id: string; relativePath: string; content: string }];
    result: SkillWriteResult;
  };
  "skills:reveal": { args: [{ id: string }]; result: boolean };

  /** 知识库：扫描 / 新建 / 更新 / 删除 / 文档与文件夹 / 全文检索 */
  "knowledge:list": { args: []; result: KnowledgeBaseAsset[] };
  "knowledge:create": {
    args: [{ name: string; description: string }];
    result: KnowledgeWriteResult;
  };
  "knowledge:update": {
    args: [{ id: string; name: string; description: string }];
    result: KnowledgeWriteResult;
  };
  /** 按传入顺序持久化知识库列表（拖动 / 右键排序，重启后仍生效） */
  "knowledge:reorder": { args: [{ ids: string[] }]; result: boolean };
  "knowledge:delete": { args: [{ id: string }]; result: boolean };
  "knowledge:listDocuments": {
    args: [{ id: string; subPath?: string }];
    result: KnowledgeDocument[];
  };
  "knowledge:createFolder": {
    args: [{ id: string; parentPath: string; name: string }];
    result: boolean;
  };
  /** 主进程弹多选文件框，并复制到 parentPath */
  "knowledge:upload": {
    args: [{ id: string; parentPath: string }];
    result: KnowledgeUploadResult;
  };
  /** 主进程弹文件夹选择框，递归复制进 parentPath 下的同名子目录 */
  "knowledge:uploadFolder": {
    args: [{ id: string; parentPath: string }];
    result: KnowledgeUploadResult;
  };
  "knowledge:deleteDocuments": {
    args: [{ id: string; paths: string[] }];
    result: boolean;
  };
  "knowledge:readDocument": {
    args: [{ id: string; relativePath: string }];
    result: KnowledgeDocumentContent | null;
  };
  /** 保存文本类文件内容 */
  "knowledge:writeDocument": {
    args: [{ id: string; relativePath: string; content: string }];
    result: KnowledgeDocumentWriteResult;
  };
  "knowledge:reveal": { args: [{ id: string }]; result: boolean };
  "knowledge:openDocument": {
    args: [{ id: string; relativePath: string }];
    result: boolean;
  };

  /** 工作流：列表 / 新建 / 更新 / 删除 */
  "workflows:list": { args: []; result: Workflow[] };
  "workflows:create": { args: [{ draft: WorkflowDraft }]; result: Workflow };
  "workflows:update": {
    args: [{ id: string; draft: WorkflowDraft }];
    result: Workflow | null;
  };
  "workflows:delete": { args: [{ id: string }]; result: boolean };

  /** 工作流运行：启动 / 详情 / 历史 / 取消 / 人工审核 / 打开产物目录 */
  "workflow:run:start": {
    args: [
      {
        workflowId: string;
        /** 实例标识；不传时主进程按来源与时间生成 */
        label?: string;
        /** 本次运行的输入，注入节点提示词 */
        input?: string;
        /** 重跑来源运行 id：主进程按源运行的标签生成带「重跑」后缀的实例标识 */
        rerunOf?: string;
      },
    ];
    result: WorkflowRun;
  };
  "workflow:run:get": {
    args: [{ runId: string }];
    result: WorkflowRunDetail | null;
  };
  "workflow:run:list": {
    args: [{ workflowId: string }];
    result: WorkflowRun[];
  };
  /** 某工作区下所有工作流的运行记录（工作区级历史入口） */
  "workflow:run:listByWorkspace": {
    args: [{ workspaceId: string }];
    result: WorkflowRun[];
  };
  /** 全局活跃运行（running / awaiting_approval）：侧栏徽标与待处理提醒 */
  "workflow:run:listActive": { args: []; result: WorkflowRun[] };
  /** 从失败节点继续执行同一个运行；未指定节点时自动选第一个失败节点 */
  "workflow:run:resume": {
    args: [{ runId: string; nodeRunId?: string }];
    result: WorkflowRun;
  };
  /** 删除单次运行及其产物 / 会话；运行中不允许删除 */
  "workflow:run:delete": { args: [{ runId: string }]; result: boolean };
  "workflow:run:cancel": { args: [{ runId: string }]; result: boolean };
  "workflow:run:approve": {
    args: [
      {
        runId: string;
        nodeRunId: string;
        action: "approve" | "reject" | "revise";
        note?: string;
      },
    ];
    result: boolean;
  };
  /** 单个节点的完整执行信息 / 返回 / 产物文件列表 */
  "workflow:run:nodeDetail": {
    args: [{ runId: string; nodeRunId: string }];
    result: WorkflowNodeRunDetail | null;
  };
  "workflow:run:openNodeArtifacts": {
    args: [{ runId: string; nodeRunId: string }];
    result: boolean;
  };
  "workflow:run:openNodeFile": {
    args: [{ runId: string; nodeRunId: string; relativePath: string }];
    result: boolean;
  };
  /** 在应用内预览节点产物文件（文本，超过上限会截断） */
  "workflow:run:readNodeFile": {
    args: [{ runId: string; nodeRunId: string; relativePath: string }];
    result: string | null;
  };

  /** 触发器：全局定义 + 工作流绑定 */
  "triggers:list": { args: []; result: WorkflowTrigger[] };
  "triggers:create": {
    args: [{ draft: WorkflowTriggerDraft }];
    result: WorkflowTrigger;
  };
  "triggers:update": {
    args: [{ id: string; draft: WorkflowTriggerDraft }];
    result: WorkflowTrigger | null;
  };
  "triggers:delete": { args: [{ id: string }]; result: boolean };
  /** 全部绑定关系（工作流卡片 / 触发器页面展示已绑定数量） */
  "triggers:bindings": { args: []; result: WorkflowTriggerBinding[] };
  "triggers:bindingsForWorkflow": {
    args: [{ workflowId: string }];
    result: string[];
  };
  /** 用给定集合整体替换某个工作流的触发器 */
  "triggers:setForWorkflow": {
    args: [{ workflowId: string; triggerIds: string[] }];
    result: boolean;
  };

  /** 个人待办：独立于工作区与项目 */
  "todos:list": { args: []; result: TodoItem[] };
  "todos:create": { args: [{ draft: TodoDraft }]; result: TodoItem };
  "todos:update": {
    args: [{ id: string; draft: TodoDraft }];
    result: TodoItem | null;
  };
  /** 勾选 / 取消勾选；完成时由主进程写入 completedAt */
  "todos:toggle": {
    args: [{ id: string; done: boolean }];
    result: TodoItem | null;
  };
  "todos:delete": { args: [{ id: string }]; result: boolean };
  /** 按传入顺序重写 sort_order（同一分组内拖动） */
  "todos:reorder": { args: [{ ids: string[] }]; result: boolean };

  /**
   * 周报生成：一次性文本生成，不创建会话、不落历史。
   * requestId 用于把流式片段路由回发起方。
   */
  "report:generate": {
    args: [
      {
        requestId: string;
        start: number;
        end: number;
        options: WeeklyReportOptions;
      },
    ];
    result: WeeklyReportResult;
  };
  /** 取消正在生成的周报 */
  "report:abort": { args: [{ requestId: string }]; result: boolean };
  /** 导出 Markdown；返回保存路径，取消返回 null */
  "report:export": {
    args: [{ content: string; defaultName: string }];
    result: string | null;
  };

  /** 常用提示词：列表 / 新建 / 更新 / 删除 */
  "prompts:list": { args: []; result: PromptItem[] };
  "prompts:create": {
    args: [{ draft: PromptDraft }];
    result: PromptItem;
  };
  /** 按传入顺序持久化提示词列表（拖动 / 右键排序，重启后仍生效） */
  "prompts:reorder": { args: [{ ids: string[] }]; result: boolean };
  "prompts:update": {
    args: [{ id: string; draft: PromptDraft }];
    result: PromptItem | null;
  };
  "prompts:delete": { args: [{ id: string }]; result: boolean };

  /**
   * 记忆管理：按作用域传参（global / ''、project / <projects.id>、
   * employee / <employees.id>），所有通道共用同一套形状。
   *
   * 跨作用域聚合查询：按作用域类型列出全部记忆，可再按具体项目 / 员工、
   * 分类、关键字筛选（管理页的项目记忆 / 员工记忆视图用）。
   */
  "memory:listAll": {
    args: [
      {
        scopeKind: MemoryScopeKind;
        scopeId?: string;
        kind?: MemoryKind | "all";
        query?: string;
      },
    ];
    result: MemoryItem[];
  };
  "memory:create": {
    args: [{ scopeKind: MemoryScopeKind; scopeId: string; draft: MemoryDraft }];
    result: MemoryItem;
  };
  "memory:update": {
    args: [{ id: string; draft: MemoryDraftUpdate }];
    result: MemoryItem | null;
  };
  "memory:delete": { args: [{ id: string }]; result: boolean };
  "memory:setPinned": {
    args: [{ id: string; pinned: boolean }];
    result: MemoryItem | null;
  };
  /** 清除全部会话冻结的记忆快照；返回清理的会话数，下一轮对话按最新记忆重建 */
  "memory:refreshSnapshots": { args: []; result: number };

  /**
   * 用量统计：区间总量 / 时间桶 / 来源 / 员工 / 模型分布。
   * 账本由 Agent 运行结束自动写入，页面只读聚合结果。
   */
  "usage:summary": { args: [UsageQuery]; result: UsageSummary };
  /** 筛选下拉的选项（只按时间范围统计，不受当前筛选影响） */
  "usage:facets": {
    args: [{ range: UsageRange }];
    result: UsageFacets;
  };
  /**
   * 导出用量明细为 xlsx：主进程弹出原生保存对话框并写入文件。
   * 返回实际保存路径；用户取消返回 null。
   */
  "usage:export": {
    args: [{ fileName: string; data: Uint8Array }];
    result: string | null;
  };
}

/** 主进程 → 渲染进程（push）通道表。事件均带 sessionId，供多会话并发路由。 */
export interface IpcPushMap {
  /** 关窗 / 退出前询问渲染层：有没有未保存改动（按 requestId 应答） */
  "app:unsaved:query": { requestId: string };
  /** 请求渲染层保存全部未保存改动（退出确认选择「保存并退出」时） */
  "app:unsaved:saveAll": { requestId: string };
  "agent:event": { sessionId: string; event: AgentEvent };
  "agent:done": { sessionId: string; exitCode: number; duration: number };
  /**
   * 被用户中断的运行已经真正收尾（进程退出、消息落库完成）。
   * 与 agent:done 分开：中断不应触发“完成”语义，也不应自动消费暂存队列。
   */
  "agent:aborted": { sessionId: string };
  /** 后台总结出的会话标题：首条消息后异步更新，列表就地改标题即可 */
  "session:title": { sessionId: string; title: string };
  /**
   * 群聊路由阶段：start 时界面显示「正在分析」，end 时附带指派结论。
   * 结论同时会随用户消息落库，渲染层先据此就地更新指派卡片与回答者。
   */
  "group:routing": {
    sessionId: string;
    userMessageId: string;
    phase: "start" | "end";
    assignment?: GroupAssignmentMeta;
  };
  /**
   * 群聊多轮协作的换人事件：该轮即将由通用助手（employeeId = null）或某位
   * 数字员工发言。渲染层据此切换回答者并切出新消息，避免多轮内容粘连。
   */
  "group:turn": {
    sessionId: string;
    employeeId: string | null;
    snapshot?: GroupMemberSnapshot | null;
  };
  /**
   * 群聊协作链路快照：本轮每推进一棒（开始 / 完成 / 排队变化 / 收尾）推送一次，
   * 右侧「协作链路」页签据此展示当前执行路径、等待队列与执行顺序。
   */
  "group:chain": GroupChainSnapshot;
  /** 工具执行前的授权询问；必须即时送达，不能参与批量聚合 */
  "agent:permission:request": PermissionPromptView;
  /** 请求已失效（已回答 / 超时 / 中断 / 窗口关闭等） */
  "agent:permission:resolved": PermissionPromptResolved;
  "agents:detected": AgentInfo[];
  /** 安装过程输出（已去除终端控制序列），供设置页实时展示 */
  "agent:install:progress": { agentId: string; chunk: string };
  /** 升级过程输出（已去除终端控制序列），供设置页实时展示 */
  "agent:upgrade:progress": { agentId: string; chunk: string };
  /** Issue 状态变更（指派 / 拾取 / 完成 / 失败时触发） */
  "issues:updated": Issue;
  /** Issue 生命周期新增一条事件（创建 / 修改 / 指派 / 执行 / 完成等） */
  "issues:event": IssueEvent;
  /** Issue 新增一条评论 */
  "issues:comment:added": IssueComment;
  "terminal:data": TerminalDataPayload;
  "terminal:exit": TerminalExitPayload;
  /** 工作流运行的实时状态事件（同时已落库，可断线重放） */
  "workflow:run:event": WorkflowRunEvent;
  /** 工作流节点执行中的实时事件（不落库，用于运行记录实时查看对话） */
  "workflow:run:agentEvent": {
    runId: string;
    nodeRunId: string;
    attempt: number;
    /** 该次尝试内的轮次，从 1 开始；人工要求修改后会递增 */
    round: number;
    /** 该轮内的事件序号，从 1 开始 */
    seq: number;
    event: AgentEvent;
  };
  /** 触发器状态变更（调度器触发 / 重算下次时间） */
  "triggers:updated": WorkflowTrigger;
  /** 待办增删改后推送未完成数量，供侧栏角标实时更新 */
  "todos:changed": { pending: number };
  /**
   * 记忆条目新增 / 修改 / 删除 / 置顶后推送，列表页据此刷新。
   * origin=manual 表示来自记忆管理页自身操作（页面已就地更新，可跳过重拉）；
   * origin=archive 表示自动归档写入。
   */
  "memory:changed": { at: number; origin?: "manual" | "archive" };
  /**
   * 自动归档进行中 / 结束状态（侧栏与记忆页显示「正在构建记忆」）；
   * activeSessions 为当前正在归档的会话数，便于多会话并发时给出更明确的提示。
   */
  "memory:archiveStatus": { building: boolean; activeSessions?: number };
  /** 新一轮用量入账；统计页据此就地刷新 */
  "usage:changed": { at: number };
  /** 已监听目录内有文件变化：dirs 为相对路径，空串表示根目录 */
  "workspace:changed": { projectId: string; dirs: string[] };
  /** 周报生成过程中的增量文本 */
  "report:chunk": { requestId: string; chunk: string };
  /** 更新状态变更（检查结果 / 下载进度 / 下载完成 / 错误） */
  "updater:changed": UpdaterState;
  /** 窗口最大化状态变化（双击拖拽区、Win+↑、贴边分屏都会触发） */
  "window:maximized": { maximized: boolean };
}

export type IpcInvokeChannel = keyof IpcInvokeMap;
export type IpcPushChannel = keyof IpcPushMap;

/** 通道参数元组 */
export type IpcArgs<C extends IpcInvokeChannel> = IpcInvokeMap[C]["args"];
/** 通道返回值 */
export type IpcResult<C extends IpcInvokeChannel> = IpcInvokeMap[C]["result"];

/**
 * 主进程内部的事件出口。
 *
 * 引擎层（AgentService / 调度器 / 终端）只依赖这个签名，构造时注入；
 * 具体实现（Electron 的 webContents.send）留在 ipc/push，引擎层因此
 * 可以脱离 Electron 单测。
 */
export type Emit = <C extends IpcPushChannel>(
  channel: C,
  payload: IpcPushMap[C],
) => void;
