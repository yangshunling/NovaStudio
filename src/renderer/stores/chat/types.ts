import type { AgentInfo } from "@shared/contracts/agent";
import type {
  AgentEvent,
  DisplayReference,
  GroupAssignmentMeta,
  GroupChainSnapshot,
  GroupMemberSnapshot,
  InputImage,
  Message,
  Project,
  Session,
} from "@shared/types";
import type { EventBatcher } from "./eventBatcher";
import type { QueueCoordinator, QueuedMessage } from "./queueCoordinator";
import type { SessionUsage } from "./usage";

/** 主视图标识：state 与 setter 共用，避免联合类型各写一份 */
type ViewMode =
  | "chat"
  | "groups"
  | "organization"
  | "todos"
  | "issues"
  | "employees"
  | "workflow"
  | "triggers"
  | "skills"
  | "mcp"
  | "prompts"
  | "knowledge"
  | "workspaces"
  | "agents"
  | "memory"
  | "usage";

/** 空消息列表的稳定引用：避免 selector 返回新数组触发无谓重渲染 */
export const EMPTY: readonly Message[] = Object.freeze([]);

/** 对话 store 的状态字段 */
export interface ChatStateData {
  // 状态
  /** 主进程检测出的全部 Agent（manifest + 安装状态） */
  agents: AgentInfo[];
  projects: Project[];
  sessions: Session[];
  /** 当前会话绑定的项目；新会话态下表示首条消息将使用的项目 */
  currentProjectId: string | null;
  currentSessionId: string | null;
  /** 每个会话的实时消息桶（含未落库的流式增量） */
  messagesBySession: Record<string, Message[]>;
  /** 每个会话是否还有更早的消息未加载（分页游标） */
  hasMoreBySession: Record<string, boolean>;
  /** 每个会话是否正在向前加载更早消息 */
  loadingEarlierBySession: Record<string, boolean>;
  /** 每个会话的 token 用量与上下文占用；随 usage 事件增量更新 */
  usageBySession: Record<string, SessionUsage>;
  /** 每个会话是否正在流式运行（供会话列表并发指示、输入区按钮态） */
  streamingBySession: Record<string, boolean>;
  /** 每个会话正在路由分派的用户消息 id（群聊「通用助手正在分派…」） */
  routingMessageBySession: Record<string, string | null>;
  /** 每个群会话当前一轮的协作链路快照（主进程实时推送） */
  groupChainBySession: Record<string, GroupChainSnapshot>;
  /**
   * 运行中产生的群事件（成员加入 / 移出）暂存区。
   * 流式消息未结束前直接追加会把同一条回复切分成两条消息，
   * 因此先暂存在这里，等本轮 done / aborted 后再落到消息流末尾。
   */
  pendingGroupEventsBySession: Record<string, Message[]>;
  /**
   * 每个会话是否正在「停止中」。
   *
   * abort() 发出后进程可能还要几十毫秒到几秒才收尾；这段时间里不能再启动
   * 新一轮，否则主进程会以「会话正在运行」拒绝。收到 agent:aborted 后复位。
   */
  stoppingBySession: Record<string, boolean>;
  /** 每个会话的暂存区：运行中继续发送的消息按顺序排在这里，本轮结束后自动发送 */
  queuedBySession: Record<string, QueuedMessage[]>;
  /** 正在回放历史的会话 id（供聊天区显示进度条；null 表示空闲） */
  loadingHistoryFor: string | null;
  /** 会话列表加载失败原因；null 表示正常（与「确实没有会话」区分） */
  sessionsError: string | null;
  /** 各会话历史回放失败原因（按会话 id）：界面显示错误态与重试，而不是假空态 */
  historyErrorBySession: Record<string, string>;
  /** 各会话「载入更早消息」失败原因（按会话 id） */
  earlierErrorBySession: Record<string, string>;
  /** 当前选中的 Agent；空字符串表示尚未确定 */
  selectedAgentId: string;
  /**
   * 新会话草稿的权限模式（settings 命名）。
   *
   * 已开会话直接读写会话记录；这里只服务「还没创建会话」的输入框工具栏，
   * 首条消息创建会话时随 session:create 一起落库。
   */
  selectedPermissionMode: string;
  /**
   * 新会话草稿的模型（完整 ID）；null 表示跟随 Agent 配置的默认模型。
   *
   * 已开会话直接读写会话记录；这里只服务「还没创建会话」的输入框工具栏，
   * 首条消息创建会话时随 session:create 一起落库。
   */
  selectedModel: string | null;
  /**
   * 新会话草稿的推理档位；null 表示跟随 Agent 配置的默认档位。
   *
   * 已开会话直接读写会话记录；这里只服务「还没创建会话」的输入框工具栏，
   * 首条消息创建会话时随 session:create 一起落库。
   */
  selectedEffortLevel: string | null;
  /** 视图模式：会话 / 待办 / 任务中心 / 数字员工 / 工作流 …（终端在会话页内） */
  viewMode: ViewMode;
  /** 设置弹框是否展开 */
  showSettings: boolean;
  /** 右侧工作区文件面板是否展开 */
  showWorkspace: boolean;
  /** 项目 / 会话是否已成功加载过；工作区页据此跳过重复加载与启动骨架 */
  projectsLoaded: boolean;
  sessionsLoaded: boolean;
  /** 从「提示词」页带到会话输入框的正文；ChatArea 消费后清空 */
  pendingPrompt: string | null;
  /** 新会话首条消息在会话创建期间先展示的乐观预览；创建完成或失败后清空 */
  pendingFirstMessage: {
    display: string;
    hasImages: boolean;
    references: DisplayReference[];
  } | null;
}

