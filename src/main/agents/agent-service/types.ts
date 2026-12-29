import type {
  AgentEvent,
  DisplayReference,
  InputImage,
  MessageMeta,
  Session,
  SessionOptions,
  SessionSource,
} from "../../../shared/types";
import type { AgentInfo } from "../../../shared/contracts/agent";
import type {
  PermissionPromptDecision,
  PermissionPromptRequest,
  PermissionPromptView,
  PermissionResolvedReason,
  PermissionRespondResult,
} from "../../../shared/permission-prompt";
import type { AgentInvocationInfo } from "../types";
import type { DbContext } from "../../db/context";

export interface RunParams {
  sessionId: string;
  prompt: string;
  /**
   * 聊天里展示的正文；缺省等于 prompt。
   * 引用说明只存在于 prompt 中，不写进用户可见的历史。
   */
  displayPrompt?: string;
  /** 引用标签：只落库供界面渲染成块，不送给 Agent */
  displayReferences?: DisplayReference[];
  /** 随本轮消息发送的图片；落库与送入 CLI 使用同一份数据 */
  images?: InputImage[];
  /**
   * 实际送入 CLI 上下文的文本；缺省等于 prompt。
   *
   * 同一会话由多位员工共享一份 CLI 上下文，历史里的消息本身没有发言者标记。
   * 聊天入口会在正文前加上「@回答者」再作为 contextPrompt 传入，而落库 / 界面
   * 展示仍使用原始 prompt，避免把上下文标记写进用户可见的历史。
   */
  contextPrompt?: string;
  cwd: string;
  opts?: SessionOptions;
  /** 子进程追加环境变量（工作流节点的独立配置目录等） */
  env?: Record<string, string>;
  /** provider 额外命令行参数（工作流节点的 MCP / 会话持久化等） */
  extraArgs?: string[];
  /**
   * 本轮权限模式覆盖（settings 命名）。
   *
   * 缺省时按「会话快照 → provider 本机默认」解析；聊天发送不需要传，
   * 会话工具栏已经把选择写进会话记录。工作流 / 自动化显式传
   * `bypassPermissions`，避免无人值守时工具被静默拒绝。
   */
  permissionMode?: string;
  /**
   * 本轮模型覆盖（完整模型 ID）。
   *
   * 缺省时取会话记录里的选择；两者都没有则不传 `--model`，
   * 沿用 CLI 本机配置的默认模型。
   */
  model?: string;
  /**
  /**
   * 本轮推理档位覆盖（low / medium / high / xhigh / max；`shared/effort.ts`）。
   *
   * 缺省时取会话记录里的选择；两者都没有则不传 `--effort`，
   * 沿用 CLI 本机配置的 effortLevel 或模型推荐档位。
   */
  effort?: string;
  /**
   * 本轮 Agent 执行器覆盖（provider id）。
   *
   * 缺省取会话记录的 agentId（团队主 Agent / 普通会话的执行器在会话上）。
   * 团队群聊里数字员工发言时传入员工自己的执行器：子 Agent 的执行器
   * 跟随员工运行时定义，与团队主 Agent 互不覆盖。
   */
  agentId?: string;
  /**
   * 本轮是否把工具授权询问交给宿主（弹出允许 / 拒绝）。
   *
   * 只有聊天入口传 true；工作流与自动化是无人值守运行，保持 false，
   * CLI 按自己的权限规则处理，不会等待界面。
   */
  interactivePermissions?: boolean;
  /**
   * 本轮是否把用户消息写入历史。
   * 重试已有轮次时传 false：原用户消息已经落库，避免历史里出现两条相同提问。
   */
  recordUserMessage?: boolean;
  /**
   * 渲染层为本次用户消息生成的乐观消息 id。
   *
   * 落库时优先沿用该 id（trim 后非空且长度不超过 128 才采用，否则回退
   * randomUUID()），让数据库记录与前端内存消息 id 一致，分页游标 / 重试 /
   * 合并去重时不会失配。
   */
  userMessageId?: string;
  /** 本轮回答者：数字员工 id；null / 缺省表示走 Agent 全局配置 */
  employeeId?: string | null;
  /** 随用户消息一起落库的宿主元信息（群聊指派结论等），不送入 CLI */
  userMessageMeta?: MessageMeta;
  /** 随 assistant 消息一起落库的宿主元信息（群聊发言者快照等），不送入 CLI */
  assistantMessageMeta?: MessageMeta;
  /** 宿主侧旁路监听：除推送到渲染层外，引擎也需要实时拿到事件 */
  onEvent?: (event: AgentEvent) => void;
  /**
   * 用户消息落库后回调消息 id。
   * 工作流用它把「本轮起点」立即写进调用记录，运行中查看详情时才能正确切分轮次。
   */
  onUserMessage?: (messageId: string) => void;
  /** 子进程启动前拿到精确调用信息（运行产物审计用） */
  onInvocation?: (info: AgentInvocationInfo) => void;
  /**
   * 宿主在启动前询问是否已取消。
   *
   * 用于覆盖「运行时准备」阶段的停止请求：此时还没有 RunSession 可中断，
   * 由调用方（聊天入口）维护取消标记，这里在落用户消息前最后一刻检查。
   */
  shouldCancel?: () => boolean;
}

