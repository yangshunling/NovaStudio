/**
 * 触发器页
 *
 * 触发器是「定时启动工作流」的独立配置：在这里统一创建 / 编辑，
 * 再在工作流卡片的右键菜单里绑定。一个触发器可以驱动多条工作流，
 * 一条工作流也可以被多个触发器驱动。
 *
 * 页面只负责定义与状态展示；到点启动的逻辑在主进程 trigger-scheduler。
 */

import { useMemo, useRef, useState } from "react";
import {
  AlarmClock,
  Clock,
  Pencil,
  Plus,
  Trash2,
  Workflow as WorkflowIcon,
  Zap,
} from "lucide-react";
import { ipc } from "../../lib/ipc";
import { toMessage } from "../../lib/utils";
import { useLoad } from "../../hooks/useLoad";
import { useT } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
import { useIpcSubscription } from "../../hooks/useIpcSubscription";
import { usePendingActions } from "../../hooks/usePendingActions";
import { TriggerDialog, EmptyTriggers, formatFireTime } from "./TriggerDialog";
import { EmptyBlock, ErrorState, FilterEmpty } from "../ui/EmptyState";
import { SkeletonCardGrid } from "../ui/Skeleton";
import { Page, PageBody, PageHeader } from "../ui/Page";
import { CARD_FOOTER, CARD_TITLE, cardIconTile } from "../ui/cardStyles";
import { CARD_BASE } from "../asset/AssetUi";
import { Tooltip } from "../ui/Tooltip";
import { StatusDot } from "../ui/StatusDot";
import { Pill } from "../ui/Pill";
import { Notice } from "../ui/Notice";
import { Dialog, DialogActions } from "../ui/Dialog";
import { Checkbox } from "../ui/Checkbox";
import { Toggle } from "../ui/Toggle";
import { toast } from "../../stores/toast";
import { confirmDialog } from "../../stores/confirm";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { SearchInput } from "../ui/SearchInput";
import { describeTriggerSchedule } from "@shared/trigger-schedule";
import type {
  Workflow,
  WorkflowTrigger,
  WorkflowTriggerBinding,
  WorkflowTriggerDraft,
} from "@shared/types";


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
              <StatusDot status={enabled ? "active" : "faint"} size="xs" />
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
        <Notice
          tone="error"
          size="sm"
          className="mt-2"
          bodyClassName="line-clamp-2 break-words"
        >
          {t("triggers.lastError", { error: trigger.lastError })}
        </Notice>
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
