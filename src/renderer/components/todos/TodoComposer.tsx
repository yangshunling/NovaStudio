/**
 * 快速添加待办
 *
 * 视觉上是一条抬起的输入条：左侧圆形加号，右侧「详细」入口。
 * 默认回车即保存；需要备注 / 优先级 / 截止日期 / 标签时展开「详细」，
 * 展开后的字段收在同一块浅色面板里，不破坏整页的留白节奏。
 */

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import type { TodoDraft, TodoPriority } from "@shared/types";
import { Button } from "../ui/Button";
import { TextArea, TextInput } from "../ui/Field";
import { OptionChips } from "../ui/OptionChips";
import { TagInput } from "./TagInput";
import {
  formatDateLabel,
  fromDateInputValue,
  priorityOptions,
  toDateInputValue,
} from "./todoUtils";
import { useT } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
import { startOfDay } from "@shared/time";
import { toast } from "../../stores/toast";
import { toMessage } from "../../lib/utils";

/**
 * 新建待办的默认截止日期。
 *
 * 日历选中某天时用那一天；没有选中日期（默认状态）时落到**今天**。
 * 快速添加只输入标题就回车，不应该产生没有任何日期的条目 —— 否则它会
 * 沉进「无日期」分组，和「今天要做什么」的直觉相反。
 */
function defaultDueFor(selectedDate: number | null): number {
  return selectedDate ?? startOfDay(Date.now());
}

interface TodoComposerProps {
  /** 已有标签，供补全 */
  suggestions: string[];
  /** 日历选中某天时，新待办默认落在这一天 */
  defaultDueAt: number | null;
  onCreate: (draft: TodoDraft) => Promise<void>;
}

export function TodoComposer({
  suggestions,
  defaultDueAt,
  onCreate,
}: TodoComposerProps) {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const inputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [note, setNote] = useState("");
  const [priority, setPriority] = useState<TodoPriority>("normal");
  const [dueDate, setDueDate] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // 日历切换日期时，展开面板里的截止日期跟着切换；未选中日期时显示今天
  useEffect(() => {
    setDueDate(toDateInputValue(defaultDueFor(defaultDueAt)));
  }, [defaultDueAt]);

  const reset = () => {
    setTitle("");
    setNote("");
    setPriority("normal");
    setDueDate(toDateInputValue(defaultDueFor(defaultDueAt)));
    setTags([]);
  };

  const submit = async () => {
    const value = title.trim();
    if (!value || busy) return;
    setBusy(true);
    try {
      await onCreate({
        title: value,
        note: expanded ? note.trim() : "",
        priority: expanded ? priority : "normal",
        // 展开时以日期输入框为准（留空 = 用户显式选择「无日期」）；
        // 收起时日历选中哪天就落在哪天，否则默认今天
        dueAt: expanded
          ? fromDateInputValue(dueDate)
          : defaultDueFor(defaultDueAt),
        tags: expanded ? tags : [],
      });
      reset();
      inputRef.current?.focus();
    } catch (err) {
      toast.error(toMessage(err), 5000);
    } finally {
      setBusy(false);
    }
  };

  const filled = title.trim().length > 0;

  return (
    <div
      className={`overflow-hidden rounded-xl border bg-surface-2/40 transition-colors focus-within:border-accent/60 ${
        expanded ? "border-accent/40" : "border-border"
      }`}
    >
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <span
          className={`grid h-6 w-6 shrink-0 place-items-center transition-colors ${
            filled ? "text-accent" : "text-text-muted"
          }`}
        >
          <Plus className="h-4 w-4" />
        </span>
        <input
          ref={inputRef}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            // 中文输入法选词时回车不能当作提交
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Enter") {
              event.preventDefault();
              void submit();
            } else if (event.key === "Escape" && expanded) {
              setExpanded(false);
            }
          }}
          placeholder={
            defaultDueAt !== null
              ? t("todos.composer.placeholderDay")
              : t("todos.composer.placeholder")
          }
          className="min-w-0 flex-1 bg-transparent ui-type-item text-text outline-none placeholder-text-muted"
        />
        {!expanded && defaultDueAt !== null && (
          <span className="shrink-0 rounded-md border border-border px-1.5 py-0.5 ui-type-sub text-text-muted">
            {t("todos.composer.dueChip", {
              date: formatDateLabel(defaultDueAt, Date.now(), locale),
            })}
          </span>
        )}
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          title={
            expanded
              ? t("todos.composer.collapseInfo")
              : t("todos.composer.expandInfo")
          }
          className={`flex h-7 shrink-0 items-center gap-1 rounded-md px-2 ui-type-note transition-colors hover:bg-surface-hover hover:text-text ${
            expanded ? "text-text" : "text-text-muted"
          }`}
        >
 {expanded
            ? t("todos.composer.collapse")
            : t("todos.composer.expand")}
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${
              expanded ? "rotate-180" : ""
            }`}
          />
        </button>
      </div>

      {expanded && (
        <div className="space-y-3 border-t border-border bg-surface/50 p-3">
          <TextArea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={2}
            placeholder={t("todos.composer.notePlaceholder")}
            className="resize-none"
          />

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <div className="flex items-center gap-2">
              <span className="ui-type-note text-text-muted">
                {t("todos.composer.priority")}
              </span>
              <OptionChips
                mode="single"
                items={priorityOptions(locale)}
                selected={priority}
                onSelect={(id) => setPriority(id as TodoPriority)}
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="ui-type-note text-text-muted">
                {t("todos.composer.due")}
              </span>
              <div className="w-36">
                <TextInput
                  type="date"
                  value={dueDate}
                  onChange={(event) => setDueDate(event.target.value)}
                />
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              loading={busy}
              disabled={!filled}
              onClick={() => void submit()}
              className="ml-auto"
            >
 {t("todos.composer.add")}
            </Button>
          </div>

          <div>
                       <div className="mb-1.5 ui-type-label text-text-secondary">
              {t("todos.composer.tags")}
            </div>
            <TagInput
              value={tags}
              onChange={setTags}
              suggestions={suggestions}
            />
          </div>
        </div>
      )}
    </div>
  );
}
