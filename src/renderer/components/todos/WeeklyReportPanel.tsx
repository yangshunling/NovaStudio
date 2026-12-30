/**
 * 生成周报侧栏
 *
 * 与待办列表并排展示：左侧配置时间范围与文风，右侧预览生成结果。
 * 生成走主进程的一次性文本生成，不创建会话、不写聊天历史；
 * 关闭面板或卸载组件会取消正在进行的生成。
 *
 * 配置默认值只在这个面板里维护，不落库：周报是偶发动作，
 * 记住上次的选择反而会让「本周」这个默认语义变得不可预期。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  FileText,
  Sparkles,
  Square,
} from "lucide-react";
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
import { usePersistentState } from "../../hooks/usePersistentState";
import { KEY_WEEKLY_REPORT_FORMAT } from "../../storage";
import { toMessage } from "../../lib/utils";
import { toast } from "../../stores/toast";
import { Button } from "../ui/Button";
import { CloseButton } from "../ui/CloseButton";
import { EmptyState, ErrorState } from "../ui/EmptyState";
import { TextArea, TextInput } from "../ui/Field";
import { MarkdownRenderer } from "../ui/MarkdownRenderer";
import { OptionChips } from "../ui/OptionChips";
import { Spinner } from "../ui/Spinner";
import { StatusDot } from "../ui/StatusDot";
import { AccentIconTile, ACCENT_TONES } from "../ui/AccentSurface";
import { fromDateInputValue, toDateInputValue } from "./todoUtils";
import { useT } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
import type { TranslationKey } from "@shared/i18n";

const PERIOD_OPTIONS: { id: ReportPeriod; labelKey: TranslationKey }[] = [
  { id: "this-week", labelKey: "todos.report.period.thisWeek" },
  { id: "last-week", labelKey: "todos.report.period.lastWeek" },
  { id: "this-month", labelKey: "todos.report.period.thisMonth" },
  { id: "custom", labelKey: "todos.report.period.custom" },
];

type ReportFormatChoice = ReportStyle | "custom";

const FORMAT_OPTIONS: { id: ReportFormatChoice; labelKey: TranslationKey }[] = [
  { id: "concise", labelKey: "todos.report.style.concise" },
  { id: "formal", labelKey: "todos.report.style.formal" },
  { id: "executive", labelKey: "todos.report.style.executive" },
  { id: "custom", labelKey: "todos.report.format.custom" },
];

const FORMAT_CHOICES: readonly ReportFormatChoice[] = [
  "concise",
  "formal",
  "executive",
  "custom",
];

interface ReportFormatState {
  mode: ReportFormatChoice;
  template: string;
}

const DEFAULT_FORMAT_STATE: ReportFormatState = {
  mode: "formal",
  template: "",
};

/** 兼容旧缓存：standard 映射到 formal，其它已知值原样保留 */
function parseFormatState(raw: string): ReportFormatState {
  try {
    const parsed = JSON.parse(raw) as Partial<ReportFormatState> | null;
    const mode =
      parsed?.mode === "custom" ||
      (parsed?.mode && FORMAT_CHOICES.includes(parsed.mode as ReportFormatChoice))
        ? (parsed.mode as ReportFormatChoice)
        : "formal";
    return {
      mode,
      template: typeof parsed?.template === "string" ? parsed.template : "",
    };
  } catch {
    return DEFAULT_FORMAT_STATE;
  }
}

type Status = "idle" | "running" | "done" | "error";

/** 单次生成的请求标识：只用于把流式片段路由回本面板 */
function newRequestId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

interface WeeklyReportPanelProps {
  todos: TodoItem[];
  onClose: () => void;
}

