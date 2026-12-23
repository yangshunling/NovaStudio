/**
 * 子代理委派视图
 *
 * 把同一轮里的 Agent / Task 调用渲染成「主会话 → 多个子代理卡片」的
 * 可视化工作流：左侧主会话节点，通过折线扇出到右侧子代理卡片；
 * 每张卡片显示标题、类型 / 模型、状态、任务与结果摘要，点「详情」查看完整过程。
 *
 * 状态色语义（见 SubagentStatusPill.SUBAGENT_STATUS_TONE）：
 * 进行中=强调色、已完成=绿、已停止=红、失败=红；卡片的边框 / 图标 / 左侧色条 /
 * 分支连接线都跟随该状态着色，整体不再是一片灰。
 *
 * 连接线用一层 SVG 覆盖绘制：起点固定在主会话圆标右侧中点，经总线折向每张卡片
 * 的垂直中心；运行中的分支带流光，结束的分支转为静态线。因此无论卡片高度如何
 * 变化，分叉都始终从主会话图标正中间发出。
 *
 * 实时对话、历史回放、自动化任务详情与工作流运行详情共用。
 */

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { AlertTriangle, Bot, Check, Clock3, XCircle } from "lucide-react";
import { StatusDot } from "../ui/StatusDot";
import { Pill } from "../ui/Pill";
import type { SubagentRun } from "../../lib/subagent-runs";
import type { SubagentStatus } from "@shared/types";
import { SubagentDetailDrawer } from "./SubagentDetailDrawer";
import {
  SUBAGENT_STATUS_TONE,
  SubagentStatusPill,
  formatSubagentDuration,
} from "./SubagentStatusPill";
import { useT } from "../../i18n";

/** 连接线几何：主会话栏宽 72px、圆标半径 28px → 起点在主会话圆标右缘（x=64）； */
const LINE_START_X = 72 / 2 + 28;
/** 卡片区左内边距 24px → 终点落在卡片左缘（x=96），与 pl-6 保持同步 */
const LINE_END_X = 72 + 24;
/** 折线中段的竖线（总线）位置，取起终点中点 */
const TRUNK_X = (LINE_START_X + LINE_END_X) / 2;

/** 从主会话圆标右侧中点连到子代理卡片垂直中心的折线，
 *  形如：水平出 → 转竖 → 沿总线到目标高度 → 转水平 → 进卡片 */
function branchPath(startY: number, endY: number): string {
  if (Math.abs(endY - startY) < 0.5) {
    return `M ${LINE_START_X} ${startY} H ${LINE_END_X}`;
  }
  return `M ${LINE_START_X} ${startY} H ${TRUNK_X} V ${endY} H ${LINE_END_X}`;
}

/** 流光短划的节奏：8px 光段 + 16px 间隔（总周期 24px），
 *  动画每次位移一个完整周期，保证循环无缝衔接 */
const FLOW_DASH = "8 16";

function firstLine(text: string | undefined, max = 140): string {
  if (!text) return "";
  const line = text
    .split(/\r?\n/)
    .map((item) => item.trim())
    .find(Boolean);
  if (!line) return "";
  return line.length > max ? `${line.slice(0, max)}…` : line;
}

function StatusIcon({
  status,
  className,
}: {
  status: SubagentStatus;
  className?: string;
}) {
  if (status === "completed") return <Check className={className} />;
  if (status === "failed") return <AlertTriangle className={className} />;
  if (status === "stopped") return <XCircle className={className} />;
  return <Clock3 className={className} />;
}

