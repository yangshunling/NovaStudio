// ============================================================================
// 项目 / 会话模型
// ============================================================================

import type { AgentEvent } from "./agent-events";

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
 * - automation：自动化任务执行，只服务任务详情，不进入会话列表。
 */
export type SessionSource = "chat" | "workflow" | "automation";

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
   * 绑定的数字员工；null 表示普通会话。
   * 会话发出第一条消息后锁定，换人只能新建会话。
   */
  employeeId?: string | null;
  /** 未声明时视为 chat（兼容旧数据） */
  source?: SessionSource;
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
   * CLI 配置目录（如 Claude 的 CLAUDE_CONFIG_DIR）。
   * 工作流节点会为每次运行使用独立配置目录；普通会话为 null，走用户默认目录。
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
   * 本条助手回复由哪位数字员工产生；缺省 / null 表示走 Agent 全局配置。
   *
   * 记录在消息上而不是只读会话绑定：会话中途换人时，只影响之后的回复，
   * 历史回复仍显示当时的回答者头像。
   */
  employeeId?: string | null;
}

/** 切换会话工作区的结果 */
export interface SessionProjectSwitch {
  session: Session;
  /** 上下文被重置时写入的分隔提示（已落库）；未重置时为 null */
  marker: Message | null;
}
