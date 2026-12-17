// ============================================================================
// Agent 调用参数
// ============================================================================

/**
 * 宿主内部注入的单次运行参数（工作流系统提示词、MCP 配置等）。
 *
 * 不是用户可配置项：会话与工作流如何运行（模型 / 权限 / 接入）完全由
 * Agent 平台的本机配置决定。key → 命令行开关的映射由 provider 负责。
 */
export type SessionOptions = Record<string, string>;

// ============================================================================
// 事件类型 — 流式输出的统一模型
// ============================================================================

/**
 * 工具调用的展示分类。
 *
 * 由 provider 的解析层判定（它才知道自己的工具叫什么），宿主据此选择图标与
 * 呈现方式 —— 宿主不出现任何具体工具名。
 */
export type ToolKind = "read" | "write" | "exec" | "search" | "subagent" | "other";

/**
 * 子代理（Agent / Task 工具委托出去的一次运行）的状态。
 * - running：已委派，尚未收到结束通知；
 * - completed：正常完成；
 * - stopped：被停止 / 中止；
 * - failed：执行失败。
 */
export type SubagentStatus = "running" | "completed" | "stopped" | "failed";

/**
 * 图片载荷。
 * - data：base64 原文（不带 data: 前缀），用于实时链路与旧数据；
 * - ref：会话附件引用（`<sessionId>/att_<hash>.<ext>`），落库后使用。
 *
 * 两者至少存在一个；读取方按 ref → data 的顺序解析。
 */
export interface ImagePayload {
  /** MIME 类型，如 image/png */
  mediaType: string;
  data?: string;
  ref?: string;
}

export type ToolResultImage = ImagePayload;

/** 用户随提问发送的图片：入口必须带 base64，主进程落库时转成 ref */
export interface InputImage {
  mediaType: string;
  data: string;
}

/** 输入框引用标签的类型：与 MentionPicker 的分类保持一致 */
export type ReferenceKind =
  | "file"
  | "session"
  | "tool"
  | "skill"
  | "knowledge";

/**
 * 引用标签的展示信息。
 *
 * 只用于聊天界面的块状引用，不送给 Agent：实际送入 CLI 的是 prompt 里
 * 的引用说明（如 `@path`）。`promptText` 保留下来是为了重试时能重建 prompt。
 */
export interface DisplayReference {
  kind: ReferenceKind;
  name: string;
  /** 副标题：文件路径 / 会话文件路径 / 资产说明 */
  detail?: string;
  /** 实际发给 Agent 的引用原文；仅重试时使用 */
  promptText?: string;
}

export type AgentEvent =
  | { type: "thinking"; content: string }
  | { type: "text"; content: string }
  /**
   * 用户随消息附带的图片。
   * 只出现在用户消息里；助手侧的工具图片走 tool_result.images。
   * 实时与旧数据用 data（不带 data: 前缀的 base64），落库后用 ref。
   */
  | ({ type: "image" } & ImagePayload)
  /**
   * 用户消息里的引用标签（文件 / 会话 / 工具 / 技能 / 知识库）。
   * 只落库供界面渲染成块，不参与发给 Agent 的 prompt。
   */
  | ({ type: "reference" } & DisplayReference)
  | { type: "thinking_delta"; delta: string }
  | { type: "text_delta"; delta: string }
  | {
      type: "tool_call";
      /** Agent 协议内的稳定调用 id，用于精确配对 tool_result */
      callId?: string;
      name: string;
      input: unknown;
      /** 展示分类：决定图标与配色 */
      kind: ToolKind;
      /** 操作对象原文（路径 / 命令 / 模式串）。是否缩短由展示层决定 */
      target: string;
      /**
       * 变更在文件中的起始行号（1-based），与 input 里的多段替换一一对应。
       * provider 能定位时给出；拿不到则缺省 —— 展示层据此决定是否显示行号，
       * 而不是从 1 开始假装知道位置。
       */
      lineStarts?: number[];
    }
  | {
      type: "tool_result";
      /** 对应 tool_call.callId */
      callId?: string;
      name: string;
      output: string;
      isError?: boolean;
      /** 工具返回的图片（截图等）；文本输出仍在 output 里 */
      images?: ToolResultImage[];
    }
  /**
   * 运行错误。
   *
   * fatal 由 provider 标记：只有「本轮已经确定失败」的错误（result 行的
   * error_*、启动失败、超时、非零退出）才是 fatal。system/api_error 这类
   * 可被 CLI 重试的错误不是 fatal —— 宿主不能用它判定整轮失败。
   */
  | { type: "error"; message: string; fatal?: boolean }
  /**
   * 非致命提示：CLI 自己标记为「警告」的条目（如输出被截断）。
   * 与 error 分开，避免把「运行仍在继续」的提示渲染成红色失败。
   */
  | { type: "warning"; message: string }
  /**
   * 本轮运行的 token 用量（CLI 在结束行里报告）。
   * 只承载可展示的计数，不参与正文收敛。
   */
  | {
      type: "usage";
      /** 非缓存输入 token */
      inputTokens: number;
      /** 输出 token */
      outputTokens: number;
      /** 写入缓存（cache creation）的 token */
      cacheCreationInputTokens: number;
      /** 从缓存读取的 token */
      cacheReadInputTokens: number;
      /**
       * 事件口径。
       * - 缺省：result 行的整轮汇总，用于累计消耗与费用；
       * - "context"：单次 API 调用的上下文快照，用于上下文窗口占用。
       *   两者不能混用：整轮汇总是多次 API 调用的累加，直接当上下文会高估。
       */
      scope?: "context";
      /** 上下文窗口上限（来自 CLI 的 modelUsage.contextWindow） */
      contextWindow?: number;
      /**
       * 本轮主要使用的模型（来自 CLI 的 modelUsage key）。
       * 同一轮可能用到多个模型（例如主模型 + 标题小模型），取 token 最多的那个。
       */
      model?: string;
      /** 本轮费用（美元）；CLI 未报告时为空 */
      costUsd?: number;
      /** 本轮耗时（毫秒）；CLI 未报告时为空 */
      durationMs?: number;
    }
  /**
   * 子代理状态快照：由 provider 从 CLI 的 task_started / task_notification
   * （以及历史里的 toolUseResult / task-notification）解析得到。
   * 只承载可展示的元数据，不参与正文收敛。
   */
  | {
      type: "subagent_status";
      /** 对应委派它的 tool_call.callId */
      callId?: string;
      /** CLI 侧的子代理运行 id（也是 subagents/agent-<id>.jsonl 的文件名后缀） */
      agentId?: string;
      status: SubagentStatus;
      /** 子代理类型（general-purpose / Explore / 自定义 agent 名） */
      subagentType?: string;
      /** 任务描述（简短标题） */
      description?: string;
      model?: string;
      /** 委派开始时间（毫秒时间戳） */
      startedAt?: number;
      /** 执行耗时（毫秒） */
      durationMs?: number;
      /** 结果摘要 / 结束说明 */
      result?: string;
    }
  /**
   * 子代理内部事件（`--forward-subagent-text` 转发的文本、思考、工具调用等）。
   * 按 callId 归到对应子代理的详情里，不进入主对话正文。
   */
  | {
      type: "subagent_event";
      /** 父级 Agent 工具调用的 callId */
      callId: string;
      event: AgentEvent;
    }
  | { type: "message_end"; blocks: AgentEvent[] };
