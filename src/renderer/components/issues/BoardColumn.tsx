/**
 * 看板列 — Issues 看板的单列容器（顶部色条 + 列头 + 计数徽章 + Issue卡片列表）
 *
 * 各列以语义色区分身份，由 data-tone 驱动（色相派生见 styles/index.css 的
 * .board-col）：pending=次要文本灰（排队）、running=强调蓝（进行）、
 * done=成功绿（完成）。列头带计数徽章与可选的「新建Issue」按钮；
 * 空列时展示 EmptyState 提示。
 */

import type { ReactNode } from "react";
import { IssueCard } from "./IssueCard";
import { EmptyState } from "../ui/EmptyState";
import { cn } from "../../lib/cn";
import type { Issue, Project } from "@shared/types";

interface ColumnProps {
  title: string;
  count: number;
  icon: ReactNode;
  /** 列身份色相：pending=灰 / running=蓝 / attention=琥珀 / done=绿 */
  tone: "pending" | "running" | "attention" | "done";
  issues: Issue[];
  projects: Project[];
  onDelete: (id: string) => void;
  onRetry: (id: string) => void;
  /** 停止执行中的Issue（仅 running 卡片会用到） */
  onStop: (id: string) => void;
  /** 指派数字员工（待指派 / 失败态标签会用到；anchor 用于定位浮层） */
  onAssign: (id: string, anchor: HTMLElement) => void;
  /** 编辑待指派 Issue */
  onEdit: (issue: Issue) => void;
  onViewDetail: (issue: Issue) => void;
  emptyHint: string;
  /** issueId → 正在提交的操作；用于禁用按钮与显示进行中 */
  pendingByIssue?: Record<string, "retry" | "stop" | "delete">;
  /** 正在播放删除退场动画的 Issue（卡片淡出收拢，动画结束后才真正删除） */
  leavingIds?: ReadonlySet<string>;
  /** 删除退场动画结束 */
  onLeaveEnd: (id: string) => void;
  /** 列表分页 / 加载更多等列尾操作 */
  footer?: ReactNode;
}

export function BoardColumn({
  title, count, icon, tone, issues, projects,
  onDelete, onRetry, onStop, onAssign, onEdit, onViewDetail, emptyHint, pendingByIssue, leavingIds, onLeaveEnd, footer,
}: ColumnProps) {
  return (
    <div
      className="board-col flex h-full min-w-[264px] flex-1 basis-0 flex-col overflow-hidden rounded-xl border border-border bg-surface-2/40"
      data-tone={tone}
    >
      {/* 列身份：顶部 2px 语义色，其余保持中性 */}
      <div className="board-col-rail h-0.5 w-full shrink-0" />

      {/* 列头 */}
      <div className="board-col-head flex h-10 shrink-0 items-center justify-between border-b border-border bg-surface-2/30 px-3">
        <div className="board-col-accent flex min-w-0 items-center gap-2">
          {icon}
          <span className="truncate ui-type-body font-medium">{title}</span>
        </div>
        <span className="board-col-badge inline-flex min-w-5 shrink-0 items-center justify-center rounded-full border border-border/70 bg-surface-2/70 px-1.5 py-px ui-type-sub font-medium tabular-nums">
          {count}
        </span>
      </div>

      {/* 列正文 */}
      <div className="board-col-body min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5">
        {issues.length === 0 && (
          <EmptyState size="compact" icon={icon} title={emptyHint} />
        )}
        {issues.map((issue) => {
          const leaving = leavingIds?.has(issue.id) ?? false;
          return (
            /* 退场容器：卡片淡出的同时行高收拢到 0，下方卡片随 grid 过渡平滑上移 */
            <div
              key={issue.id}
              className={cn(
                "grid transition-[grid-template-rows,opacity,margin-bottom] duration-[var(--c-motion-fast)]",
                leaving
                  ? "pointer-events-none mb-0 grid-rows-[0fr] opacity-0 ease-exit"
                  : "grid-rows-[1fr] opacity-100 ease-enter",
              )}
              onTransitionEnd={(event) => {
                if (
                  leaving &&
                  event.target === event.currentTarget &&
                  event.propertyName === "grid-template-rows"
                ) {
                  onLeaveEnd(issue.id);
                }
              }}
            >
              {/* 仅在退场时裁切溢出、收起阴影，普通态不裁剪卡片 hover 上浮与投影 */}
              <div className={cn("min-h-0", leaving && "overflow-hidden")}>
                <IssueCard
                  issue={issue}
                  project={projects.find((p) => p.id === issue.projectId)}
                  onDelete={() => onDelete(issue.id)}
                  onRetry={() => onRetry(issue.id)}
                  onStop={() => onStop(issue.id)}
                  onAssign={(anchor) => onAssign(issue.id, anchor)}
                  onEdit={() => onEdit(issue)}
                  onViewDetail={() => onViewDetail(issue)}
                  pending={pendingByIssue?.[issue.id] ?? null}
                />
              </div>
            </div>
          );
        })}
        {footer}
      </div>
    </div>
  );
}
