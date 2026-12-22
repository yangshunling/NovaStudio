/**
 * 触发器页
 *
 * 触发器是「定时启动工作流」的独立配置：在这里统一创建 / 编辑，
 * 再在工作流卡片的右键菜单里绑定。一个触发器可以驱动多条工作流，
 * 一条工作流也可以被多个触发器驱动。
 *
 * 页面只负责定义与状态展示；到点启动的逻辑在主进程 trigger-scheduler。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlarmClock,
  AlertTriangle,
  Clock,
  Pencil,
  Play,
  Plus,
  Repeat,
  Trash2,
  Workflow as WorkflowIcon,
  Zap,
} from "lucide-react";
import { ipc } from "../../lib/ipc";
import { toMessage } from "../../lib/utils";
import { formatHm, isSameDay, pad2 } from "@shared/time";
import { useLoad } from "../../hooks/useLoad";
import { useT } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
import type { TranslationKey } from "@shared/i18n";
import { useIpcSubscription } from "../../hooks/useIpcSubscription";
import { usePendingActions } from "../../hooks/usePendingActions";
import { useDiscardGuard } from "../../hooks/useDiscardGuard";
import { EmptyBlock, EmptyState, ErrorState, FilterEmpty } from "../ui/EmptyState";
import { SkeletonCardGrid } from "../ui/Skeleton";
import { Page, PageBody, PageHeader } from "../ui/Page";
import { CARD_FOOTER, CARD_TITLE, cardIconTile } from "../ui/cardStyles";
import { CARD_BASE } from "../asset/AssetUi";
import { Tooltip } from "../ui/Tooltip";
import { OptionChips } from "../ui/OptionChips";
import { Pill } from "../ui/Pill";
import { toast } from "../../stores/toast";
import { confirmDialog } from "../../stores/confirm";
import { Dialog, DialogActions } from "../ui/Dialog";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { Field, TextArea, TextInput } from "../ui/Field";
import { Toggle } from "../ui/Toggle";
import { SearchInput } from "../ui/SearchInput";
import { Checkbox } from "../ui/Checkbox";
import {
  describeTriggerSchedule,
  sortWeekdays,
  TRIGGER_INTERVAL_MAX,
  TRIGGER_INTERVAL_MIN,
  TRIGGER_WEEKDAY_VALUES,
} from "@shared/trigger-schedule";
import type {
  Workflow,
  WorkflowTrigger,
  WorkflowTriggerBinding,
  WorkflowTriggerDraft,
  WorkflowTriggerSchedule,
} from "@shared/types";

type ScheduleKind = WorkflowTriggerSchedule["kind"];

const KIND_OPTIONS: ReadonlyArray<{
  kind: ScheduleKind;
  labelKey: TranslationKey;
  hintKey: TranslationKey;
}> = [
  {
    kind: "daily",
    labelKey: "triggers.kind.daily",
    hintKey: "triggers.kind.dailyHint",
  },
  {
    kind: "weekly",
    labelKey: "triggers.kind.weekly",
    hintKey: "triggers.kind.weeklyHint",
  },
  {
    kind: "interval",
    labelKey: "triggers.kind.interval",
    hintKey: "triggers.kind.intervalHint",
  },
];

/** 间隔的常用预设（分钟） */
const INTERVAL_PRESETS = [15, 30, 60, 180, 720];

