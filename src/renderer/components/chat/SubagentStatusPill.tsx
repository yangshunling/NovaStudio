/**
 * 子代理状态胶囊与耗时格式化
 *
 * 委派卡片、详情抽屉共用同一份状态语义、文案与配色，避免多处漂移。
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

/**
 * 状态配色：进行中=强调色（沿用改造前的 accent）、已完成=绿、已停止=红、失败=红（更实一档）。
 * 全部基于皮肤语义 token（accent / success / error）派生，换肤自动跟随。
 */
export const SUBAGENT_STATUS_TONE = {
  running: {
    /** 文字色 */
    fg: "text-accent",
    /** 状态胶囊：沿用改造前的 accent 描边，不加底色 */
    pill: "border-accent/25 text-accent",
    /** 整张卡片：描边 + 极淡底色 */
    card: "border-accent/35 bg-accent/[0.04] hover:border-accent/55",
    /** 卡片图标底座 */
    icon: "border-accent/40 bg-accent-soft text-accent",
    /** 左侧状态色条 / 分支圆点 / 连接线 */
    bar: "bg-accent",
    dot: "bg-accent",
    connector: "bg-accent/45",
  },
  completed: {
    fg: "text-success",
    pill: "border-success/40 bg-success/15 text-success",
    card: "border-success/30 bg-success/[0.04] hover:border-success/50",
    icon: "border-success/35 bg-success/15 text-success",
    bar: "bg-success",
    dot: "bg-success",
    connector: "bg-success/35",
  },
  stopped: {
    fg: "text-error",
    pill: "border-error/40 bg-error/15 text-error",
    card: "border-error/30 bg-error/[0.04] hover:border-error/50",
    icon: "border-error/35 bg-error/15 text-error",
    bar: "bg-error",
    dot: "bg-error",
       connector: "bg-error/35",
  },
  failed: {
    fg: "text-error",
    pill: "border-error/50 bg-error/20 text-error",
    card: "border-error/45 bg-error/[0.07] hover:border-error/60",
    icon: "border-error/45 bg-error/20 text-error",
    bar: "bg-error",
    dot: "bg-error",
    connector: "bg-error/45",
  },
} as const satisfies Record<
  SubagentStatus,
  {
    fg: string;
    pill: string;
    card: string;
    icon: string;
    bar: string;
    dot: string;
       connector: string;
  }
>;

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
      variant="neutral"
      toneClassName={`${SUBAGENT_STATUS_TONE[status].pill} font-medium`}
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
