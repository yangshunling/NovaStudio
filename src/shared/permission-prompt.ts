/**
 * 工具授权询问：Claude Code 在 `--permission-prompt-tool stdio` 下
 * 通过控制通道发来的 `can_use_tool` 负载。
 *
 * 这类请求是带外的：不落库、不进入 AgentEvent、不参与历史回放。
 * 宿主收到后弹出「允许 / 拒绝」，把回答编码成 control_response 写回
 * 子进程 stdin。
 */

/**
 * Claude Code 的 `AskUserQuestion` 工具名。
 *
 * 它同样走 `can_use_tool` 控制通道（带 `requires_user_interaction`），
 * 但语义不是「允许 / 拒绝」，而是要求宿主把用户的选择写进
 * `control_response.response.updatedInput.answers` 再回传。
 */
export const ASK_USER_QUESTION_TOOL = "AskUserQuestion";

/** AskUserQuestion 的单个选项 */
interface AskUserQuestionOption {
  label: string;
  description: string;
  preview?: string;
}

/** AskUserQuestion 的单个问题 */
export interface AskUserQuestionItem {
  /** 问题正文（同时作为 answers 的 key） */
  question: string;
  /** 短标签（12 字以内） */
  header: string;
  options: AskUserQuestionOption[];
  /** 是否允许多选（答案用 ", " 拼接） */
  multiSelect: boolean;
}

/**
 * 从 `can_use_tool` 的 input 里解析 AskUserQuestion 的问题列表。
 * 非该工具 / 结构不完整时返回空数组，调用方按普通授权请求处理。
 */
export function parseAskUserQuestions(input: unknown): AskUserQuestionItem[] {
  if (!input || typeof input !== "object") return [];
  const raw = (input as { questions?: unknown }).questions;
  if (!Array.isArray(raw)) return [];

  const out: AskUserQuestionItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    if (typeof record.question !== "string" || !record.question.trim()) continue;

    const options: AskUserQuestionOption[] = [];
    if (Array.isArray(record.options)) {
      for (const opt of record.options) {
        if (!opt || typeof opt !== "object") continue;
        const option = opt as Record<string, unknown>;
        if (typeof option.label !== "string" || !option.label.trim()) continue;
        options.push({
          label: option.label,
          description:
            typeof option.description === "string" ? option.description : "",
          ...(typeof option.preview === "string" && option.preview
            ? { preview: option.preview }
            : {}),
        });
      }
    }
    if (options.length === 0) continue;

    out.push({
      question: record.question,
      header: typeof record.header === "string" ? record.header : "",
      options,
      multiSelect: record.multiSelect === true,
    });
  }
  return out;
}

/** CLI 给出的授权建议（切换模式 / 添加目录等），当前只展示不自动应用 */
export interface PermissionSuggestion {
  type: string;
  mode?: string;
  directories?: string[];
  destination?: string;
  [key: string]: unknown;
}

/** 归一化后的权限询问（不含传输与路由字段） */
export interface PermissionPromptRequest {
  /** CLI control_request 的 request_id */
  requestId: string;
  toolName: string;
  /** 工具展示名；CLI 未提供时等于 toolName */
  displayName: string;
  /** 一句话说明：命令内容 / 文件路径等 */
  description: string;
  /** 工具原始入参；允许时原样回传 updatedInput */
  input: unknown;
  permissionSuggestions: PermissionSuggestion[];
  /** 为什么需要询问（如 "Path is outside allowed working directories"） */
  decisionReason?: string;
  decisionReasonType?: string;
  toolUseId?: string;
  /**
   * AskUserQuestion 专用：归一化后的问题列表。
   * 普通工具授权请求没有该字段。
   */
  questions?: AskUserQuestionItem[];
}

/** 推给渲染层的视图：补上会话路由与超时信息 */
export interface PermissionPromptView extends PermissionPromptRequest {
  sessionId: string;
  createdAt: number;
  /** 安全超时截止时间，供界面展示 */
  expiresAt: number;
}

/** 宿主对一次询问的回答（最终写进 control_response.response） */
export type PermissionPromptDecision =
  | {
      behavior: "allow";
      updatedInput?: Record<string, unknown>;
      /**
       * AskUserQuestion 的回答：question 文本 → 选项 label（多选用 ", " 拼接）
       * 或用户自定义文本。空对象表示跳过问题；由主进程合入
       * `updatedInput.answers` 后写回 CLI。
       */
      answers?: Record<string, string>;
    }
  | { behavior: "deny"; message?: string; interrupt?: boolean };

/** 请求从待处理列表移除的原因 */
export type PermissionResolvedReason =
  | "answered"
  | "aborted"
  | "timeout"
  | "canceled"
  | "unavailable"
  | "session-deleted"
  | "window-closed"
  | "run-ended";

/** 主进程 → 渲染层：某条请求已失效 */
export interface PermissionPromptResolved {
  sessionId: string;
  requestId: string;
  reason: PermissionResolvedReason;
  behavior?: "allow" | "deny";
}

/** 渲染层回答后的结果 */
export type PermissionRespondResult =
  | { ok: true }
  /** expired：主进程已无这条待处理请求（超时 / 已取消 / 已由别处回答） */
  | { ok: false; error: string; expired?: boolean };
