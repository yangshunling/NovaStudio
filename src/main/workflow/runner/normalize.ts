/**
 * 运行常量与输入归一化
 *
 * 从 runner 中拆出：运行输入 / 实例标识的落库上限与默认值生成，
 * 以及节点并发上限常量。纯函数，不依赖运行状态。
 */

import type { WorkflowRunSource } from "../../../shared/types";
import { t } from "../../i18n";

/** 单次运行输入的落库上限：防止把整篇文档塞进运行记录 */
export const RUN_INPUT_LIMIT = 20_000;
/** 运行实例标识上限 */
export const RUN_LABEL_LIMIT = 120;

/** 同一工作流内并行执行的节点数上限。每个节点都是一个独立的 Agent 进程。 */
export const MAX_PARALLEL_NODES = 3;

/**
 * 运行实例标识。
 *
 * 用户没填时按来源与时间生成，保证运行列表里至少能区分「哪一次」。
 * 显式传入的标识也要截断，避免被超长文本撑坏列表。
 */
export function normalizeRunLabel(
  label: string | undefined,
  source: WorkflowRunSource,
): string {
  const trimmed = label?.trim();
  if (trimmed) return trimmed.slice(0, RUN_LABEL_LIMIT);
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  const prefix =
    source === "trigger"
      ? t("workflows.runner.labelTrigger")
      : t("workflows.runner.labelManual");
  return `${prefix} · ${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
    now.getHours(),
  )}:${pad(now.getMinutes())}`;
}

/** 运行输入：空串等价于没有输入，避免提示词里出现空段落 */
export function normalizeRunInput(input: string | undefined): string | null {
  const trimmed = input?.trim();
  return trimmed ? trimmed.slice(0, RUN_INPUT_LIMIT) : null;
}
