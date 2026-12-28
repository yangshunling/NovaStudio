// ============================================================================
// 项目 / 会话模型
// ============================================================================

import type { AgentEvent } from "./agent-events";
import type { MessageMeta } from "./group";

/**
 * 项目 = 一个工作文件夹 + 名字。
 * 项目下的所有会话共享该 cwd，Agent 在此目录运行，相对路径与多轮上下文一致。
 */
export interface Project {
  id: string;
  name: string;
  cwd: string;
  createdAt: number;
  updatedAt: number;
}

/**
 * 会话来源：
 * - chat：用户主动发起的对话，出现在会话列表里；
 * - workflow：工作流节点执行，只服务运行详情；
 * - issue：Issue 执行，只服务 Issue 详情，不进入会话列表；
 * - group：AI 团队群聊，一个群对应一条会话，不出现在普通会话列表。
 */
export type SessionSource = "chat" | "workflow" | "issue" | "group";

/**
 * 会话可选地绑定一个项目（工作目录）。
 *
 * 项目不再是会话的前置条件：用户可以直接新建会话，需要读写本地文件时
 * 再在输入框处绑定项目。未绑定时会话在默认目录中运行。
 */
export interface Session {
  id: string;
  /** 绑定的项目；null 表示未绑定（使用默认工作目录） */
  projectId: string | null;
  /**
   * 绑定的数字员工：仅自动化 / 工作流中显式指定执行人的会话有值；
   * 普通会话与团队群聊恒为 null（普通会话固定用默认回答者，群聊按轮指派）。
   */
  employeeId?: string | null;
  /** 未声明时视为 chat（兼容旧数据） */
  source?: SessionSource;
  /** 所属团队；仅 source = 'group' 时有值 */
  groupId?: string | null;
  /** 对应 AgentManifest.id */
  agentId: string;
  /**
   * CLI 侧会话引用。语义由该 Agent 的 provider 解释（可能是文件路径，也可能是
   * 数据库主键），宿主只负责原样存取与回传。首轮对话完成前为 null。
   */
  agentSessionId: string | null;
  /**
   * 会话级权限模式快照（settings 命名，如 `bypassPermissions`）。
   *
   * 创建会话时取 Agent 配置的默认值；输入框工具栏可随时改写，
   * 只影响本会话后续运行。null 表示旧数据 / 工作流会话未快照，
   * 运行时回退到 Agent 配置的默认值。
   */
  permissionMode?: string | null;
  /**
   * 会话级模型覆盖（完整模型 ID，可含 `[1M]` 上下文后缀）。
   *
   * null 表示跟随 Agent 配置的默认模型：只有用户在工具栏显式选过才落库，
   * 这样改设置页的默认模型仍能影响旧会话。运行时不写回 settings.json，
   * 而是通过 `--model` 传给 CLI。
   */
  model?: string | null;
  /**
   * 会话级推理档位覆盖（low / medium / high / xhigh / max）。
   *
   * null 表示跟随 Agent 配置的默认档位（settings.json 的 effortLevel）；
   * 只有用户在工具栏显式选过才落库，运行时通过 `--effort` 传给 CLI，
   * 不写回 settings.json。
   */
  effortLevel?: string | null;
  title: string;
  cwd: string;
  createdAt: number;
  updatedAt: number;
  /** 消息数（仅索引用，正文不入库；UI 展示历史时由 provider 回放） */
  messageCount?: number;
  /**
   * 置顶时间；null / 未设置表示未置顶。
   * 只影响列表排序，不改变 updatedAt，因此不会打乱「今天 / 昨天 / 更早」。
   */
  pinnedAt?: number | null;
  /** 仅 session:get 时由 provider 回放填充；listSessions 返回空数组 */
  messages?: Message[];
  /** 分页读取时是否还有更早的消息未返回 */
  hasMoreMessages?: boolean;
  /**
   * 会话实际使用的 CLI 配置目录（如 Claude 的 CLAUDE_CONFIG_DIR）。
   * 普通会话与群聊指向会话运行时目录下的 home；工作流节点使用员工运行时目录。
   */
  configDir?: string | null;
}

export interface Message {
  id: string;
  /**
   * system 是宿主写入的分隔提示（如切换工作区后「以上为旧对话」），
   * 不属于 Agent 的对话内容，也不参与上下文。
   */
  role: "user" | "assistant" | "system";
  content: AgentEvent[];
  timestamp: number;
  /**
   * 团队群聊中记录本条回复由哪位成员产生（普通会话 / 未指定时为 null）。
   * 落库在消息上，历史回复按当时的回答者显示头像与姓名。
   */
  employeeId?: string | null;
  /** 宿主侧元信息（团队指派结论 / 群事件），不送入 CLI */
  meta?: MessageMeta;
}

/** 切换会话工作区的结果 */
export interface SessionProjectSwitch {
  session: Session;
  /** 上下文被重置时写入的分隔提示（已落库）；未重置时为 null */
  marker: Message | null;
}
