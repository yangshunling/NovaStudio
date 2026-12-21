/**
 * 生成周报弹窗
 *
 * 左侧配置周期与口径，右侧流式预览。生成走主进程的一次性文本生成，
 * 不创建会话、不写历史；关闭弹窗会取消正在进行的生成。
 *
 * 配置默认值只在这个弹窗里维护，不落库：周报是偶发动作，
 * 记住上次的选择反而会让「本周」这个默认语义变得不可预期。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Download, Sparkles, Square } from "lucide-react";
import type { TodoItem } from "@shared/types";
import {
  DEFAULT_REPORT_OPTIONS,
  collectReportBundle,
  formatMonthDay,
  formatYmd,
  resolveReportRange,
  type ReportPeriod,
  type ReportStyle,
  type WeeklyReportOptions,
} from "@shared/report";
import { ipc } from "../../lib/ipc";
import { copyText } from "../../lib/clipboard";
import { useIpcSubscription } from "../../hooks/useIpcSubscription";
import { toMessage } from "../../lib/utils";
import { toast } from "../../stores/toast";
import { Button } from "../ui/Button";
import { Dialog, DialogActions } from "../ui/Dialog";
import { EmptyState, ErrorState } from "../ui/EmptyState";
import { Field, TextInput, FORM_INPUT_CLASS } from "../ui/Field";
import { CARD_BASE } from "../asset/AssetUi";
import { MarkdownRenderer } from "../ui/MarkdownRenderer";
import { OptionChips } from "../ui/OptionChips";
import { Select } from "../ui/Select";
import { Spinner } from "../ui/Spinner";
import { fromDateInputValue, toDateInputValue } from "./todoUtils";
import { useT } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
import type { TranslationKey } from "@shared/i18n";

const PERIOD_OPTIONS: { value: ReportPeriod; labelKey: TranslationKey }[] = [
  { value: "this-week", labelKey: "todos.report.period.thisWeek" },
  { value: "last-week", labelKey: "todos.report.period.lastWeek" },
  { value: "last-7", labelKey: "todos.report.period.last7" },
  { value: "custom", labelKey: "todos.report.period.custom" },
];

const STYLE_OPTIONS: { id: ReportStyle; labelKey: TranslationKey }[] = [
  { id: "concise", labelKey: "todos.report.style.concise" },
  { id: "formal", labelKey: "todos.report.style.formal" },
  { id: "executive", labelKey: "todos.report.style.executive" },
];

type Status = "idle" | "running" | "done" | "error";

/** 预览面板最小高度 */
const PREVIEW_MIN_HEIGHT_CLASS = "min-h-[360px]";

/** 单次生成的请求标识：只用于把流式片段路由回本弹窗 */
function newRequestId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

interface WeeklyReportDialogProps {
  open: boolean;
  onClose: () => void;
  todos: TodoItem[];
}

