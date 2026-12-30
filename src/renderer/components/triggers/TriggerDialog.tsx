/**
 * 触发器编辑弹窗 / 空态 / 触发时间格式化
 *
 * 从 TriggersView 页面拆出，页面只保留列表与请求编排。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { AlarmClock, Play, Repeat, Workflow as WorkflowIcon, Zap } from "lucide-react";
import { formatHm, isSameDay, pad2 } from "@shared/time";
import type { TranslationKey } from "@shared/i18n";
import type {
  WorkflowTrigger,
  WorkflowTriggerDraft,
  WorkflowTriggerSchedule,
} from "@shared/types";
import {
  describeTriggerSchedule,
  sortWeekdays,
  TRIGGER_INTERVAL_MAX,
  TRIGGER_INTERVAL_MIN,
  TRIGGER_WEEKDAY_VALUES,
} from "@shared/trigger-schedule";
import { useT } from "../../i18n";
import { toMessage } from "../../lib/utils";
import { toast } from "../../stores/toast";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
import { useDiscardGuard } from "../../hooks/useDiscardGuard";
import { EmptyState } from "../ui/EmptyState";
import { OptionChips } from "../ui/OptionChips";
import { Dialog, DialogActions } from "../ui/Dialog";
import { Button } from "../ui/Button";
import { Field, TextArea, TextInput } from "../ui/Field";
import { Toggle } from "../ui/Toggle";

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


export { TriggerDialog, EmptyTriggers, formatFireTime };
