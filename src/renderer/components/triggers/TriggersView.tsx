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
import { useIpcSubscription } from "../../hooks/useIpcSubscription";
import { EmptyBlock, EmptyState, ErrorState } from "../ui/EmptyState";
import { SkeletonCardGrid } from "../ui/Skeleton";
import { Page, PageBody, PageHeader } from "../ui/Page";
import {
  CARD_DESCRIPTION,
  CARD_FOOTER,
  CARD_SHELL,
  CARD_TITLE,
  cardIconTile,
} from "../ui/cardStyles";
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
import {
  describeTriggerSchedule,
  sortWeekdays,
  TRIGGER_INTERVAL_MAX,
  TRIGGER_INTERVAL_MIN,
  TRIGGER_WEEKDAYS,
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
  label: string;
  hint: string;
}> = [
  { kind: "daily", label: "每天", hint: "每天固定时刻触发一次" },
  { kind: "weekly", label: "每周", hint: "每周选定的星期触发" },
  { kind: "interval", label: "每隔", hint: "按固定间隔循环触发" },
];

/** 间隔的常用预设（分钟） */
const INTERVAL_PRESETS = [15, 30, 60, 180, 720];

export function TriggersView() {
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
  const togglingRef = useRef<Set<string>>(new Set());
  const [togglingIds, setTogglingIds] = useState<Record<string, boolean>>({});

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
      toast.success("触发器已创建");
    } else if (editing) {
      const updated = await ipc.updateTrigger(editing.id, draft);
      if (updated) {
        setTriggers((current) =>
          current.map((item) => (item.id === updated.id ? updated : item)),
        );
        toast.success("触发器已保存");
      }
    }
    setEditing(null);
  };

  const toggleTrigger = async (trigger: WorkflowTrigger, enabled: boolean) => {
    if (togglingRef.current.has(trigger.id)) return;
    togglingRef.current.add(trigger.id);
    setTogglingIds((current) => ({ ...current, [trigger.id]: true }));
    try {
      const updated = await ipc.updateTrigger(trigger.id, {
        title: trigger.title,
        description: trigger.description,
        schedule: trigger.schedule,
        enabled,
      });
      if (!updated) {
        toast.error("触发器状态已变化，请刷新后重试", 4000);
        return;
      }
      setTriggers((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      toast.success(
        enabled ? `已启用「${trigger.title}」` : `已停用「${trigger.title}」`,
      );
    } catch (err) {
      // 保持原状态（未乐观更新），只需提示失败原因
      toast.error(toMessage(err), 5000);
    } finally {
      togglingRef.current.delete(trigger.id);
      setTogglingIds((current) => {
        const next = { ...current };
        delete next[trigger.id];
        return next;
      });
    }
  };

  const deleteTrigger = async (trigger: WorkflowTrigger) => {
    const boundCount = boundWorkflowNames.get(trigger.id)?.length ?? 0;
    const confirmed = await confirmDialog({
      title: `删除触发器「${trigger.title}」？`,
      message: [
        boundCount > 0
          ? `它绑定了 ${boundCount} 条工作流，删除后将不再定时启动这些工作流（工作流本身不受影响）。`
          : "该触发器尚未绑定任何工作流。",
        "此操作不可恢复。",
      ].join("\n"),
      confirmLabel: "删除",
      tone: "danger",
    });
    if (!confirmed) return;

    try {
      await ipc.deleteTrigger(trigger.id);
      setTriggers((current) => current.filter((item) => item.id !== trigger.id));
      setBindings((current) =>
        current.filter((item) => item.triggerId !== trigger.id),
      );
      toast.success(`触发器「${trigger.title}」已删除`);
    } catch (err) {
      toast.error(toMessage(err), 5000);
    }
  };

  const openBindings = (trigger: WorkflowTrigger) => {
    setBindingTarget(trigger);
    setBindingQuery("");
    setBindingWorkflowIds(
      bindings
        .filter((binding) => binding.triggerId === trigger.id)
        .map((binding) => binding.workflowId),
    );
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
      toast.success(`已更新「${bindingTarget.title}」的绑定`);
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
        title="触发器"
        hue="blue"
        count={triggers.length}
        countSuffix=" 个"
        icon={<Zap className="h-4 w-4" />}
        actions={
          <Button
            variant="primary"
            onClick={() => setEditing("new")}
            icon={<Plus className="h-4 w-4" />}
          >
            新建触发器
          </Button>
        }
      />

      <PageBody>
        {loading ? (
          <SkeletonCardGrid label="正在加载触发器" />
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
        title={bindingTarget ? `绑定工作流 · ${bindingTarget.title}` : "绑定工作流"}
        width="md"
        description="勾选要由这个触发器定时启动的工作流；一个触发器可以驱动多条工作流。"
      >
        {workflows.length === 0 ? (
          <EmptyBlock
            icon={<WorkflowIcon />}
            title="还没有工作流"
            description="先创建一个工作流，再回来绑定。"
          />
        ) : (
          <>
            <SearchInput
              value={bindingQuery}
              onChange={setBindingQuery}
              placeholder="搜索工作流名称或说明"
              size="sm"
              widthClass="w-full"
              className="mb-2"
            />
            {filteredWorkflows.length === 0 ? (
              <p className="py-6 text-center ui-type-note text-text-muted">
                没有匹配「{bindingQuery.trim()}」的工作流
              </p>
            ) : (
              <div className="max-h-[320px] space-y-1.5 overflow-y-auto pr-0.5">
                {filteredWorkflows.map((workflow) => {
                  const selected = bindingWorkflowIds.includes(workflow.id);
                  return (
                    <label
                      key={workflow.id}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 transition-colors ${
                        selected
                          ? "border-accent/50 bg-selected"
                          : "border-border bg-surface-2/40 hover:bg-surface-hover"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleBinding(workflow.id)}
                        className="h-4 w-4 shrink-0"
                        style={{ accentColor: "var(--c-accent)" }}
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
          <Button onClick={() => setBindingTarget(null)}>取消</Button>
          <Button
            variant="primary"
            onClick={() => void saveBindings()}
            disabled={workflows.length === 0}
            loading={bindingSaving}
          >
            保存
          </Button>
        </DialogActions>
      </Dialog>
    </Page>
  );
}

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
  const enabled = trigger.enabled;

  return (
    <article className={`${CARD_SHELL} border-l-2 border-l-accent/50`}>
      {/* 头部：与其它资产卡片同构 —— 图标底座 + 标题 + 右上角开关 */}
      <div className="flex min-w-0 items-start gap-3">
        <span
          className={`${cardIconTile("accent")} ${
            enabled ? "" : "opacity-45"
          }`}
        >
          <Zap className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1 overflow-hidden">
          <div className="flex min-w-0 items-start justify-between gap-2">
            <h3
              className={`${CARD_TITLE} ${
                enabled ? "text-text" : "text-text-secondary"
              }`}
              title={trigger.title}
            >
              {trigger.title}
            </h3>
            <span
              className={pending ? "pointer-events-none opacity-50" : ""}
              aria-busy={pending || undefined}
            >
              <Toggle
                checked={enabled}
                onChange={(next) => {
                  if (!pending) onToggle(next);
                }}
                label={`启用触发器 ${trigger.title}`}
              />
            </span>
          </div>
        </div>
      </div>

      <p className={`mt-2.5 ${CARD_DESCRIPTION}`}>
        {trigger.description || "暂无说明"}
      </p>

      {/*
        调度槽：触发器的核心读数不是「规则」，而是「下次什么时候跑」。
        规则做标签，时间做成这张卡里唯一的一级读数；凹陷材质与卡片抬起区分。
      */}
      <div className="ui-well mt-3 rounded-lg px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1.5 ui-type-sub text-text-muted">
            <AlarmClock className="h-3.5 w-3.5 shrink-0 text-accent" />
            <span className="truncate">
              {describeTriggerSchedule(trigger.schedule)}
            </span>
          </span>
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 ui-type-sub ${
              enabled ? "text-accent" : "text-text-muted"
            }`}
          >
            <span
              aria-hidden
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                enabled ? "bg-accent" : "bg-text-muted/30"
              }`}
            />
            {pending ? "切换中…" : enabled ? "启用中" : "已停用"}
          </span>
        </div>
        <div className="mt-1.5 flex min-w-0 items-baseline gap-2">
          <span className="shrink-0 ui-type-sub text-text-muted">
            下次执行
          </span>
          <span
            className={`min-w-0 truncate ${
              enabled
                ? "ui-type-title tabular-nums text-text"
                : "ui-type-body text-text-muted"
            }`}
          >
            {enabled
              ? formatFireTime(trigger.nextFireAt) ?? "待计算"
              : "停用期间不会触发"}
          </span>
        </div>
      </div>

      {trigger.lastError && (
        <p
          className="mt-2 line-clamp-2 break-words rounded-md bg-error-bg/60 px-2 py-1 ui-type-note text-error"
          title={trigger.lastError}
        >
          最近一次触发失败：{trigger.lastError}
        </p>
      )}

      {/* 已绑定的工作流：直接显示在卡片上，不用点开绑定弹窗才能确认 */}
      <div className="mt-3 flex min-w-0 flex-wrap items-center gap-1.5">
        <WorkflowIcon className="h-3.5 w-3.5 shrink-0 text-text-muted" />
        {workflowNames.length > 0 ? (
          <>
            {workflowNames.slice(0, 3).map((name) => (
              <Pill
                key={name}
                variant="neutral"
                maxWidth="max-w-[140px]"
                title={name}
              >
                {name}
              </Pill>
            ))}
            {workflowNames.length > 3 && (
              <span className="ui-type-sub text-text-muted">
                +{workflowNames.length - 3}
              </span>
            )}
          </>
        ) : (
          <span className="ui-type-sub text-text-muted">尚未绑定工作流</span>
        )}
      </div>

      <div className={CARD_FOOTER}>
        <span className="min-w-0 truncate">
          {trigger.lastFiredAt !== null
            ? `上次触发 ${formatFireTime(trigger.lastFiredAt)}`
            : "从未触发"}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            size="xs"
            onClick={onBind}
            title="绑定工作流"
            icon={<WorkflowIcon className="h-3.5 w-3.5" />}
          >
            绑定
          </Button>
          <Button
            size="xs"
            onClick={onEdit}
            title="编辑触发器"
            icon={<Pencil className="h-3.5 w-3.5" />}
          >
            编辑
          </Button>
          <IconButton
            size="xs"
            tone="danger"
            icon={<Trash2 className="h-3.5 w-3.5" />}
            label="删除触发器"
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
      ? `请输入 ${TRIGGER_INTERVAL_MIN} - ${TRIGGER_INTERVAL_MAX} 之间的整数分钟`
      : null;
  const timeError =
    kind !== "interval" && !/^\d{2}:\d{2}$/.test(time)
      ? "请选择触发时刻"
      : null;
  const weekdaysError =
    kind === "weekly" && weekdays.length === 0 ? "至少选择一天" : null;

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
      setTitleError("请填写标题");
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
  const requestClose = async () => {
    if (busy) return;
    if (!dirty) {
      onClose();
      return;
    }
    const confirmed = await confirmDialog({
      title: "放弃未保存的修改？",
      message: "触发器配置尚未保存，关闭后将丢失。",
      confirmLabel: "放弃修改",
      tone: "danger",
    });
    if (confirmed) onClose();
  };

  const kindHint =
    KIND_OPTIONS.find((item) => item.kind === kind)?.hint ?? "";

  return (
    <Dialog
      open={open}
      onClose={onClose}
      requestClose={requestClose}
      title={trigger ? "编辑触发器" : "新建触发器"}
      width="md"
    >
        <div className="space-y-3">
          <Field
            label="标题"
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
              placeholder="例如：每日站会汇总"
              className={titleError ? "border-error" : ""}
            />
          </Field>

          <Field label="描述" hint="说明这条触发器在什么场景下使用，便于团队辨认。">
            <TextArea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={2}
              placeholder="例如：每天上班前汇总昨天的待办与风险"
              className="resize-none"
            />
          </Field>

          <div>
            <div className="mb-1.5 ui-type-label text-text-secondary">
              定时方式
            </div>
            <OptionChips
              mode="single"
              variant="rect"
              items={KIND_OPTIONS.map((option) => ({
                id: option.kind,
                label: option.label,
              }))}
              selected={kind}
              onSelect={(id) => setKind(id as ScheduleKind)}
            />
            <p className="mt-1 ui-type-note text-text-muted">{kindHint}</p>
          </div>

          {kind === "interval" ? (
            <Field
              label="每隔多少分钟"
              hint={`范围 ${TRIGGER_INTERVAL_MIN} - ${TRIGGER_INTERVAL_MAX} 分钟；应用运行期间按此间隔循环触发。`}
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
                <span className="ui-type-body text-text-muted">分钟</span>
              </div>
              {minutesError && (
                <p className="mt-1.5 ui-type-note text-error" role="alert">
                  {minutesError}
                </p>
              )}
              <OptionChips
                mode="single"
                size="sm"
                className="mt-2"
                items={INTERVAL_PRESETS.map((preset) => ({
                  id: preset,
                  label: preset >= 60 ? `${preset / 60} 小时` : `${preset} 分钟`,
                }))}
                selected={minutes}
                onSelect={(id) => setMinutes(Number(id))}
              />
            </Field>
          ) : (
            <>
              {kind === "weekly" && (
                <div>
                  <div className="mb-1.5 ui-type-label text-text-secondary">
                    星期
                  </div>
                  <OptionChips
                    mode="multi"
                    size="md"
                    items={TRIGGER_WEEKDAYS.map((day) => ({
                      id: day.value,
                      label: day.label,
                    }))}
                    selected={weekdays}
                    onToggle={(id) => toggleWeekday(Number(id))}
                  />
                  {weekdaysError && (
                    <p className="mt-1 ui-type-note text-error" role="alert">
                      {weekdaysError}
                    </p>
                  )}
                </div>
              )}

              <Field label="触发时刻" hint="使用本机时间；应用需保持运行。">
                <div className="w-36">
                  <TextInput
                    type="time"
                    value={time}
                    aria-invalid={timeError ? true : undefined}
                    onChange={(event) => setTime(event.target.value)}
                    className={timeError ? "border-error" : ""}
                  />
                </div>
                {timeError && (
                  <p className="mt-1.5 ui-type-note text-error" role="alert">
                    {timeError}
                  </p>
                )}
              </Field>
            </>
          )}

          <div className="flex items-center justify-between rounded-lg bg-surface-2/40 px-3 py-2.5">
            <div className="min-w-0">
              <p className="ui-type-body font-medium text-text">启用触发器</p>
              <p className="mt-0.5 ui-type-note text-text-muted">
                停用后保留配置，但不会自动启动工作流
              </p>
            </div>
            <Toggle
              checked={enabled}
              onChange={setEnabled}
              label="启用触发器"
            />
          </div>

          {minutesError || timeError || weekdaysError ? (
            <div
              className="flex items-center gap-1.5 rounded-lg border border-error/30 bg-error-bg px-3 py-2 ui-type-note text-error"
              role="alert"
            >
              <Repeat className="h-3.5 w-3.5 shrink-0" />
              请先修正上方标红的定时设置再保存
            </div>
          ) : (
            <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-2/40 px-3 py-2 ui-type-note text-text-secondary">
              <Repeat className="h-3.5 w-3.5 shrink-0 text-accent" />
              将按「{describeTriggerSchedule(schedule)}」触发
            </div>
          )}
        </div>

        <DialogActions>
          <Button onClick={() => void requestClose()} disabled={busy}>
            取消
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
            保存
          </Button>
        </DialogActions>
    </Dialog>
  );
}

// ============================================================================
// 空态与格式化
// ============================================================================

function EmptyTriggers() {
  const steps = [
    {
      icon: AlarmClock,
      title: "设置时间",
      description: "每天、每周或按固定间隔",
    },
    {
      icon: WorkflowIcon,
      title: "绑定工作流",
      description: "一个触发器可驱动多条",
    },
    {
      icon: Play,
      title: "自动运行",
      description: "应用保持运行即可",
    },
  ];

  return (
    <EmptyState
      hue="blue"
      icon={<Zap />}
      title="让工作流按时自己跑起来"
      description="设置每天几点、每周哪几天或每隔多久触发，再把工作流绑上去；到点后自动启动。"
    >
      <div className="mt-6 grid grid-cols-1 gap-2.5 text-left sm:grid-cols-3">
        {steps.map(({ icon: Icon, title, description }) => (
          <div
            key={title}
            className="rounded-lg border border-border bg-surface/60 p-3"
          >
            <span className="grid h-8 w-8 place-items-center text-text-muted">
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
function formatFireTime(timestamp: number | null): string | null {
  if (timestamp === null) return null;
  const clock = formatHm(timestamp);
  const now = Date.now();

  if (isSameDay(timestamp, now)) return `今天 ${clock}`;

  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (isSameDay(timestamp, tomorrow.getTime())) return `明天 ${clock}`;

  const date = new Date(timestamp);
  return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${clock}`;
}
