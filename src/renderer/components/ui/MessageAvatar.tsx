/**
 * 消息头图标 — 对话两侧的身份标识
 *
 * 左侧是回复方（当前会话使用的 Agent），右侧是发起方（Nova）。
 * Agent 头像按 id 取品牌图形，未知 Agent 回退为通用机器人图标并使用
 * manifest 的 tone 槽位配色，因此换肤后会自动融入。
 *
 * 组件只认识「品牌图形」这一层展示知识，不影响 provider / 会话逻辑。
 */

import { Bot } from "lucide-react";
import claudeAvatarUrl from "../../assets/claude.png";
import logoAvatarUrl from "../../assets/logo-avatar.png";
import { agentTone, getAgentName } from "../../lib/utils";
import { avatarInitialTone } from "../../lib/avatar-tone";
import { cn } from "../../lib/cn";
import { Tooltip } from "./Tooltip";
import type { AgentInfo } from "@shared/contracts/agent";

/** 头像容器的统一尺寸与描边；圆角由身份决定 */
const AVATAR_SIZE =
  "flex size-avatar shrink-0 items-center justify-center overflow-hidden ring-1 ring-border";

/**
 * 消息区头像容器：统一圆弧形 rounded-lg，与员工列表 / 创建员工抽屉保持一致。
 */
const CHAT_AVATAR_BASE = `${AVATAR_SIZE} rounded-lg`;

/** 回复方头像：当前会话的 Agent */
export function AgentAvatar({
  agents,
  agentId,
  className = "",
}: {
  agents: AgentInfo[];
  agentId: string;
  className?: string;
}) {
  const tone = agentTone(agents, agentId);
  const isClaude = agentId === "claude";

   return (
    <Tooltip content={getAgentName(agents, agentId)}>
      <span
        aria-label={getAgentName(agents, agentId)}
        className={`${CHAT_AVATAR_BASE} ${
          isClaude ? "" : `${tone.soft} ${tone.fg}`
        } ${className}`}
      >
        {isClaude ? (
          <img
            src={claudeAvatarUrl}
            alt="Claude"
            className="h-full w-full object-cover"
          />
        ) : (
          <Bot className="h-4 w-4" />
        )}
      </span>
    </Tooltip>
  );
}

/**
 * 回复方头像：数字员工。
 *
 * 消息归属到员工时优先于 Agent 品牌头像 —— 用户 @ 了谁，回复就显示谁。
 * 没设置头像的员工用名称首字兜底，与员工列表里的展示口径一致。
 */
export function EmployeeChatAvatar({
  employee,
  className = "",
}: {
  employee: { name: string; avatar: string | null };
  className?: string;
}) {
  const initial = employee.name.trim().slice(0, 1).toUpperCase();
  const tone = initial
    ? avatarInitialTone(employee.name)
    : "bg-surface-2 text-text-secondary";

  return (
    <Tooltip content={employee.name}>
    <span
      aria-label={employee.name}
      className={`${CHAT_AVATAR_BASE} ${tone} ${className}`}
    >
      {employee.avatar ? (
        <img
          src={employee.avatar}
          alt={employee.name}
          className="h-full w-full object-cover"
          draggable={false}
        />
      ) : initial ? (
        <span className="ui-type-item font-semibold">{initial}</span>
      ) : (
        <Bot className="h-4 w-4 text-text-muted" />
      )}
    </span>
    </Tooltip>
  );
}

/** 发起方头像：Nova */
export function NovaAvatar({ className = "" }: { className?: string }) {
  return (
    <Tooltip content="Nova">
      <span
        aria-label="Nova"
        className={`${CHAT_AVATAR_BASE} bg-surface-2 ${className}`}
      >
        <img
          src={logoAvatarUrl}
          alt="Nova"
          className="h-full w-full scale-110 object-cover"
        />
      </span>
    </Tooltip>
  );
}

/** 通用助手品牌小图标（下拉选项 / 表单里使用，尺寸由调用方指定） */
export function AssistantIcon({
  size = 20,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <img
      src={claudeAvatarUrl}
      alt=""
      width={size}
      height={size}
      draggable={false}
      className={cn("rounded-lg object-cover", className)}
    />
  );
}
