/**
 * 工作流运行 / 节点状态的统一展示配置
 *
 * 运行详情与运行记录共用这一份，
 * 避免同一种状态在不同页面出现不同文案或颜色。
 */

import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Loader2,
  MinusCircle,
  PauseCircle,
  SkipForward,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import type { WorkflowNodeRunStatus, WorkflowRunStatus } from "@shared/types";
import type { TranslationKey } from "@shared/i18n";

interface WorkflowStatusMeta {
  labelKey: TranslationKey;
  /** 语义色类名（文字 / 图标） */
  className: string;
  icon: LucideIcon;
}

export const RUN_STATUS: Record<WorkflowRunStatus, WorkflowStatusMeta> = {
   running: {
    labelKey: "workflows.status.run.running",
    className: "text-accent",
    icon: Loader2,
  },
  awaiting_approval: {
    labelKey: "workflows.status.run.awaiting_approval",
    className: "text-accent",
    icon: PauseCircle,
  },
  succeeded: {
    labelKey: "workflows.status.run.succeeded",
    className: "text-success",
    icon: CheckCircle2,
  },
  failed: {
    labelKey: "workflows.status.run.failed",
    className: "text-error",
    icon: XCircle,
  },
  canceled: {
    labelKey: "workflows.status.run.canceled",
    className: "text-text-muted",
    icon: MinusCircle,
  },
  interrupted: {
    labelKey: "workflows.status.run.interrupted",
    className: "text-error",
    icon: AlertTriangle,
  },
};

export const NODE_STATUS: Record<WorkflowNodeRunStatus, WorkflowStatusMeta> = {
  pending: {
    labelKey: "workflows.status.node.pending",
    className: "text-text-muted",
    icon: Circle,
  },
  running: {
    labelKey: "workflows.status.node.running",
    className: "text-accent",
    icon: Loader2,
  },
   awaiting_approval: {
    labelKey: "workflows.status.node.awaiting_approval",
    className: "text-accent",
    icon: PauseCircle,
  },
  retrying: {
    labelKey: "workflows.status.node.retrying",
    className: "text-accent",
    icon: Loader2,
  },
  succeeded: {
    labelKey: "workflows.status.node.succeeded",
    className: "text-success",
    icon: CheckCircle2,
  },
  failed: {
    labelKey: "workflows.status.node.failed",
    className: "text-error",
    icon: XCircle,
  },
  skipped: {
    labelKey: "workflows.status.node.skipped",
    className: "text-text-muted",
    icon: SkipForward,
  },
  canceled: {
    labelKey: "workflows.status.node.canceled",
    className: "text-text-muted",
    icon: MinusCircle,
  },
};

export const ACTIVE_RUN_STATUSES = new Set<WorkflowRunStatus>([
  "running",
  "awaiting_approval",
]);