/** 对话 store 的动作 */
export interface ChatActions {
  // 项目（工作目录）
  loadProjects: () => Promise<void>;
  createProject: (name: string, cwd: string) => Promise<Project | null>;
  /** 按新顺序持久化工作区；失败时回滚乐观更新 */
  reorderProjects: (ids: string[]) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  /** 把当前会话（或新会话草稿）绑定到指定项目；null 表示解绑 */
  bindProject: (projectId: string | null) => Promise<void>;
  /**
   * 进入新会话态。
   * keepDraft 为 true 时不清理「新会话」草稿桶，用于从历史会话切回未发送的新会话草稿。
   */
  newSession: (options?: { keepDraft?: boolean }) => void;
  pickDirectory: () => Promise<string | null>;

  // 会话
  loadSessions: () => Promise<void>;
  selectSession: (id: string) => Promise<void>;
  /** 向前加载更早的一页消息；返回本次新增条数 */
  loadEarlierMessages: (sessionId: string) => Promise<number>;
  renameSession: (id: string, title: string) => Promise<void>;
  deleteSession: (id: string) => Promise<void>;
  /** 批量删除；返回实际删除的会话 id（失败项留在列表里） */
  deleteSessions: (ids: string[]) => Promise<string[]>;
  /** 置顶 / 取消置顶；只影响列表排序，不参与时间分组 */
  pinSession: (id: string, pinned: boolean) => Promise<void>;

  // Agent
  detectAgents: () => Promise<void>;
  selectAgent: (id: string) => void;

  /**
   * 切换权限模式。
   * 已开会话写会话记录（下一轮生效）；新会话只更新草稿，首条消息时落库。
   */
  setPermissionMode: (mode: string) => Promise<void>;

  /**
   * 切换会话模型。
   * 已开会话写会话记录（下一轮生效）；新会话只更新草稿。
   * 传 null 恢复「跟随 Agent 默认模型」。
   */
  setModel: (model: string | null) => Promise<void>;

  /**
   * 切换会话推理档位（low / medium / high / xhigh / max）。
   * 已开会话写会话记录（下一轮生效）；新会话只更新草稿。
   * 传 null 恢复「跟随 Agent 默认档位」。
   */
  setEffortLevel: (effort: string | null) => Promise<void>;

