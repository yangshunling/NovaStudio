/**
 * 运行常量与输入归一化
 *
 * 从 runner 中拆出：运行输入 / 实例标识的落库上限与默认值生成，
 * 以及节点并发上限常量。纯函数，不依赖运行状态。
 */

import type { WorkflowRunSource } from "../../../shared/types";
import { t } from "../../i18n";

/** 单次运行输入的落库上限：防止把整篇文档塞进运行记录 */
const RUN_INPUT_LIMIT = 20_000;
/** 运行实例标识上限 */
const RUN_LABEL_LIMIT = 120;

/** 同一工作流内并行执行的节点数上限。每个节点都是一个独立的 Agent 进程。 */
export const MAX_PARALLEL_NODES = 3;

export interface NormalizedRunLabel {
  /** 运行列表展示用的实例标识 */
  label: string;
  /** 追加「重跑」后缀之前的基础标识；下次重跑直接复用，不再解析展示文案 */
  labelBase: string | null;
}

/**
 * 运行实例标识。
 *
 * 用户没填时按来源与时间生成，保证运行列表里至少能区分「哪一次」。
 * 显式传入的标识也要截断，避免被超长文本撑坏列表。
 * 重跑时按源运行的基础标识生成「基础标识（重跑 HH:mm）」，避免无限叠加。
 */
export function normalizeRunLabel(
  label: string | undefined,
  source: WorkflowRunSource,
  rerun?: { baseLabel: string | null; now?: Date },
): NormalizedRunLabel {
  const trimmed = label?.trim();
  if (trimmed) {
    const value = trimmed.slice(0, RUN_LABEL_LIMIT);
    return { label: value, labelBase: value };
  }
  const now = rerun?.now ?? new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  if (rerun) {
    const base = rerun.baseLabel?.trim().slice(0, RUN_LABEL_LIMIT) ?? "";
    const stamp = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const generated = base
      ? t("workflows.history.rerunWithBase", { base, stamp })
      : t("workflows.history.rerunLabel", { stamp });
    return {
      label: generated.slice(0, RUN_LABEL_LIMIT),
      labelBase: base || null,
    };
  }
  const prefix =
    source === "trigger"
      ? t("workflows.runner.labelTrigger")
      : t("workflows.runner.labelManual");
  const generated = `${prefix} · ${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
    now.getHours(),
  )}:${pad(now.getMinutes())}`;
  return { label: generated, labelBase: generated };
}

/** 运行输入：空串等价于没有输入，避免提示词里出现空段落 */
export function normalizeRunInput(input: string | undefined): string | null {
  const trimmed = input?.trim();
  return trimmed ? trimmed.slice(0, RUN_INPUT_LIMIT) : null;
}