function SubagentCard({
  run,
  onOpenDetail,
}: {
  run: SubagentRun;
  onOpenDetail: () => void;
}) {
  const t = useT();
  const meta = [run.subagentType, run.model].filter(Boolean).join(" · ");
  const body = firstLine(run.prompt) || run.description;
  const result = firstLine(run.result, 160);
  const failed = run.status === "failed" || run.isError;
  const tone = SUBAGENT_STATUS_TONE[run.status];

  const summary = result || (body && body !== run.description ? body : "");

  return (
    <article
      className={`ui-hover-lift group relative min-w-0 flex-1 overflow-hidden rounded-xl border bg-surface px-4 py-3.5 pl-[18px] transition-colors ${tone.card}`}
    >
      {/* 左侧状态色条：一眼扫出每条子代理的运行态 */}
      <span
        aria-hidden
        className={`absolute inset-y-0 left-0 w-[3px] ${tone.bar}`}
      />

      <div className="flex items-center gap-3">
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${tone.icon}`}
        >
          <Bot className="h-4 w-4" />
        </span>
        <span
          className="min-w-0 flex-1 truncate ui-type-label font-medium text-text"
          title={run.description}
        >
          {run.description}
        </span>
        {meta && (
          <span
            className="hidden max-w-[40%] shrink-0 truncate ui-type-sub text-text-muted sm:block"
            title={meta}
          >
            {meta}
          </span>
        )}
        {run.durationMs !== undefined && (
          <span
            className={`flex shrink-0 items-center gap-1 ui-type-sub tabular-nums ${tone.fg}`}
          >
            <StatusIcon status={run.status} className="h-3 w-3" />
            {formatSubagentDuration(run.durationMs, t)}
          </span>
        )}
        <SubagentStatusPill status={run.status} className="shrink-0" />
        <button
          type="button"
          onClick={onOpenDetail}
          className={`ui-press shrink-0 rounded-md border border-transparent px-1.5 py-0.5 ui-type-sub font-medium transition-colors hover:border-current hover:bg-current/10 ${tone.fg}`}
        >
          {t("chat.subagent.detail")}
        </button>
      </div>

      {summary && (
        <div
          className={`mt-2 flex items-start gap-1.5 pl-11 ui-type-sub ${
            failed && result ? "text-error" : "text-text-secondary"
          }`}
        >
          {result &&
            (failed ? (
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
            ) : (
              <Check className="mt-0.5 h-3 w-3 shrink-0 text-success" />
            ))}
          <span className="line-clamp-2 min-w-0 break-words">{summary}</span>
        </div>
      )}
    </article>
  );
}

export function SubagentGroup({
  runs,
  sessionId,
}: {
  runs: SubagentRun[];
  /** 会话 id：详情抽屉懒加载子代理对话时使用 */
  sessionId?: string | null;
}) {
  const t = useT();
  const [selectedCallId, setSelectedCallId] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [geometry, setGeometry] = useState<{
    height: number;
    /** 每条子代理行在内容区坐标系里的垂直中心 */
    rowCenters: number[];
  } | null>(null);
  const runCount = runs.length;

  const measure = useCallback(() => {
    const content = contentRef.current;
    if (!content) return;
    const contentRect = content.getBoundingClientRect();
    const rowCenters = rowRefs.current.slice(0, runCount).map((row) => {
      if (!row) return 0;
      const rect = row.getBoundingClientRect();
      return rect.top - contentRect.top + rect.height / 2;
    });
    const height = contentRect.height;
    setGeometry((prev) => {
      if (
        prev &&
        Math.abs(prev.height - height) < 0.5 &&
        prev.rowCenters.length === rowCenters.length &&
        prev.rowCenters.every(
          (center, index) => Math.abs(center - rowCenters[index]) < 0.5,
        )
      ) {
        return prev;
      }
      return { height, rowCenters };
    });
  }, [runCount]);

  useLayoutEffect(() => {
    measure();
    const content = contentRef.current;
    if (!content || typeof ResizeObserver === "undefined") return;
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(content);
    rowRefs.current.forEach((row) => {
      if (row) observer.observe(row);
    });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [measure, runCount]);

  const selected = selectedCallId
    ? (runs.find(
        (run, index) =>
          (run.callId ?? `${run.description}-${index}`) === selectedCallId,
      ) ?? null)
    : null;

  if (runs.length === 0) return null;

  const runningCount = runs.filter((run) => run.status === "running").length;
  const anyRunning = runningCount > 0;

  return (
    <section className="w-full rounded-2xl border border-border bg-surface-2/30 p-3">
      <div className="mb-3 flex items-center gap-2">
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${
            anyRunning
              ? "bg-accent-soft text-accent"
              : "bg-surface-2 text-text-muted"
          }`}
        >
          <Bot className="h-3.5 w-3.5" />
        </span>
        <span className="ui-type-label font-medium text-text">
          {t("chat.subagent.title")}
        </span>
        {runs.length > 1 && (
          <span className="ui-type-sub text-text-muted">
            {t("chat.subagent.parallel", { count: runs.length })}
          </span>
        )}
        {anyRunning && (
          <Pill
            className="ml-auto gap-1.5 rounded-full px-2"
            toneClassName="border-accent/35 bg-accent-soft text-accent"
            icon={<StatusDot status="active" size="xs" />}
          >
            {runningCount}/{runs.length}
          </Pill>
        )}
      </div>

      <div ref={contentRef} className="relative flex items-stretch">
        {geometry && (
          (() => {
            const startY = geometry.height / 2;
            const centers = geometry.rowCenters.slice(0, runs.length);
            const singleTone =
              runs.length === 1 ? SUBAGENT_STATUS_TONE[runs[0].status] : null;
            return (
              <svg
                aria-hidden
                className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
              >
                {/* 底线层：多分支时共享主干（只画一次，避免叠加变粗），
                    分支末端按各自状态着色 */}
                {singleTone ? (
                  <path
                    d={branchPath(startY, centers[0] ?? startY)}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1}
                    className={singleTone.fg}
                    strokeOpacity={0.45}
                  />
                ) : (
                  <>
                    <path
                      d={`M ${LINE_START_X} ${startY} H ${TRUNK_X} M ${TRUNK_X} ${Math.min(
                        ...centers,
                      )} V ${Math.max(...centers)}`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1}
                      className="text-border-strong"
                      strokeOpacity={0.8}
                    />
                    {runs.map((run, index) => {
                      const rowCenter = centers[index];
                      if (rowCenter === undefined) return null;
                      return (
                        <path
                          key={run.callId ?? `${run.description}-${index}`}
                          d={`M ${TRUNK_X} ${rowCenter} H ${LINE_END_X}`}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={1}
                          strokeOpacity={0.45}
                          className={SUBAGENT_STATUS_TONE[run.status].fg}
                        />
                      );
                    })}
                  </>
                )}

                {/* 流光层：等距光段沿折线持续朝子代理方向流动，循环无缝；
                    只给仍在运行的子代理，完成 / 停止 / 失败的分支保持静态 */}
                {runs.map((run, index) => {
                  if (run.status !== "running") return null;
                  const rowCenter = centers[index];
                  if (rowCenter === undefined) return null;
                  const tone = SUBAGENT_STATUS_TONE[run.status];
                  const d = branchPath(startY, rowCenter);
                  return (
                    <g
                      key={run.callId ?? `${run.description}-${index}`}
                      className={tone.fg}
                    >
                      <path
                        d={d}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeDasharray={FLOW_DASH}
                        strokeOpacity={0.16}
                        className="ui-subagent-flow ui-subagent-flow-glow"
                      />
                      <path
                        d={d}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeDasharray={FLOW_DASH}
                        className="ui-subagent-flow"
                      />
                    </g>
                  );
                })}
              </svg>
            );
          })()
        )}

        {/* 主会话节点：圆标本身在栏内垂直居中，文案绝对定位到下方，
            这样分流线的起点始终对准圆标正中间，不会被标注文字顶偏 */}
        <div className="relative flex min-h-[76px] w-[72px] shrink-0 items-center justify-center">
          <div className="relative">
            <span
              className={`flex h-14 w-14 items-center justify-center rounded-full border bg-surface-2 ${
                anyRunning ? "border-accent/40" : "border-border"
              }`}
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-soft text-accent">
                <Bot className="h-4 w-4" />
              </span>
            </span>
            <span className="absolute left-1/2 top-full mt-1.5 -translate-x-1/2 whitespace-nowrap ui-type-sub text-text-secondary">
              {t("chat.subagent.main")}
            </span>
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2.5 pl-6">
          {runs.map((run, index) => {
            const key = run.callId ?? `${run.description}-${index}`;
            return (
              <div
                key={key}
                ref={(node) => {
                  rowRefs.current[index] = node;
                }}
                className="flex items-stretch"
              >
                <SubagentCard
                  run={run}
                  onOpenDetail={() => setSelectedCallId(key)}
                />
              </div>
            );
          })}
        </div>
      </div>

      {selected && (
        <SubagentDetailDrawer
          key={selected.callId ?? selectedCallId ?? "subagent"}
          run={selected}
          sessionId={sessionId}
          onClose={() => setSelectedCallId(null)}
        />
      )}
    </section>
  );
}