export interface RunOutcome {
  ok: boolean;
  exitCode: number;
  duration: number;
  /** 被用户中断：不记为完成，也不推送 done */
  aborted: boolean;
  /**
   * 启动前被取消：没有落用户消息、没有拉起进程。
   * 调用方应回滚会话计数并推送 aborted，而不是当作失败。
   */
  canceled?: boolean;
  error?: string;
  /** 本轮落库的用户消息 id；会话不存在等早期失败时为空 */
  userMessageId?: string;
  /**
   * 用户消息是否已经真正写入 messages 表。
   * 失败收尾时宿主据此决定是否回滚会话计数：已落库则不能减，否则计数会失真。
   */
  userMessagePersisted?: boolean;
  /** 本轮落库的 assistant 消息 id；没有可保存内容时为空 */
  assistantMessageId?: string;
  /**
   * 本轮最终正文（来自权威 message_end 块）。
   * 工作流用它把产物精确归属到当前轮，避免多轮共用会话时拿到上一轮结果。
   */
  assistantText?: string;
  /**
   * 本轮的 --resume 失效（CLI 找不到旧会话）。
   * 工作流修改轮据此明确失败，而不是把「没接上上下文」当成一次成功修改。
   */
  resumeFailed?: boolean;
}

export interface AgentService {
  /** 全部 Agent 的 manifest + 运行时检测结果 + 本机配置位置 */
  listAgentInfos(): Promise<AgentInfo[]>;
  /** 解析工作目录：取第一个存在的候选，否则回退主进程目录 */
  resolveCwd(...candidates: (string | undefined | null)[]): string;
  /** 执行一次对话（新建或恢复由会话已存的引用 + provider 能力决定） */
  run(params: RunParams): Promise<RunOutcome>;
  /** 中断指定会话；返回是否确实有运行中的会话 */
  abort(sessionId: string): boolean;
  /** 指定会话是否仍有运行中的 Agent 进程（含尚未完成落库的收尾阶段） */
  isRunning(sessionId: string): boolean;
  /** 是否还有任意会话在运行（供窗口后台节流开关判断） */
  hasRunningSessions(): boolean;
  /**
   * 是否有正在运行的会话使用该数字员工。
   *
   * 团队群聊的成员是按轮指派的，会话自身的 employee_id 恒为 NULL，
   * 因此不能用绑定关系判断「谁在运行」，必须按运行启动时的快照判断。
   */
  isEmployeeInUse(employeeId: string): boolean;
  /** 取会话元数据 + 回放历史 */
  getSessionWithHistory(sessionId: string): Promise<Session | null>;
  /**
   * 分页取会话历史：只解析最近 N 条，更早的按 before 游标继续取。
   * 用于打开长会话时避免一次性 JSON.parse 全部消息。
   */
  getSessionPage(
    sessionId: string,
    input: { limit: number; beforeTimestamp?: number; beforeMessageId?: string },
  ): Promise<Session | null>;
  /**
   * 中断该会话、等待运行收尾，再清理其 CLI 侧数据与缓存。
   * 必须先等运行结束再删数据库行，否则运行收尾写入 messages 会触发外键错误。
   */
  releaseSession(sessionId: string): Promise<void>;
  /** 中断并清理某项目下所有会话的 CLI 侧数据与缓存 */
  releaseProject(projectId: string): Promise<void>;
  /**
   * 应用退出：中断全部运行中的会话，并等待它们完成落库收尾。
   * 必须在关库之前 await，否则最后一条 assistant 消息可能写不进去。
   */
  shutdown(): Promise<void>;
  /** 回答一次工具授权询问；请求已失效时返回 ok:false */
  respondPermission(
    sessionId: string,
    requestId: string,
    decision: PermissionPromptDecision,
  ): PermissionRespondResult;
  /** 渲染层重载后补齐仍待处理的询问 */
  listPendingPermissions(): PermissionPromptView[];
  /** 窗口关闭 / 渲染进程崩溃：所有待处理询问一律拒绝，避免运行永久挂起 */
  denyAllPending(message: string, reason: PermissionResolvedReason): void;
}

/** 服务运行选项（IPC 层注入，便于脱离窗口测试） */
export interface AgentServiceOptions {
  /** 数据库上下文（由装配层注入，便于脱离主进程单测） */
  ctx: DbContext;
  /** 当前是否有可用的渲染窗口；没有则立即拒绝授权，避免无人应答 */
  canAskUser?: () => boolean;
  /**
   * 授权询问已登记并推给渲染层。
   * 装配层用它发送系统通知；本模块保持不感知 Electron。
   */
  onPermissionPrompt?: (view: PermissionPromptView) => void;
  /**
   * 授权询问已有结果（回答 / 超时 / 取消 / 运行结束）。
   * 装配层用它关闭对应的系统通知，避免「已经处理完还在提示等待授权」。
   */
  onPermissionSettled?: (input: {
    sessionId: string;
    requestId: string;
  }) => void;
  /**
   * 一次运行成功收尾（退出码 0 且未被用户中断）。
   * 工作流节点不在本回调里汇报：整条工作流完成由运行器统一通知。
   */
  onRunSucceeded?: (info: {
    sessionId: string;
    source: Exclude<SessionSource, "workflow">;
    title: string;
    durationMs: number;
  }) => void;
}

export interface PendingPermission {
  sessionId: string;
  request: PermissionPromptRequest;
  timer: NodeJS.Timeout;
  expiresAt: number;
}