export function WeeklyReportDialog({
  open,
  onClose,
  todos,
}: WeeklyReportDialogProps) {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const [period, setPeriod] = useState<ReportPeriod>("this-week");
  const [customStart, setCustomStart] = useState<number | null>(null);
  const [customEnd, setCustomEnd] = useState<number | null>(null);
  const [options, setOptions] = useState<WeeklyReportOptions>(
    DEFAULT_REPORT_OPTIONS,
  );

  const [status, setStatus] = useState<Status>("idle");
  const [markdown, setMarkdown] = useState("");
  const [error, setError] = useState("");
  const [elapsed, setElapsed] = useState(0);

  const startedAtRef = useRef<number | null>(null);
  const activeRequestRef = useRef<string | null>(null);
  const abortedRef = useRef(false);

  /*
   * 「本周」依赖当天日期。弹窗可能挂载很久，每次打开时刷新一次基准时间，
   * 避免跨天后仍按旧的周一算周期。
   */
  const [openAt, setOpenAt] = useState(() => Date.now());

  const running = status === "running";

  const range = useMemo(
    () => resolveReportRange(period, customStart, customEnd, openAt),
    [period, customStart, customEnd, openAt],
  );

  /** 当前配置下实际会进入周报的素材 */
  const bundle = useMemo(
    () => collectReportBundle(todos, range, options),
    [todos, range, options],
  );

  /* 每次打开都从干净状态开始，但保留上一次的配置习惯 */
  useEffect(() => {
    if (!open) return;
    setStatus("idle");
    setMarkdown("");
    setError("");
    setElapsed(0);
    setOpenAt(Date.now());
    startedAtRef.current = null;
  }, [open]);

  /*
   * 周期 / 口径 / 素材变化后，旧结果不再代表当前请求：
   * - 运行中先取消旧生成，避免结果回来覆盖新周期；
   * - 非运行中清空预览，复制 / 导出随之禁用。
   * 不依赖 stop 函数本身（它每次渲染都会换引用），直接操作请求句柄。
   */
  useEffect(() => {
    if (!open) return;
    const activeRequest = activeRequestRef.current;
    if (activeRequest) {
      activeRequestRef.current = null;
      abortedRef.current = true;
      void ipc.abortWeeklyReport(activeRequest).catch(() => {
        // 主进程会按超时自行收尾
      });
    }
    setStatus("idle");
    setMarkdown("");
    setError("");
    setElapsed(0);
    startedAtRef.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, range.start, range.end, options, todos]);

  /* 组件卸载（切走侧栏页面）时取消仍在进行的生成，避免白跑模型调用 */
  useEffect(
    () => () => {
      const requestId = activeRequestRef.current;
      if (!requestId) return;
      activeRequestRef.current = null;
      void ipc.abortWeeklyReport(requestId).catch(() => {
        // 主进程会按超时自行收尾
      });
    },
    [],
  );

  /* 流式片段：只接收本弹窗发起的那一次生成 */
  useIpcSubscription("report:chunk", ({ requestId, chunk }) => {
    if (requestId !== activeRequestRef.current) return;
    setMarkdown((prev) => prev + chunk);
  });

  /* 生成中的计时，给「还要等多久」一个可感知的参照 */
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      const started = startedAtRef.current;
      if (started) setElapsed(Math.floor((Date.now() - started) / 1000));
    }, 500);
    return () => clearInterval(timer);
  }, [running]);

  const patchOptions = (next: Partial<WeeklyReportOptions>) => {
    setOptions((prev) => ({ ...prev, ...next }));
  };

  const stop = async () => {
    const requestId = activeRequestRef.current;
    if (!requestId) return;
    /*
     * 先摘掉句柄再发取消：主进程杀掉子进程前可能还有片段在路上，
     * 句柄为空后这些片段会被忽略，不会把已清空的预览重新填满。
     */
    activeRequestRef.current = null;
    abortedRef.current = true;
    // 半份周报没有导出价值，停止时直接清空，避免误复制
    setMarkdown("");
    setStatus("idle");
    try {
      await ipc.abortWeeklyReport(requestId);
    } catch {
      // 取消失败不阻塞关闭：主进程会按超时自行收尾
    }
  };

  const requestClose = () => {
    if (running) void stop();
    onClose();
  };

  const generate = async () => {
    if (running) return;
    setError("");

    if (bundle.entries.length === 0) {
      // 不能保留上一周期的结果：复制 / 导出必须不可用
      setMarkdown("");
      setError(t("todos.report.emptyMessage"));
      setStatus("error");
      return;
    }

    const requestId = newRequestId();
    activeRequestRef.current = requestId;
    abortedRef.current = false;
    startedAtRef.current = Date.now();
    setMarkdown("");
    setStatus("running");
    setElapsed(0);

    try {
      const result = await ipc.generateWeeklyReport(
        requestId,
        range.start,
        range.end,
        options,
      );
      // 已经停止，或用户重开后发起了新的一次生成：旧结果直接丢弃
      if (abortedRef.current || activeRequestRef.current !== requestId) return;
      if (result.ok) {
        setMarkdown(result.markdown);
        setStatus("done");
      } else {
        setError(result.error);
        setStatus("error");
      }
    } catch (err) {
      if (!abortedRef.current) {
        setError(toMessage(err));
        setStatus("error");
      }
    } finally {
      // 只清理本次请求；用户已发起新一轮时不能把新请求的句柄清掉
      if (activeRequestRef.current === requestId) {
        activeRequestRef.current = null;
        if (abortedRef.current) {
          abortedRef.current = false;
          setStatus("idle");
        }
      }
    }
  };

  const copy = async () => {
    const ok = await copyText(markdown);
    if (ok) toast.success(t("todos.report.copied"));
    else toast.error(t("todos.report.copyFailed"));
  };

  const exportMarkdown = async () => {
    try {
      const path = await ipc.exportReport(
        markdown,
        t("todos.report.fileName", {
          start: formatYmd(range.start),
          end: formatYmd(range.end - 1),
        }),
      );
      if (path) toast.success(t("todos.report.exported"));
    } catch (err) {
      toast.error(toMessage(err));
    }
  };

  const contentSelection = [
    ...(options.includeDone ? ["done"] : []),
    ...(options.includePending ? ["pending"] : []),
    ...(options.includeUndated ? ["undated"] : []),
  ];

  const toggleContent = (id: string | number) => {
    if (id === "done") patchOptions({ includeDone: !options.includeDone });
    if (id === "pending") {
      patchOptions({
        includePending: !options.includePending,
        // 没有未完成项时，「无日期」没有意义，一并收起
        includeUndated: options.includePending
          ? false
          : options.includeUndated,
      });
    }
    if (id === "undated") {
      patchOptions({ includeUndated: !options.includeUndated });
    }
  };

  const rangeLabel = `${formatMonthDay(range.start, locale)} - ${formatMonthDay(
    range.end - 1,
    locale,
  )}`;

  const preview = (() => {
    if (markdown) {
      return (
        <MarkdownRenderer content={markdown} streaming={running} />
      );
    }
    if (running) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-2 text-text-muted">
          <div className="flex items-center gap-2 ui-type-body">
            <Spinner className="h-4 w-4" />
            {t("todos.report.generating", { seconds: elapsed })}
          </div>
          <p className="ui-type-sub">
            {t("todos.report.gathered", {
              count: bundle.entries.length,
            })}
          </p>
        </div>
      );
    }
    if (error) {
      return (
        <ErrorState
          size="compact"
          title={t("todos.report.noContent")}
          message={error}
        />
      );
    }
    return (
      <EmptyState
        size="compact"
        icon={<Sparkles />}
        title={t("todos.report.notGenerated")}
        description={t("todos.report.notGeneratedDesc", {
          range: rangeLabel,
          count: bundle.entries.length,
        })}
      />
    );
  })();

  return (
    <Dialog
      open={open}
      onClose={requestClose}
      requestClose={requestClose}
      title={t("todos.report.title")}
      width="xl"
      description={t("todos.report.description")}
    >
      <div className="grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* 左侧：配置 */}
        <div
          className={`space-y-4 ${running ? "pointer-events-none opacity-60" : ""}`}
          aria-busy={running}
        >
          <Field label={t("todos.report.periodLabel")}>
            <Select
              value={period}
              onChange={(value) => setPeriod(value as ReportPeriod)}
              className={FORM_INPUT_CLASS}
              options={PERIOD_OPTIONS.map((option) => ({
                value: option.value,
                label: t(option.labelKey),
              }))}
              disabled={running}
              aria-label={t("todos.report.periodAria")}
            />
            {period === "custom" && (
              <div className="mt-2 flex items-center gap-2">
                <TextInput
                  type="date"
                  aria-label={t("todos.report.startDateAria")}
                  className="min-w-0"
                  value={toDateInputValue(customStart ?? range.start)}
                  onChange={(event) =>
                    setCustomStart(fromDateInputValue(event.target.value))
                  }
                />
                <span className="text-text-muted">
                  {t("todos.report.rangeSep")}
                </span>
                <TextInput
                  type="date"
                  aria-label={t("todos.report.endDateAria")}
                  className="min-w-0"
                  value={toDateInputValue(customEnd ?? range.end - 1)}
                  onChange={(event) =>
                    setCustomEnd(fromDateInputValue(event.target.value))
                  }
                />
              </div>
            )}
            <p className="mt-1.5 ui-type-note text-text-muted">
              {t("todos.report.rangeSummary", {
                range: rangeLabel,
                done: bundle.done.length,
                pending: bundle.pending.length,
              })}
            </p>
          </Field>

          <Field label={t("todos.report.styleLabel")}>
            <OptionChips
              mode="single"
              items={STYLE_OPTIONS.map((option) => ({
                id: option.id,
                label: t(option.labelKey),
              }))}
              selected={options.style}
              onSelect={(id) => patchOptions({ style: id as ReportStyle })}
            />
          </Field>

          <Field label={t("todos.report.includeLabel")}>
            <OptionChips
              mode="multi"
              size="md"
              items={[
                { id: "done", label: t("todos.report.include.done") },
                { id: "pending", label: t("todos.report.include.pending") },
                {
                  id: "undated",
                  label: t("todos.report.include.undated"),
                  disabled: !options.includePending,
                },
              ]}
              selected={contentSelection}
              onToggle={toggleContent}
            />
          </Field>

        </div>

        {/* 右侧：预览 */}
        <div className={`flex ${PREVIEW_MIN_HEIGHT_CLASS} flex-col overflow-hidden ${CARD_BASE}`}>
          <div className="flex h-9 shrink-0 items-center justify-between border-b border-border px-3">
            <span className="ui-type-note font-medium text-text-secondary">
              {t("todos.report.preview")}
              {running && (
                <span className="ml-2 tabular-nums text-text-muted">
                  {elapsed}s
                </span>
              )}
            </span>
            {running && (
              <Button
                variant="ghost"
                size="xs"
                icon={<Square className="h-3 w-3" />}
                onClick={() => void stop()}
              >
                {t("todos.report.stop")}
              </Button>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {error && markdown && (
              <p
                role="alert"
                className="mb-3 rounded-lg border border-error/30 bg-error-bg px-3 py-2 ui-type-note text-error"
              >
                {error}
              </p>
            )}
            {preview}
          </div>
        </div>
      </div>

      <DialogActions className="justify-between">
        <span className="ui-type-note text-text-muted">
          {running
                       ? t("todos.report.closeWarnsCancel")
            : markdown
              ? t("todos.report.draftNotice")
              : ""}
        </span>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            icon={<Copy className="h-4 w-4" />}
            disabled={!markdown || running}
            onClick={() => void copy()}
          >
            {t("todos.report.copy")}
          </Button>
          <Button
            variant="ghost"
            icon={<Download className="h-4 w-4" />}
            disabled={!markdown || running}
            onClick={() => void exportMarkdown()}
          >
            {t("todos.report.export")}
          </Button>
          <Button
            variant="primary"
            size="md"
            loading={running}
            icon={<Sparkles className="h-4 w-4" />}
            onClick={() => void generate()}
          >
            {markdown
              ? t("todos.report.regenerate")
              : error
                ? t("common.retry")
                : t("todos.report.generate")}
          </Button>
        </div>
      </DialogActions>
    </Dialog>
  );
}
