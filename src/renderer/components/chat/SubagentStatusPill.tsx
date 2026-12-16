/**
 * 子代理状态胶囊与耗时格式化
 *
 * 委派卡片、详情抽屉共用同一份状态语义与文案，避免两处漂移。
 */

import { AlertTriangle, Check, CircleStop } from "lucide-react";
import type { SubagentStatus } from "@shared/types";
import { Pill } from "../ui/Pill";
import { Spinner } from "../ui/Spinner";
import { useT, type TFunction } from "../../i18n";

const STATUS_KEYS = {
  running: "chat.subagent.status.running",
  completed: "chat.subagent.status.completed",
  stopped: "chat.subagent.status.stopped",
  failed: "chat.subagent.status.failed",
} as const;

const STATUS_VARIANT = {
  running: "accent",
  completed: "success",
  stopped: "neutral",
  failed: "error",
} as const;

export function SubagentStatusPill({
  status,
  className = "",
}: {
  status: SubagentStatus;
  className?: string;
}) {
  const t = useT();
  const icon =
    status === "running" ? (
      <Spinner className="h-3 w-3" />
    ) : status === "completed" ? (
      <Check className="h-3 w-3" />
    ) : status === "failed" ? (
      <AlertTriangle className="h-3 w-3" />
    ) : (
      <CircleStop className="h-3 w-3" />
    );
  return (
    <Pill
      icon={icon}
      variant={STATUS_VARIANT[status]}
      maxWidth="max-w-none"
      className={className}
    >
      {t(STATUS_KEYS[status])}
    </Pill>
  );
}

/** 毫秒耗时 → 本地化短文案（11 秒 / 1 分 20 秒） */
export function formatSubagentDuration(ms: number, t: TFunction): string {
  const total = Math.max(0, Math.round(ms / 1000));
  if (total < 60) return t("chat.subagent.seconds", { count: total });
  return t("chat.subagent.minutes", {
    minutes: Math.floor(total / 60),
    seconds: total % 60,
  });
}
