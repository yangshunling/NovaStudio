// ============================================================================
// 工作流触发器
// ============================================================================

/**
 * 定时方式：
 * - daily    每天固定时刻
 * - weekly   每周选定的星期固定时刻
 * - interval 每隔 N 分钟
 *
 * 规则刻意不引入 cron：配置项少、出错了也容易解释。
 * time 为本地时间，格式 HH:mm；weekdays 0=周日 … 6=周六。
 */
export type WorkflowTriggerSchedule =
  | { kind: "daily"; time: string }
  | { kind: "weekly"; time: string; weekdays: number[] }
  | { kind: "interval"; minutes: number };

/** 触发器：可在「触发器」页面统一创建，再绑定到任意多个工作流 */
export interface WorkflowTrigger {
  id: string;
  title: string;
  description: string;
  schedule: WorkflowTriggerSchedule;
  enabled: boolean;
  /** 上次触发时间；从未触发为 null */
  lastFiredAt: number | null;
  /** 下次触发时间；停用时为 null */
  nextFireAt: number | null;
  /** 最近一次启动失败的原因；成功启动后清空 */
  lastError: string | null;
  createdAt: number;
  updatedAt: number;
}

/** 可编辑字段；新建与更新共用 */
export interface WorkflowTriggerDraft {
  title: string;
  description: string;
  schedule: WorkflowTriggerSchedule;
  enabled: boolean;
}

/** 触发器与工作流的绑定关系（多对多） */
export interface WorkflowTriggerBinding {
  triggerId: string;
  workflowId: string;
}
