/**
 * 运行参数与发言者标记的统一拼装
 *
 * 聊天 / Issue / 工作流节点三个入口都从 DigitalEmployee 解析运行参数：
 * 执行器 / 模型 / 推理档位跟随员工，员工未配置执行器时取默认 Agent。
 * 这里集中一处，避免新员工字段只改了部分入口导致静默降级。
 */

import { HEADLESS_PERMISSION_MODE } from "../../shared/permission";
import type { DigitalEmployee } from "../../shared/types";
import type { RunParams } from "./agent-service/types";
import { defaultAgentId } from "./default-agent";

/** 数字员工的运行时字段：AgentService覆盖项 */
export function employeeRunFields(
  employee: DigitalEmployee | null | undefined,
): Pick<RunParams, "agentId" | "model" | "effort"> {
  if (!employee) return {};
  const fields: Pick<RunParams, "agentId" | "model" | "effort"> = {
    agentId: employee.agentId?.trim() || defaultAgentId(),
  };
  const model = employee.model?.trim();
  if (model) fields.model = model;
  const effort = employee.reasoningEffort?.trim();
  if (effort) fields.effort = effort;
  return fields;
}

/** 无人值守运行（Issue / 工作流节点）：不弹授权询问，显式最高权限 */
export function headlessRunFields(): Pick<
  RunParams,
  "permissionMode" | "interactivePermissions"
> {
  return {
    permissionMode: HEADLESS_PERMISSION_MODE,
    interactivePermissions: false,
  };
}

/** 发言者上下文标记：宿主用它注明本轮处理者，不写进用户可见的历史 */
export function speakerMarker(name: string): string {
  return `【指派给：${name}】`;
}

/** 在送往 CLI 的上下文前加上发言者标记（空正文只留标记） */
export function withSpeakerMarker(prompt: string, name: string): string {
  const marker = speakerMarker(name);
  const trimmed = prompt.trim();
  return trimmed ? `${marker}${prompt}` : marker;
}