export function WeeklyReportPanel({ todos, onClose }: WeeklyReportPanelProps) {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const [period, setPeriod] = useState<ReportPeriod>("this-week");
  const [customStart, setCustomStart] = useState<number | null>(null);
  const [customEnd, setCustomEnd] = useState<number | null>(null);
  const [formatState, setFormatState] = usePersistentState<ReportFormatState>(
    KEY_WEEKLY_REPORT_FORMAT,
    DEFAULT_FORMAT_STATE,
    { parse: parseFormatState },
  );
  const formatMode = formatState.mode;
  const customFormat = formatState.template.trim();
  const formatMissing = formatMode === "custom" && !customFormat;

  const [status, setStatus] = useState<Status>("idle");
  const [markdown, setMarkdown] = useState("");
  const [error, setError] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [exported, setExported] = useState(false);
  /**
   * 已生成结果是否基于旧的待办数据。
   *
   * 待办增删改不再直接清空当前结果（用户生成完顺手勾一条待办不该让
   * 报告消失），只标记过期；复制 / 导出仍然可用，重新生成后清除标记。
   */
  const [stale, setStale] = useState(false);

  const startedAtRef = useRef<number | null>(null);
  const activeRequestRef = useRef<string | null>(null);
  const abortedRef = useRef(false);
  /** 最近一次生成时使用的待办快照：用于判断结果是否已过期 */
  const generatedWithTodosRef = useRef<TodoItem[] | null>(null);
  /** 始终指向最新待办，供生成完成时比对 */
  const todosRef = useRef(todos);
  todosRef.current = todos;

  /* 面板每次打开都是新挂载，基准时间取挂载时刻即可 */
  const [openAt] = useState(() => Date.now());
  const running = status === "running";

  const options = useMemo<WeeklyReportOptions>(
    () => ({
      ...DEFAULT_REPORT_OPTIONS,
      style: formatMode === "custom" ? "formal" : formatMode,
      ...(formatMode === "custom" && customFormat
        ? { format: customFormat }
        : {}),
    }),
    [formatMode, customFormat],
  );

  const range = useMemo(
    () => resolveReportRange(period, customStart, customEnd, openAt),
    [period, customStart, customEnd, openAt],
  );

  /** 当前配置下实际会进入周报的素材 */
  const bundle = useMemo(
    () => collectReportBundle(todos, range, options),
    [todos, range, options],
  );

  /*
   * 周期 / 文风变化后，旧结果不再代表当前请求：
   * - 运行中先取消旧生成，避免结果回来覆盖新配置；
   * - 非运行中清空预览，复制 / 导出随之禁用。
   * 待办素材变化不在此列（见下方独立 effect）。
   */
  useEffect(() => {
    const activeRequest = activeRequestRef.current;
    if (activeRequest) {
      activeRequestRef.current = null;
      abortedRef.current = true;
      void ipc.abortWeeklyReport(activeRequest).catch(() => {
        // 主进程会按超时自行收尾
      });
    }
    generatedWithTodosRef.current = null;
    setStatus("idle");
    setMarkdown("");
    setError("");
    setElapsed(0);
    setExported(false);
    setStale(false);
    startedAtRef.current = null;
  }, [range.start, range.end, options]);

  /*
   * 待办素材变化：保留已生成结果，只标记为「基于旧数据」。
   * 生成中变化则在完成时按生成快照与当前数据比对得出同样结论。
   */
  useEffect(() => {
    if (
      status === "done" &&
      generatedWithTodosRef.current &&
      generatedWithTodosRef.current !== todos
    ) {
      setStale(true);
    }
  }, [todos, status]);

  /* 面板卸载（关闭侧栏 / 切走页面）时取消仍在进行的生成，避免白跑模型调用 */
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

  /* 流式片段：只接收本面板发起的那一次生成 */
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
    setExported(false);
    setStale(false);
    generatedWithTodosRef.current = null;
    try {
      await ipc.abortWeeklyReport(requestId);
    } catch {
      // 取消失败不阻塞后续操作：主进程会按超时自行收尾
    }
  };

  const generate = async () => {
    if (running) return;
    setError("");
    setExported(false);

    if (formatMissing) {
      setMarkdown("");
      setError(t("todos.report.formatEmpty"));
      setStatus("error");
      return;
    }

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
    generatedWithTodosRef.current = todosRef.current;
    setMarkdown("");
    setStatus("running");
    setElapsed(0);
    setStale(false);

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
        setStale(
          generatedWithTodosRef.current !== null &&
            generatedWithTodosRef.current !== todosRef.current,
        );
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

  const fileName = t("todos.report.fileName", {
    start: formatYmd(range.start),
    end: formatYmd(range.end - 1),
  });

  const exportMarkdown = async () => {
    try {
      const path = await ipc.exportReport(markdown, fileName);
      if (path) {
        setExported(true);
        toast.success(t("todos.report.exported"));
      }
    } catch (err) {
      toast.error(toMessage(err));
    }
  };

  const rangeLabel = `${formatMonthDay(range.start, locale)} - ${formatMonthDay(
    range.end - 1,
    locale,
  )}`;

  const previewState = running
    ? t("todos.report.statusGenerating")
    : exported
      ? t("todos.report.statusExported")
      : markdown
        ? t("todos.report.statusReady")
        : null;

  const preview = (() => {
    if (markdown) {
      return <MarkdownRenderer content={markdown} streaming={running} />;
    }
    if (running) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-2 text-text-muted">
          <div className="flex items-center gap-2 ui-type-body">
            <Spinner className="h-4 w-4" />
            {t("todos.report.generating", { seconds: elapsed })}
          </div>
          <p className="ui-type-sub">
            {t("todos.report.gathered", { count: bundle.entries.length })}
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
    <aside
      aria-label={t("todos.report.title")}
      className="flex min-h-0 w-[clamp(320px,34vw,472px)] shrink-0 flex-col border-l border-border px-5 py-4"
    >
      <div className="flex shrink-0 items-center gap-2.5">
        <AccentIconTile
          tone={ACCENT_TONES.accent}
          icon={FileText}
          className="h-8 w-8 rounded-lg"
          iconClassName="h-4 w-4"
        />
        <div className="min-w-0 flex-1">
          <div className="truncate ui-type-title text-text">
            {t("todos.report.title")}
          </div>
          <div className="mt-0.5 truncate ui-type-sub text-text-muted">
            {t("todos.report.subtitle")}
          </div>
        </div>
        <CloseButton onClose={onClose} />
      </div>

      <div className="mt-4 shrink-0 ui-type-note font-semibold text-text-secondary">
        {t("todos.report.periodLabel")}
      </div>
      <OptionChips
        mode="single"
        variant="choice"
        className="mt-2 gap-2"
        items={PERIOD_OPTIONS.map((option) => ({
          id: option.id,
          label: t(option.labelKey),
        }))}
        selected={period}
        onSelect={(id) => setPeriod(id as ReportPeriod)}
      />
      {period === "custom" && (
        <div className="mt-2 flex shrink-0 items-center gap-2">
          <TextInput
            type="date"
            aria-label={t("todos.report.startDateAria")}
            className="min-w-0 flex-1"
            value={toDateInputValue(customStart ?? range.start)}
            onChange={(event) =>
              setCustomStart(fromDateInputValue(event.target.value))
            }
          />
          <span className="shrink-0 ui-type-note text-text-muted">
            {t("todos.report.rangeSep")}
          </span>
          <TextInput
            type="date"
            aria-label={t("todos.report.endDateAria")}
            className="min-w-0 flex-1"
            value={toDateInputValue(customEnd ?? range.end - 1)}
            onChange={(event) =>
              setCustomEnd(fromDateInputValue(event.target.value))
            }
          />
        </div>
      )}

      <div className="mt-3 shrink-0 ui-type-note font-semibold text-text-secondary">
        {t("todos.report.formatLabel")}
      </div>
      <OptionChips
        mode="single"
        variant="choice"
        showCheck
        className="mt-2 gap-2"
        items={FORMAT_OPTIONS.map((option) => ({
          id: option.id,
          label: t(option.labelKey),
        }))}
        selected={formatMode}
        onSelect={(id) =>
          setFormatState((prev) => ({
            ...prev,
            mode: id as ReportFormatChoice,
          }))
        }
      />
      {formatMode === "custom" && (
        <div className="mt-2 shrink-0">
          <TextArea
            value={formatState.template}
            onChange={(event) =>
              setFormatState((prev) => ({
                ...prev,
                template: event.target.value,
              }))
            }
            placeholder={t("todos.report.formatPlaceholder")}
            aria-label={t("todos.report.formatLabel")}
            aria-invalid={formatMissing || undefined}
            rows={4}
            spellCheck={false}
            className="resize-none"
          />
          <p
            className={`mt-1 ui-type-sub ${
              formatMissing ? "text-error" : "text-text-muted"
            }`}
          >
            {formatMissing
              ? t("todos.report.formatEmpty")
              : t("todos.report.formatHint")}
          </p>
        </div>
      )}

      <Button
        variant="primary"
        size="md"
        className="mt-4 w-full shrink-0"
        loading={running}
        disabled={formatMissing}
        icon={<Sparkles className="h-4 w-4" />}
        onClick={() => void generate()}
      >
        {markdown || running
          ? t("todos.report.regenerateFull")
          : t("todos.report.button")}
      </Button>

      <div className="mt-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-success/40 bg-surface p-3">
        <div className="flex shrink-0 items-center gap-1.5">
          <FileText className="h-3.5 w-3.5 shrink-0 text-success" />
          <span className="min-w-0 flex-1 truncate ui-type-code-sm text-success">
            {fileName}
          </span>
          {previewState && (
            <span className="inline-flex shrink-0 items-center gap-1 ui-type-sub text-success">
              {exported && !running ? (
                <Check className="h-3 w-3" strokeWidth={2.6} />
              ) : (
                <StatusDot status="success" size="xs" />
              )}
              {previewState}
            </span>
          )}
        </div>
        {stale && markdown && !running && (
          <p className="mt-1.5 shrink-0 ui-type-sub text-warning">
            {t("todos.report.staleNotice")}
          </p>
        )}
        <div className="mt-2 min-h-0 flex-1 overflow-y-auto">{preview}</div>
      </div>

      <div className="mt-3 flex shrink-0 items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          icon={<Copy className="h-3.5 w-3.5" />}
          disabled={!markdown || running}
          onClick={() => void copy()}
        >
          {t("todos.report.copy")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          icon={<Download className="h-3.5 w-3.5" />}
          disabled={!markdown || running}
          className={
            markdown && !running
              ? "border-accent bg-accent/15 text-text hover:border-accent hover:bg-accent/25"
              : ""
          }
          onClick={() => void exportMarkdown()}
        >
          {t("todos.report.exportMarkdown")}
        </Button>
        <span className="flex-1" />
        <Button
          variant="ghost"
          size="sm"
          icon={<Square className="h-3.5 w-3.5" />}
          disabled={!running}
          className={running ? "" : "opacity-45"}
          onClick={() => void stop()}
        >
          {t("todos.report.stop")}
        </Button>
      </div>
    </aside>
  );
}
