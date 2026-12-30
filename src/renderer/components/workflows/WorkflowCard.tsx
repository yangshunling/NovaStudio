/**
 * 工作流卡片
 *
 * 展示工作流规模、最近 / 活跃运行状态，并提供运行、历史、触发器与更多菜单入口。
 */

import type React from "react";
import {
  Clock,
  GitBranch,
  History,
  MoreHorizontal,
  Play,
  Users,
  Workflow as WorkflowIcon,
  Zap,
} from "lucide-react";
import type { Workflow, WorkflowRun } from "@shared/types";
import { useT } from "../../i18n";
import { timeAgo } from "../../lib/utils";
import { RUN_STATUS } from "../../lib/workflow/status";
import { Button } from "../ui/Button";
import { IconAction } from "../ui/IconAction";
import { Spinner } from "../ui/Spinner";
import { Tooltip } from "../ui/Tooltip";
import {
  cardIconTile,
  CARD_DESCRIPTION,
  CARD_FOOTER,
  CARD_SHELL,
  CARD_TITLE,
} from "../ui/cardStyles";

export function WorkflowCard({
  workflow,
  triggerCount,
  latestRun,
  activeRuns,
  onOpen,
  onContextMenu,
  onRun,
  onTriggers,
  onHistory,
  onMore,
}: {
  workflow: Workflow;
  triggerCount: number;
  /** 最近一次运行（含已结束的） */
  latestRun: WorkflowRun | null;
  /** 正在执行的实例；同一套工作流可能同时有多条 */
  activeRuns: WorkflowRun[];
  onOpen: () => void;
  onContextMenu: (event: React.MouseEvent) => void;
  onRun: () => void;
  onTriggers: () => void;
  onHistory: () => void;
  onMore: (anchor: HTMLElement) => void;
}) {
  const t = useT();
  const nodeCount = workflow.graph.nodes.length;
  const employeeIds = new Set(
    workflow.graph.nodes
      .filter((node) => node.type === "employee" && node.config.employeeId)
      .map((node) => node.config.employeeId),
  );
  const activeCount = activeRuns.length;
  const awaitingCount = activeRuns.filter(
    (run) => run.status === "awaiting_approval",
  ).length;
  // 有活跃实例时优先展示其中一条的状态，避免“运行中 2 条，却显示上次已成功”
  const displayRun = activeRuns[0] ?? latestRun;
  const runMeta = displayRun ? RUN_STATUS[displayRun.status] : null;
  const RunIcon = runMeta?.icon;

  // 标题下方一行状态：活跃实例 > 最近一次运行 > 尚未运行
  const statusLine = (() => {
    if (activeCount > 0 && runMeta && RunIcon) {
      const spinning = displayRun?.status === "running";
      return (
        <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full bg-accent-soft px-2 py-0.5 ui-type-sub text-accent ring-1 ring-inset ring-accent/15">
          {spinning ? (
            <Spinner className="h-3 w-3 shrink-0" />
          ) : (
            <RunIcon className="h-3 w-3 shrink-0" />
          )}
          <span className="truncate">
            {awaitingCount > 0
              ? t("workflows.list.activeFooterWithAwaiting", {
                  active: activeCount,
                  awaiting: awaitingCount,
                })
              : t("workflows.list.activeFooter", { active: activeCount })}
          </span>
        </span>
      );
    }
    if (latestRun && runMeta && RunIcon) {
      return (
        <span className="inline-flex min-w-0 items-center gap-1.5 ui-type-sub">
          <RunIcon className={`h-3 w-3 shrink-0 ${runMeta.className}`} />
          <span className={`shrink-0 ${runMeta.className}`}>
            {t(runMeta.labelKey)}
          </span>
          <span aria-hidden className="shrink-0 text-text-faint">
            ·
          </span>
          <span className="truncate text-text-muted">
            {t("workflows.list.latestRun", {
              time: timeAgo(latestRun.createdAt),
            })}
          </span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 ui-type-sub text-text-muted">
        <Clock className="h-3 w-3 shrink-0 text-text-faint" />
        {t("workflows.list.neverRun")}
      </span>
    );
  })();

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onContextMenu={onContextMenu}
      onKeyDown={(event) => {
        // 只响应卡片本身，不拦截内部操作按钮的键盘事件
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      className={`${CARD_SHELL} cursor-pointer border-l-2 border-l-accent/50 outline-none ui-focus-ring`}
    >
      {/* 头部：图标块 + 标题与运行状态 + 快捷运行 */}
      <div className="relative flex min-w-0 items-start gap-3">
        <span className={cardIconTile("accent")}>
          <WorkflowIcon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1 overflow-hidden">
          <h3 className={CARD_TITLE}>{workflow.name}</h3>
          <div className="mt-1 flex min-w-0">{statusLine}</div>
        </div>
        <span
          className="shrink-0"
          onClick={(event) => event.stopPropagation()}
        >
          <Button
            size="xs"
            className="border-accent/30 text-accent hover:border-accent/60 hover:bg-accent-soft hover:text-accent"
            icon={<Play className="h-3.5 w-3.5" />}
            onClick={onRun}
          >
            {t("workflows.list.menuRun")}
          </Button>
        </span>
      </div>

      {/* 说明固定两行高度，同一行卡片的底栏保持对齐 */}
      <p className={`relative mt-2.5 min-h-[3.1em] ${CARD_DESCRIPTION}`}>
        {workflow.description || t("workflows.list.noDescription")}
      </p>

      {/* 底部：规模元信息在左，快捷操作在右（与其它资产卡片同一底栏语言） */}
      <div
        className={`relative ${CARD_FOOTER}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <Tooltip content={t("workflows.list.nodeCount", { count: nodeCount })}>
            <span
              tabIndex={0}
              aria-label={t("workflows.list.nodeCount", { count: nodeCount })}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap"
            >
              <GitBranch className="h-3 w-3 shrink-0 text-text-faint" />
              <span className="tabular-nums">{nodeCount}</span>
            </span>
          </Tooltip>
          <Tooltip
            content={t("workflows.list.employeeCount", {
              count: employeeIds.size,
            })}
          >
            <span
              tabIndex={0}
              aria-label={t("workflows.list.employeeCount", {
                count: employeeIds.size,
              })}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap"
            >
              <Users className="h-3 w-3 shrink-0 text-text-faint" />
              <span className="tabular-nums">{employeeIds.size}</span>
            </span>
          </Tooltip>
          {triggerCount > 0 && (
            <Tooltip
              content={t("workflows.list.triggerCount", { count: triggerCount })}
            >
              <span
                tabIndex={0}
                aria-label={t("workflows.list.triggerCount", {
                  count: triggerCount,
                })}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-accent"
              >
                <Zap className="h-3 w-3 shrink-0" />
                <span className="tabular-nums">{triggerCount}</span>
              </span>
            </Tooltip>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <IconAction
            icon={<History className="h-3.5 w-3.5" />}
            label={t("workflows.list.menuHistory")}
            tone="muted"
            onClick={onHistory}
          />
          <IconAction
            icon={<Zap className="h-3.5 w-3.5" />}
            label={t("workflows.list.menuTriggers")}
            tone="muted"
            onClick={onTriggers}
          />
          <IconAction
            icon={<MoreHorizontal className="h-4 w-4" />}
            label={t("workflows.list.menuMore")}
            tone="muted"
            aria-haspopup="menu"
            onClick={(event) => onMore(event.currentTarget)}
          />
        </div>
      </div>
    </div>
  );
}
