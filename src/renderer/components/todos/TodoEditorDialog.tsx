/**
 * 待办编辑弹窗
 *
 * 新建与编辑共用：标题必填，其余字段都可以留空。
 * 弹窗只负责收集草稿，保存成功与否由调用方决定（失败时保持打开）。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { TodoDraft, TodoItem, TodoPriority } from "@shared/types";
import { Dialog, DialogActions } from "../ui/Dialog";
import { Button } from "../ui/Button";
import { Field, TextArea, TextInput } from "../ui/Field";
import { OptionChips } from "../ui/OptionChips";
import { TagInput } from "./TagInput";
import {
  composeDueAt,
  formatDateLabel,
  priorityOptions,
  toDateInputValue,
  toTimeInputValue,
} from "./todoUtils";
import { useT } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
import { toast } from "../../stores/toast";
import { useUnsavedGuard } from "../../lib/unsaved-guard";
import { useDiscardGuard } from "../../hooks/useDiscardGuard";
import { toMessage } from "../../lib/utils";

interface TodoEditorDialogProps {
  open: boolean;
  /** null 表示新建 */
  todo: TodoItem | null;
  /** 已有标签，供补全 */
  suggestions: string[];
  /** 新建时的默认截止日期（日历选中某天时传入） */
  defaultDueAt?: number | null;
  onClose: () => void;
  onSubmit: (draft: TodoDraft) => Promise<void>;
}

export function TodoEditorDialog({
  open,
  todo,
  suggestions,
  defaultDueAt = null,
  onClose,
  onSubmit,
}: TodoEditorDialogProps) {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [priority, setPriority] = useState<TodoPriority>("normal");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);
  /** 打开时的表单快照：用于判断是否有未保存修改 */
  const initialRef = useRef<string>("");

  // 每次打开时用当前条目重置表单，避免残留上一条的内容
  useEffect(() => {
    if (!open) return;
    const dueAt = todo ? todo.dueAt : defaultDueAt;
    const initial = {
      title: todo?.title ?? "",
      note: todo?.note ?? "",
      priority: todo?.priority ?? "normal",
      // 编辑时严格使用条目自身的日期；新建时才采用日历选中的日期
      dueDate: toDateInputValue(dueAt),
      dueTime: toTimeInputValue(dueAt),
      tags: todo?.tags ?? [],
    };
    setTitle(initial.title);
    setNote(initial.note);
    setPriority(initial.priority);
    setDueDate(initial.dueDate);
    setDueTime(initial.dueTime);
    setTags(initial.tags);
    setBusy(false);
    setTitleError(null);
    initialRef.current = JSON.stringify(initial);
  }, [open, todo, defaultDueAt]);

  const dirty = useMemo(() => {
    if (!open) return false;
    const current = JSON.stringify({
      title,
      note,
      priority,
      dueDate,
      dueTime,
      tags,
    });
    return current !== initialRef.current;
  }, [open, title, note, priority, dueDate, dueTime, tags]);

  useUnsavedGuard({
    id: "todo-editor",
 label: todo ? t("todos.editor.titleEdit") : t("todos.editor.titleNew"),
    dirty: dirty && !busy,
  });

  /** 遮罩 / Esc / 取消按钮：有未保存修改时先确认，避免误触丢内容 */
  const requestClose = useDiscardGuard({
    busy,
    dirty,
    message: t("todos.editor.discardMessage"),
    onClose,
  });

  const submit = async () => {
    const value = title.trim();
    if (!value) {
      setTitleError(t("todos.editor.titleRequired"));
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      await onSubmit({
        title: value,
        note: note.trim(),
        priority,
        dueAt: composeDueAt(dueDate, dueTime),
        tags,
      });
    } catch (err) {
      toast.error(toMessage(err), 5000);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      requestClose={requestClose}
      title={
        todo ? t("todos.editor.titleEdit") : t("todos.editor.titleNew")
      }
      width="md"
    >
      <div className="space-y-3">
        <Field
          label={t("todos.editor.contentLabel")}
          required
          hint={
            titleError ? (
              <span className="text-error">{titleError}</span>
            ) : undefined
          }
        >
          <TextInput
            autoFocus
            aria-invalid={titleError ? true : undefined}
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              if (titleError && event.target.value.trim()) setTitleError(null);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === "Enter") void submit();
            }}
                       placeholder={t("todos.editor.titlePlaceholder")}
          />
        </Field>

 <Field
          label={t("todos.editor.noteLabel")}
          hint={t("todos.editor.noteHint")}
        >
          <TextArea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            placeholder={t("todos.editor.notePlaceholder")}
            className="resize-none"
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label={t("todos.editor.priorityLabel")}>
            <OptionChips
              mode="single"
              variant="rect"
              size="md"
              items={priorityOptions(locale)}
              selected={priority}
              onSelect={(id) => setPriority(id as TodoPriority)}
            />
          </Field>

          <Field
            label={t("todos.editor.dueLabel")}
            hint={t("todos.editor.dueHint")}
          >
            <div className="flex items-center gap-2">
              <TextInput
                type="date"
                value={dueDate}
                onChange={(event) => {
                  const next = event.target.value;
                  setDueDate(next);
                  if (!next) setDueTime("");
                }}
                className="min-w-0 flex-1"
              />
              <TextInput
                type="time"
                value={dueTime}
                aria-label={t("todos.editor.timeAria")}
                disabled={!dueDate}
                onChange={(event) => setDueTime(event.target.value)}
                className="w-28 shrink-0 disabled:cursor-not-allowed disabled:opacity-50"
              />
            </div>
          </Field>
        </div>

        <Field label={t("todos.editor.tagsLabel")}>
          <TagInput
            value={tags}
            onChange={setTags}
            suggestions={suggestions}
          />
        </Field>

        {todo && (
          <p className="ui-type-sub text-text-muted">
            {t("todos.editor.createdAt", {
              date: formatDateLabel(todo.createdAt, Date.now(), locale),
            })}
          </p>
        )}
      </div>

      <DialogActions>
        <Button onClick={() => void requestClose()} disabled={busy}>
          {t("common.cancel")}
        </Button>
        <Button
          variant="primary"
          loading={busy}
          disabled={!title.trim()}
          onClick={() => void submit()}
        >
 {t("common.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