  // 对话
  /**
   * 发送消息。
   * - 会话空闲：立即发送；
   * - 会话运行中：进入该会话的暂存区，本轮结束后自动发送；
   * - `display` 用于暂存区展示（默认与 prompt 相同）。
   * - `images` 随消息一起发送；纯图片消息允许 prompt 为空。
   */
  sendMessage: (
    prompt: string,
    display?: string,
    images?: InputImage[],
    references?: DisplayReference[],
    /** 群聊本轮 @ 目标（按顺序）：undefined = 自动路由；null = 通用助手；string = 指定员工 */
    groupTargets?: Array<string | null>,
  ) => Promise<void>;
  /**
   * 重试某条失败助手回复所属的轮次：
   * - 定位到该回复之前最近的用户消息（而不是会话最后一条）；
   * - 携带该轮的图片 / 引用重新发送；
   * - 复用原用户气泡并移除失败轮及之后的本地消息，不产生重复提问。
   */
  retryTurn: (assistantMessageId: string) => Promise<void>;
  abort: (sessionId?: string) => Promise<void>;
  /**
   * 外部驱动（如 Issue 执行）开始新一轮流式输出：
   * 冲掉缓冲、切出新的 assistant 消息并置流式标记，不写入伪造的用户消息。
   */
  beginAssistantTurn: (sessionId: string) => void;
  /** 外部驱动的流式输出结束：复位流式标记 */
  endAssistantTurn: (sessionId: string) => void;
  /** 清空单个会话的消息与运行态桶（保留会话记录与草稿） */
  clearSessionMessages: (sessionId: string) => void;
  /** 从暂存区移除一条；默认作用于当前会话 */
  removeQueuedMessage: (id: string, sessionId?: string) => void;
  /** 立即开始消费暂存区（中断后队列处于暂停态）；默认当前会话 */
  resumeQueue: (sessionId?: string) => void;

  // 视图
  /** 切换主视图；有未保存草稿时会先确认，取消则保持原视图 */
  setViewMode: (mode: ViewMode) => Promise<void>;
  setShowSettings: (show: boolean) => void;
  setShowWorkspace: (show: boolean) => void;

  // 提示词
  /** 把提示词正文带到会话页并切到会话视图（不自动发送） */
  usePromptInChat: (content: string) => void;
  /** 取出待插入正文；取到后清空，避免重复插入 */
  consumePendingPrompt: () => string | null;

  // 内部
  /** 该会话当前这一轮的回答者（群聊换人时更新；null 表示通用助手 / 默认回答者） */
  getActiveEmployeeId: (sessionId: string) => string | null;
  /** 该会话当前这一轮回答者的展示快照 */
  getActiveEmployeeSnapshot: (sessionId: string) => GroupMemberSnapshot | null;
  _onEvent: (payload: { sessionId: string; event: AgentEvent }) => void;
  _onDone: (data: { sessionId: string }) => void;
  /** 中断的运行已真正收尾：复位运行态，但不自动消费暂存队列 */
  _onAborted: (data: { sessionId: string }) => void;
  /** 后台总结出的会话标题：就地更新列表，无需整表重载 */
  _onSessionTitle: (data: { sessionId: string; title: string }) => void;
  /** 群聊路由阶段推送：开始 / 结束并附带指派结论 */
  _onGroupRouting: (data: {
    sessionId: string;
    userMessageId: string;
    phase: "start" | "end";
    assignment?: GroupAssignmentMeta;
  }) => void;
  /** 群聊多轮协作换人：切换本轮回答者并切出新消息 */
  _onGroupTurn: (data: {
    sessionId: string;
    employeeId: string | null;
    snapshot?: GroupMemberSnapshot | null;
  }) => void;
  /** 群聊协作链路快照：记录本轮执行路径与等待队列 */
  _onGroupChain: (data: GroupChainSnapshot) => void;
}

export interface ChatState extends ChatStateData, ChatActions {}

type ChatSet = (
  partial:
    | ChatState
    | Partial<ChatState>
    | ((state: ChatState) => ChatState | Partial<ChatState>),
) => void;

/** 各动作模块共用的依赖：store 读写与原闭包访问的协调器 / 合批器 */
export interface ChatStoreDeps {
  get: () => ChatState;
  set: ChatSet;
  /** 延迟取值：协调器 / 合批器在 store 创建后才实例化 */
  getCoordinator: () => QueueCoordinator;
  getEventBatcher: () => EventBatcher;
}