export function TriggersView() {
  const t = useT();
  // 三份数据一次拉齐：触发器是主体，bindings/workflows 用于展示「绑定了哪些工作流」
  const { data, loading, error, reload, setData } = useLoad(
    async () => {
      const [triggers, bindings, workflows] = await Promise.all([
        ipc.listTriggers(),
        ipc.listTriggerBindings(),
        ipc.listWorkflows(),
      ]);
      return { triggers, bindings, workflows };
    },
    { triggers: [] as WorkflowTrigger[], bindings: [] as WorkflowTriggerBinding[], workflows: [] as Workflow[] },
  );
  const { triggers, bindings, workflows } = data;
  /** 只更新三元组中的某一项，保持 useLoad 单一数据源 */
  const patch = <K extends keyof typeof data>(
    key: K,
    next: typeof data[K] | ((prev: typeof data[K]) => typeof data[K]),
  ) =>
    setData((prev) => ({
      ...prev,
      [key]: typeof next === "function" ? (next as (p: typeof data[K]) => typeof data[K])(prev[key]) : next,
    }));
  const setTriggers = (next: Parameters<typeof patch<"triggers">>[1]) => patch("triggers", next);
  const setBindings = (next: Parameters<typeof patch<"bindings">>[1]) => patch("bindings", next);

  /** null 表示弹框关闭；"new" 表示新建；否则为正在编辑的触发器 */
  const [editing, setEditing] = useState<WorkflowTrigger | "new" | null>(null);

  /** 触发器 → 绑定工作流 */
  const [bindingTarget, setBindingTarget] = useState<WorkflowTrigger | null>(null);
  const [bindingWorkflowIds, setBindingWorkflowIds] = useState<string[]>([]);
  const [bindingSaving, setBindingSaving] = useState(false);
  const [bindingQuery, setBindingQuery] = useState("");
  /** 正在切换启停状态的触发器 id：请求期间禁用开关，防止连点竞态 */
  const {
    pending: togglingIds,
    begin: beginToggle,
    end: endToggle,
  } = usePendingActions<"toggle">();

  // 调度器触发后会推送新的 lastFiredAt / nextFireAt，直接就地更新卡片
  useIpcSubscription("triggers:updated", (updated) => {
    setTriggers((current) => {
      if (!current.some((item) => item.id === updated.id)) {
        return [updated, ...current];
      }
      return current.map((item) =>
        item.id === updated.id ? updated : item,
      );
    });
  });

  /** triggerId → 已绑定的工作流名称 */
  const boundWorkflowNames = useMemo(() => {
    const nameById = new Map(workflows.map((item) => [item.id, item.name]));
    const map = new Map<string, string[]>();
    for (const binding of bindings) {
      const name = nameById.get(binding.workflowId);
      if (!name) continue;
      const list = map.get(binding.triggerId) ?? [];
      list.push(name);
      map.set(binding.triggerId, list);
    }
    return map;
  }, [bindings, workflows]);

  const saveTrigger = async (draft: WorkflowTriggerDraft) => {
    if (editing === "new") {
      const created = await ipc.createTrigger(draft);
      setTriggers((current) => [created, ...current]);
      toast.success(t("triggers.created"));
      setEditing(null);
      return;
    }
    if (editing) {
      const updated = await ipc.updateTrigger(editing.id, draft);
      if (!updated) {
        // 抛给 TriggerDialog 统一提示，保留弹窗与已填内容，避免静默丢失
        throw new Error(t("common.recordGone"));
      }
      setTriggers((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      toast.success(t("triggers.saved"));
      setEditing(null);
    }
  };

  const toggleTrigger = async (trigger: WorkflowTrigger, enabled: boolean) => {
    if (!beginToggle(trigger.id, "toggle")) return;
    try {
      const updated = await ipc.updateTrigger(trigger.id, {
        title: trigger.title,
        description: trigger.description,
        schedule: trigger.schedule,
        enabled,
      });
      if (!updated) {
        toast.error(t("triggers.stateChanged"), 4000);
        return;
      }
      setTriggers((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      toast.success(
        t(enabled ? "triggers.enabledToast" : "triggers.disabledToast", {
          title: trigger.title,
        }),
      );
    } catch (err) {
      // 保持原状态（未乐观更新），只需提示失败原因
      toast.error(toMessage(err), 5000);
    } finally {
      endToggle(trigger.id);
    }
  };

  const deleteTrigger = async (trigger: WorkflowTrigger) => {
    const boundCount = boundWorkflowNames.get(trigger.id)?.length ?? 0;
    const confirmed = await confirmDialog({
      title: t("triggers.deleteTitle", { title: trigger.title }),
      message: [
        boundCount > 0
          ? t("triggers.deleteBound", { count: boundCount })
          : t("triggers.deleteUnbound"),
        t("triggers.deleteIrreversible"),
      ].join("\n"),
      confirmLabel: t("common.delete"),
      tone: "danger",
    });
    if (!confirmed) return;

    try {
      await ipc.deleteTrigger(trigger.id);
      setTriggers((current) => current.filter((item) => item.id !== trigger.id));
      setBindings((current) =>
        current.filter((item) => item.triggerId !== trigger.id),
      );
      toast.success(t("triggers.deleted", { title: trigger.title }));
    } catch (err) {
      toast.error(toMessage(err), 5000);
    }
  };

  const bindingInitialRef = useRef<string[]>([]);
  const openBindings = (trigger: WorkflowTrigger) => {
    const initialIds = bindings
      .filter((binding) => binding.triggerId === trigger.id)
      .map((binding) => binding.workflowId);
    bindingInitialRef.current = initialIds;
    setBindingTarget(trigger);
    setBindingQuery("");
    setBindingWorkflowIds(initialIds);
  };

  const bindingDirty =
    bindingTarget !== null &&
    (bindingWorkflowIds.length !== bindingInitialRef.current.length ||
      bindingWorkflowIds.some(
        (id) => !bindingInitialRef.current.includes(id),
      ));

  /** 绑定弹窗关闭前确认：改过勾选但未保存时不能静默丢弃 */
  const requestBindingClose = async () => {
    if (bindingSaving) return;
    if (!bindingDirty) {
      setBindingTarget(null);
      return;
    }
    const confirmed = await confirmDialog({
      title: t("common.discardTitle"),
      message: t("triggers.discardMessage"),
      confirmLabel: t("common.discardConfirm"),
      tone: "danger",
    });
    if (confirmed) setBindingTarget(null);
  };

  const toggleBinding = (workflowId: string) => {
    setBindingWorkflowIds((current) =>
      current.includes(workflowId)
        ? current.filter((id) => id !== workflowId)
        : [...current, workflowId],
    );
  };

  /**
   * 绑定接口是按工作流整体替换的，这里把每个工作流的目标集合算好再逐个写回。
   * 只写有变化的工作流，避免无谓的数据库更新。
   */
  const saveBindings = async () => {
    if (!bindingTarget || bindingSaving) return;
    setBindingSaving(true);
    try {
      const target = new Set(bindingWorkflowIds);
      for (const workflow of workflows) {
        const current = bindings
          .filter((binding) => binding.workflowId === workflow.id)
          .map((binding) => binding.triggerId);
        const shouldBind = target.has(workflow.id);
        const bound = current.includes(bindingTarget.id);
        if (shouldBind === bound) continue;
        const next = shouldBind
          ? [...current, bindingTarget.id]
          : current.filter((id) => id !== bindingTarget.id);
        await ipc.setWorkflowTriggers(workflow.id, next);
      }
      setBindings(await ipc.listTriggerBindings());
      toast.success(
        t("triggers.bindingsUpdated", { title: bindingTarget.title }),
      );
      setBindingTarget(null);
    } catch (err) {
      toast.error(toMessage(err), 5000);
      /*
       * 逐个工作流写入不是原子操作：中途失败时前面可能已经生效。
       * 重新拉取绑定，让界面与持久化状态保持一致。
       */
      try {
        setBindings(await ipc.listTriggerBindings());
      } catch {
        // 重拉失败保持现状，用户可再次保存
      }
    } finally {
      setBindingSaving(false);
    }
  };

  const filteredWorkflows = useMemo(() => {
    const keyword = bindingQuery.trim().toLowerCase();
    if (!keyword) return workflows;
    return workflows.filter(
      (workflow) =>
        workflow.name.toLowerCase().includes(keyword) ||
        (workflow.description ?? "").toLowerCase().includes(keyword),
    );
  }, [workflows, bindingQuery]);

  return (
    <Page>
      <PageHeader
        title={t("triggers.title")}
        count={triggers.length}
        countSuffix={t("triggers.countSuffix")}
        icon={<Zap className="h-4 w-4" />}
        actions={
          <Button
            variant="primary"
            onClick={() => setEditing("new")}
            icon={<Plus className="h-4 w-4" />}
          >
            {t("triggers.new")}
          </Button>
        }
      />

      <PageBody>
        {loading ? (
          <SkeletonCardGrid label={t("triggers.loading")} />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : triggers.length === 0 ? (
          <EmptyTriggers />
        ) : (
          <div className="ui-stagger grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3">
            {triggers.map((trigger) => (
              <TriggerCard
                key={trigger.id}
                trigger={trigger}
                workflowNames={boundWorkflowNames.get(trigger.id) ?? []}
                pending={Boolean(togglingIds[trigger.id])}
                onToggle={(enabled) => void toggleTrigger(trigger, enabled)}
                onBind={() => openBindings(trigger)}
                onEdit={() => setEditing(trigger)}
                onDelete={() => void deleteTrigger(trigger)}
              />
            ))}
          </div>
        )}
      </PageBody>

      <TriggerDialog
        open={editing !== null}
        trigger={editing === "new" ? null : editing}
        onClose={() => setEditing(null)}
        onSubmit={saveTrigger}
      />

      {/* 触发器 → 绑定工作流（从触发器侧配置，避免只能去工作流右键菜单找） */}
      <Dialog
        open={bindingTarget !== null}
        onClose={() => setBindingTarget(null)}
        requestClose={requestBindingClose}
        title={
          bindingTarget
            ? t("triggers.bindTitleWithName", { title: bindingTarget.title })
            : t("triggers.bindTitle")
        }
        width="md"
        description={t("triggers.bindDesc")}
      >
        {workflows.length === 0 ? (
          <EmptyBlock
            icon={<WorkflowIcon />}
            title={t("triggers.noWorkflows")}
            description={t("triggers.noWorkflowsDesc")}
          />
        ) : (
          <>
            <SearchInput
              autoFocus
              value={bindingQuery}
              onChange={setBindingQuery}
              placeholder={t("triggers.bindSearchPlaceholder")}
              widthClass="w-full"
              className="mb-2"
            />
            {filteredWorkflows.length === 0 ? (
              <FilterEmpty
                title={t("triggers.bindFilterEmpty", {
                  query: bindingQuery.trim(),
                })}
                onClear={() => setBindingQuery("")}
              />
            ) : (
              <div className={`${BIND_LIST_MAX_HEIGHT_CLASS} space-y-1.5 overflow-y-auto pr-0.5`}>
                {filteredWorkflows.map((workflow) => {
                  const selected = bindingWorkflowIds.includes(workflow.id);
                  return (
                    <label
                      key={workflow.id}
                      className={`ui-press flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 transition-colors ${
                        selected
                          ? "border-accent/50 bg-selected"
                          : "border-border bg-surface-2/40 hover:bg-surface-hover"
                      }`}
                    >
                      <Checkbox
                        size="md"
                        checked={selected}
                        onChange={() => toggleBinding(workflow.id)}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate ui-type-body font-medium text-text">
                          {workflow.name}
                        </span>
                        {workflow.description && (
                          <span className="mt-0.5 block truncate ui-type-note text-text-muted">
                            {workflow.description}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </>
        )}

        <DialogActions>
          <Button
            onClick={() => void requestBindingClose()}
            disabled={bindingSaving}
          >
            {t("common.cancel")}
          </Button>
          <Button
            variant="primary"
            onClick={() => void saveBindings()}
            disabled={workflows.length === 0}
            loading={bindingSaving}
          >
            {t("common.save")}
          </Button>
        </DialogActions>
      </Dialog>
    </Page>
  );
}

/** 绑定列表滚动区高度上限 */
const BIND_LIST_MAX_HEIGHT_CLASS = "max-h-80";

// ============================================================================
// 卡片
// ============================================================================

function TriggerCard({
  trigger,
  workflowNames,
  pending = false,
  onToggle,
  onBind,
  onEdit,
  onDelete,
}: {
  trigger: WorkflowTrigger;
  workflowNames: string[];
  /** 启停切换请求进行中：禁用开关并给出进行中反馈 */
  pending?: boolean;
  onToggle: (enabled: boolean) => void;
  onBind: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const enabled = trigger.enabled;

  const scheduleText = describeTriggerSchedule(trigger.schedule, locale);
  const statusText = pending
    ? t("triggers.statusToggling")
    : enabled
      ? t("triggers.statusEnabled")
      : t("triggers.statusDisabled");
  const description = trigger.description || t("triggers.noDesc");
  const nextRunText =
    enabled
      ? formatFireTime(trigger.nextFireAt, t) ?? t("triggers.pendingCalc")
      : null;

  return (
    <article className={`${CARD_BASE} flex h-full flex-col text-left text-text`}>
      {/* 头部：图标 + 标题 + 开关；状态与说明合并到同一行，压缩卡片高度 */}
      <div className="relative flex min-w-0 items-start gap-2.5">
        <span
          className={`${cardIconTile("accent")} rounded-lg ${
            enabled ? "" : "opacity-50 grayscale"
          }`}
        >
          <Zap className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <Tooltip content={trigger.title}>
              <h3
                className={`${CARD_TITLE} ${
                  enabled ? "text-text" : "text-text-secondary"
                }`}
              >
                {trigger.title}
              </h3>
            </Tooltip>
            <span
              className={`shrink-0 ${pending ? "pointer-events-none opacity-50" : ""}`}
              aria-busy={pending || undefined}
            >
              <Toggle
                checked={enabled}
                onChange={(next) => {
                  if (!pending) onToggle(next);
                }}
                label={t("triggers.toggleAria", { title: trigger.title })}
              />
            </span>
          </div>
          <div className="mt-0.5 flex min-w-0 items-center gap-1.5 ui-type-sub">
            <span
              className={`inline-flex shrink-0 items-center gap-1 ${
                enabled ? "text-accent" : "text-text-muted"
              }`}
            >
              <span
                aria-hidden
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  enabled ? "bg-accent" : "bg-text-muted/30"
                }`}
              />
              {statusText}
            </span>
            <span aria-hidden className="shrink-0 text-text-faint">
              ·
            </span>
            <Tooltip content={description}>
              <span
                tabIndex={0}
                aria-label={description}
                className="min-w-0 truncate text-text-muted"
              >
                {description}
              </span>
            </Tooltip>
          </div>
        </div>
      </div>

      {/*
        调度槽：同一行呈现「规则 + 下次执行」，规则可截断并带完整提示，
        下次执行时刻是该卡的一级读数。
      */}
      <div className="ui-well relative mt-2.5 flex min-w-0 items-center gap-2 rounded-lg px-2.5 py-2">
        <AlarmClock
          className={`h-3.5 w-3.5 shrink-0 ${
            enabled ? "text-accent" : "text-text-faint"
          }`}
        />
        <Tooltip content={scheduleText}>
          <span
            tabIndex={0}
            aria-label={scheduleText}
            className="min-w-0 flex-1 truncate ui-type-sub text-text-muted"
          >
            {scheduleText}
          </span>
        </Tooltip>
        {nextRunText ? (
          <span className="flex shrink-0 items-baseline gap-1.5">
            <span className="ui-type-sub text-text-muted">
              {t("triggers.nextRun")}
            </span>
            <span className="ui-type-body font-semibold tabular-nums text-text">
              {nextRunText}
            </span>
          </span>
        ) : (
          <span className="shrink-0 ui-type-sub text-text-muted">
            {t("triggers.disabledNoFire")}
          </span>
        )}
      </div>

      {trigger.lastError && (
        <p
          role="alert"
          className="relative mt-2 flex items-start gap-1.5 rounded-lg bg-error-bg px-2.5 py-1.5 ui-type-note text-error"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="line-clamp-2 min-w-0 break-words">
            {t("triggers.lastError", { error: trigger.lastError })}
          </span>
        </p>
      )}

      {/* 已绑定的工作流：直接显示在卡片上，不用点开绑定弹窗才能确认 */}
      <div className="relative mt-2 flex min-w-0 flex-wrap items-center gap-1.5">
        <WorkflowIcon className="h-3.5 w-3.5 shrink-0 text-text-faint" />
        {workflowNames.length > 0 ? (
          <>
            {workflowNames.slice(0, 3).map((name) => (
              <Tooltip key={name} content={name}>
                <span tabIndex={0} aria-label={name} className="inline-flex min-w-0">
                  <Pill variant="neutral" maxWidth="max-w-32">
                    {name}
                  </Pill>
                </span>
              </Tooltip>
            ))}
            {workflowNames.length > 3 && (
              <span className="ui-type-sub text-text-muted">
                +{workflowNames.length - 3}
              </span>
            )}
          </>
        ) : (
          <span className="ui-type-sub text-text-muted">
            {t("triggers.noBoundWorkflow")}
          </span>
        )}
      </div>

      <div className={`relative ${CARD_FOOTER}`}>
        <span className="flex min-w-0 items-center gap-1.5">
          <Clock className="h-3 w-3 shrink-0 text-text-faint" />
          <span className="min-w-0 truncate">
            {trigger.lastFiredAt !== null
              ? t("triggers.lastFired", {
                  time: formatFireTime(trigger.lastFiredAt, t) ?? "",
                })
              : t("triggers.neverFired")}
          </span>
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            size="xs"
            onClick={onBind}
            icon={<WorkflowIcon className="h-3.5 w-3.5" />}
          >
            {t("triggers.bind")}
          </Button>
          <Button
            size="xs"
            onClick={onEdit}
            icon={<Pencil className="h-3.5 w-3.5" />}
          >
            {t("triggers.edit")}
          </Button>
          <IconButton
            size="xs"
            tone="danger"
            icon={<Trash2 className="h-3.5 w-3.5" />}
            label={t("triggers.deleteTrigger")}
            onClick={onDelete}
          />
        </div>
      </div>
    </article>
  );
}

// ============================================================================
// 编辑弹框
// ============================================================================

function TriggerDialog({
  open,
  trigger,
  onClose,
  onSubmit,
}: {
  open: boolean;
  trigger: WorkflowTrigger | null;
  onClose: () => void;
  onSubmit: (draft: WorkflowTriggerDraft) => Promise<void>;
}) {
  const t = useT();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState<ScheduleKind>("daily");
  const [time, setTime] = useState("09:00");
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [minutes, setMinutes] = useState(30);
  const [enabled, setEnabled] = useState(true);
  const [busy, setBusy] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);
  /** 打开时的表单快照：用于判断是否有未保存修改 */
  const initialRef = useRef<string>("");

  // 每次打开时用当前触发器（或默认值）重置表单
  useEffect(() => {
    if (!open) return;
    const initial = !trigger
      ? {
          title: "",
          description: "",
          kind: "daily" as ScheduleKind,
          time: "09:00",
          weekdays: [1, 2, 3, 4, 5],
          minutes: 30,
          enabled: true,
        }
      : {
          title: trigger.title,
          description: trigger.description,
          kind: trigger.schedule.kind,
          time:
            trigger.schedule.kind === "interval"
              ? "09:00"
              : trigger.schedule.time,
          weekdays:
            trigger.schedule.kind === "weekly"
              ? trigger.schedule.weekdays
              : [1, 2, 3, 4, 5],
          minutes:
            trigger.schedule.kind === "interval"
              ? trigger.schedule.minutes
              : 30,
          enabled: trigger.enabled,
        };
    setTitle(initial.title);
    setDescription(initial.description);
    setKind(initial.kind);
    setTime(initial.time);
    setWeekdays(initial.weekdays);
    setMinutes(initial.minutes);
    setEnabled(initial.enabled);
    setTitleError(null);
    initialRef.current = JSON.stringify(initial);
  }, [open, trigger]);

  const currentKey = JSON.stringify({
    title,
    description,
    kind,
    time,
    weekdays,
    minutes,
    enabled,
  });
  const dirty = open && currentKey !== initialRef.current;

  // 显式校验：不再静默钳制 / 回退，错误就地展示并阻断保存
  const minutesError =
    kind === "interval" &&
    (!Number.isInteger(minutes) ||
      minutes < TRIGGER_INTERVAL_MIN ||
      minutes > TRIGGER_INTERVAL_MAX)
      ? t("triggers.minutesError", {
          min: TRIGGER_INTERVAL_MIN,
          max: TRIGGER_INTERVAL_MAX,
        })
      : null;
  const timeError =
    kind !== "interval" && !/^\d{2}:\d{2}$/.test(time)
      ? t("triggers.timeError")
      : null;
  const weekdaysError =
    kind === "weekly" && weekdays.length === 0
      ? t("triggers.weekdaysError")
      : null;

  const schedule: WorkflowTriggerSchedule = useMemo(() => {
    if (kind === "interval") {
      return {
        kind: "interval",
        minutes: Number.isFinite(minutes)
          ? Math.round(minutes)
          : TRIGGER_INTERVAL_MIN,
      };
    }
    if (kind === "weekly") {
      return {
        kind: "weekly",
        time: time || "09:00",
        weekdays: sortWeekdays(weekdays.length > 0 ? weekdays : [1]),
      };
    }
    return { kind: "daily", time: time || "09:00" };
  }, [kind, time, weekdays, minutes]);

  const toggleWeekday = (day: number) => {
    setWeekdays((current) =>
      current.includes(day)
        ? current.filter((item) => item !== day)
        : [...current, day],
    );
  };

  const submit = async () => {
    if (busy) return;
    if (!title.trim()) {
      setTitleError(t("triggers.titleError"));
      return;
    }
    if (minutesError || timeError || weekdaysError) return;
    setTitleError(null);
    setBusy(true);
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        schedule,
        enabled,
      });
    } catch (err) {
      toast.error(toMessage(err), 5000);
    } finally {
      setBusy(false);
    }
  };

  /** 遮罩 / Esc / 取消：有未保存修改时先确认 */
  const requestClose = useDiscardGuard({
    busy,
    dirty,
    message: t("triggers.discardMessage"),
    onClose,
  });

  const kindHint =
    KIND_OPTIONS.find((item) => item.kind === kind)?.hintKey ?? null;
  const locale = useAppSettingsStore((s) => s.language);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      requestClose={requestClose}
      title={trigger
        ? t("triggers.editTitle")
        : t("triggers.new")}
      width="md"
    >
        <div className="space-y-3">
          <Field
            label={t("triggers.fieldTitle")}
            required
            hint={titleError ?? undefined}
          >
            <TextInput
              autoFocus
              value={title}
              aria-invalid={titleError ? true : undefined}
              onChange={(event) => {
                setTitle(event.target.value);
                if (titleError && event.target.value.trim()) setTitleError(null);
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                if (event.key === "Enter") void submit();
              }}
              placeholder={t("triggers.titlePlaceholder")}
              className={titleError ? "border-error" : ""}
            />
          </Field>

          <Field
            label={t("triggers.fieldDesc")}
            hint={t("triggers.fieldDescHint")}
          >
            <TextArea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={2}
              placeholder={t("triggers.descPlaceholder")}
              className="resize-none"
            />
          </Field>

          <Field
            label={t("triggers.scheduleKind")}
            hint={kindHint ? t(kindHint) : undefined}
          >
            <OptionChips
              mode="single"
              variant="rect"
              items={KIND_OPTIONS.map((option) => ({
                id: option.kind,
                label: t(option.labelKey),
              }))}
              selected={kind}
              onSelect={(id) => setKind(id as ScheduleKind)}
            />
          </Field>

          {kind === "interval" ? (
            <Field
              label={t("triggers.intervalLabel")}
              hint={
                minutesError ? (
                  <span className="text-error">{minutesError}</span>
                ) : (
                  t("triggers.intervalHint", {
                    min: TRIGGER_INTERVAL_MIN,
                    max: TRIGGER_INTERVAL_MAX,
                  })
                )
              }
            >
              <div className="flex items-center gap-2">
                <div className="w-32">
                  <TextInput
                    type="number"
                    min={TRIGGER_INTERVAL_MIN}
                    max={TRIGGER_INTERVAL_MAX}
                    value={minutes}
                    aria-invalid={minutesError ? true : undefined}
                    onChange={(event) =>
                      setMinutes(
                        event.target.value === ""
                          ? Number.NaN
                          : Number(event.target.value),
                      )
                    }
                    className={minutesError ? "border-error" : ""}
                  />
                </div>
                <span className="ui-type-body text-text-muted">
                  {t("triggers.unitMinutes")}
                </span>
              </div>
              <OptionChips
                mode="single"
                size="sm"
                className="mt-2"
                items={INTERVAL_PRESETS.map((preset) => ({
                  id: preset,
                  label:
                    preset >= 60
                      ? t("triggers.presetHours", { hours: preset / 60 })
                      : t("triggers.presetMinutes", { minutes: preset }),
                }))}
                selected={minutes}
                onSelect={(id) => setMinutes(Number(id))}
              />
            </Field>
          ) : (
            <>
              {kind === "weekly" && (
                <Field
                  label={t("triggers.weekday")}
                  hint={
                    weekdaysError ? (
                      <span className="text-error">{weekdaysError}</span>
                    ) : undefined
                  }
                >
                  <OptionChips
                    mode="multi"
                    size="md"
                    items={TRIGGER_WEEKDAY_VALUES.map((day) => ({
                      id: day,
                      label: t(`trigger.weekday.${day}` as TranslationKey),
                    }))}
                    selected={weekdays}
                    onToggle={(id) => toggleWeekday(Number(id))}
                  />
                </Field>
              )}

              <Field
                label={t("triggers.fireTime")}
                hint={
                  timeError ? (
                    <span className="text-error">{timeError}</span>
                  ) : (
                    t("triggers.fireTimeHint")
                  )
                }
              >
                <div className="w-36">
                  <TextInput
                    type="time"
                    value={time}
                    aria-invalid={timeError ? true : undefined}
                    onChange={(event) => setTime(event.target.value)}
                    className={timeError ? "border-error" : ""}
                  />
                </div>
              </Field>
            </>
          )}

          <div className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2.5">
            <div className="min-w-0">
              <p className="ui-type-body font-medium text-text">
                {t("triggers.enable")}
              </p>
              <p className="mt-0.5 ui-type-note text-text-muted">
                {t("triggers.enableHint")}
              </p>
            </div>
            <Toggle
              checked={enabled}
              onChange={setEnabled}
              label={t("triggers.enable")}
            />
          </div>

          {minutesError || timeError || weekdaysError ? (
            <div
              className="flex items-center gap-1.5 rounded-lg border border-error/30 bg-error-bg px-3 py-2 ui-type-note text-error"
              role="alert"
            >
              <Repeat className="h-3.5 w-3.5 shrink-0" />
              {t("triggers.fixScheduleError")}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-3 py-2 ui-type-note text-text-secondary">
              <Repeat className="h-3.5 w-3.5 shrink-0 text-accent" />
              {t("triggers.willTrigger", {
                schedule: describeTriggerSchedule(schedule, locale),
              })}
            </div>
          )}
        </div>

        <DialogActions>
          <Button onClick={() => void requestClose()} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="primary"
            onClick={() => void submit()}
            disabled={
              !title.trim() ||
              Boolean(minutesError) ||
              Boolean(timeError) ||
              Boolean(weekdaysError)
            }
            loading={busy}
          >
            {t("common.save")}
          </Button>
        </DialogActions>
    </Dialog>
  );
}

// ============================================================================
// 空态与格式化
// ============================================================================

function EmptyTriggers() {
  const t = useT();
  const steps = [
    {
      icon: AlarmClock,
      title: t("triggers.emptyStepTime"),
      description: t("triggers.emptyStepTimeDesc"),
    },
    {
      icon: WorkflowIcon,
      title: t("triggers.emptyStepBind"),
      description: t("triggers.emptyStepBindDesc"),
    },
    {
      icon: Play,
      title: t("triggers.emptyStepRun"),
      description: t("triggers.emptyStepRunDesc"),
    },
  ];

  return (
    <EmptyState
      icon={<Zap />}
      title={t("triggers.emptyTitle")}
      description={t("triggers.emptyDesc")}
    >
      <div className="mt-6 grid grid-cols-1 gap-2.5 text-left sm:grid-cols-3">
        {steps.map(({ icon: Icon, title, description }) => (
          <div
            key={title}
            className="rounded-lg border border-border bg-surface-2 p-3"
          >
            <span className="ui-tile grid h-8 w-8 place-items-center rounded-lg border border-border bg-surface text-text-muted">
              <Icon className="h-4 w-4" />
            </span>
            <p className="mt-2 ui-type-label text-text">{title}</p>
            <p className="mt-0.5 ui-type-sub text-text-muted">
              {description}
            </p>
          </div>
        ))}
      </div>
    </EmptyState>
  );
}

/** 把时间戳格式化为「今天 / 明天 HH:mm」或「MM-DD HH:mm」 */
function formatFireTime(
  timestamp: number | null,
  t: (key: TranslationKey, params?: Record<string, string | number>) => string,
): string | null {
  if (timestamp === null) return null;
  const clock = formatHm(timestamp);
  const now = Date.now();

  if (isSameDay(timestamp, now)) return t("triggers.today", { time: clock });

  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (isSameDay(timestamp, tomorrow.getTime())) {
    return t("triggers.tomorrow", { time: clock });
  }

  const date = new Date(timestamp);
  return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${clock}`;
}
