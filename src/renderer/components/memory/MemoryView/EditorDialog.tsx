import type { Dispatch, SetStateAction } from "react";
import {
  Brain,
  Briefcase,
  FolderKanban,
  MoreHorizontal,
  Pin,
} from "lucide-react";
import { MEMORY_CONTENT_MAX_LENGTH } from "@shared/memory";
import type {
  DigitalEmployee,
  MemoryDraft,
  MemoryScopeKind,
  Project,
} from "@shared/types";
import type { TFunction } from "../../../i18n";
import { useDiscardGuard } from "../../../hooks/useDiscardGuard";
import { useUnsavedGuard } from "../../../lib/unsaved-guard";
import { Button } from "../../ui/Button";
import { TextArea } from "../../ui/Field";
import { Dialog, DialogActions } from "../../ui/Dialog";
import { Select } from "../../ui/Select";
import { Toggle } from "../../ui/Toggle";
import {
  IMPORTANCE_VALUES,
  KIND_ICONS,
  SCOPE_ICONS,
  contentLength,
  defaultKindFor,
  handleRadioGroupKeyDown,
  kindDescriptionFor,
  kindLabelFor,
  kindsForScope,
  scopeTitleFor,
  type MemoryEditing,
} from "./shared";

interface EditorDialogProps {
  t: TFunction;
  editing: MemoryEditing;
  draft: MemoryDraft;
  setDraft: Dispatch<SetStateAction<MemoryDraft>>;
  targetKind: MemoryScopeKind;
  targetScopeId: string;
  setTargetScopeId: Dispatch<SetStateAction<string>>;
  saving: boolean;
  projectById: Map<string, Project>;
  employeeById: Map<string, DigitalEmployee>;
  projects: Project[];
  employees: DigitalEmployee[];
  targetMissing: boolean;
  /** 弹窗内是否有未保存的修改 */
  dirty: boolean;
  onChangeTargetKind: (nextKind: MemoryScopeKind) => void;
  onClose: () => void;
  onSave: () => void;
}

export function EditorDialog({
  t,
  editing,
  draft,
  setDraft,
  targetKind,
  targetScopeId,
  setTargetScopeId,
  saving,
  projectById,
  employeeById,
  projects,
  employees,
  targetMissing,
  dirty,
  onChangeTargetKind,
  onClose,
  onSave,
}: EditorDialogProps) {
  // ---- 弹窗派生数据 ----
  const editingItem = editing?.mode === "edit" ? editing.item : null;
  const dialogScopeKind: MemoryScopeKind = editingItem
    ? editingItem.scopeKind
    : targetKind;
  const dialogKinds = kindsForScope(dialogScopeKind);
  const dialogKindInScope = dialogKinds.includes(draft.kind)
    ? draft.kind
    : defaultKindFor(dialogScopeKind);
  const dialogScopeName =
    dialogScopeKind === "project"
      ? (projectById.get(targetScopeId)?.name ?? "")
      : dialogScopeKind === "employee"
        ? (employeeById.get(targetScopeId)?.name ?? "")
        : "";

  const dialogTitle = editingItem
    ? t(
        dialogScopeKind === "project"
          ? "memory.dialog.editTitle.project"
          : dialogScopeKind === "employee"
            ? "memory.dialog.editTitle.employee"
            : "memory.dialog.editTitle",
      )
    : t(
        dialogScopeKind === "project"
          ? "memory.dialog.createTitle.project"
          : dialogScopeKind === "employee"
            ? "memory.dialog.createTitle.employee"
            : "memory.dialog.createTitle",
      );
  const dialogDescription = t(
    dialogScopeKind === "project"
      ? "memory.dialog.description.project"
      : dialogScopeKind === "employee"
        ? "memory.dialog.description.employee"
        : "memory.dialog.description",
  );
  const contentPlaceholder = t(
    dialogScopeKind === "project"
      ? "memory.placeholder.content.project"
      : dialogScopeKind === "employee"
        ? "memory.placeholder.content.employee"
        : "memory.placeholder.content",
  );
  const contentTip = t(
    dialogScopeKind === "project"
      ? "memory.field.contentTip.project"
      : dialogScopeKind === "employee"
        ? "memory.field.contentTip.employee"
        : "memory.field.contentTip",
  );

  const targetOptions =
    targetKind === "project"
      ? projects.map((project) => ({
          value: project.id,
          label: project.name,
          description: project.cwd,
        }))
      : targetKind === "employee"
        ? employees.map((employee) => ({
            value: employee.id,
            label: employee.name,
            description: employee.role,
          }))
        : [];

  const targetSegment: Array<{ kind: MemoryScopeKind; label: string }> = [
    { kind: "global", label: t("memory.dialog.target.global") },
    { kind: "project", label: t("memory.dialog.target.project") },
    { kind: "employee", label: t("memory.dialog.target.employee") },
  ];

  useUnsavedGuard({
    id: "memory-editor",
    label: dialogTitle,
    dirty: editing !== null && dirty && !saving,
  });

  /** 遮罩 / Esc / 关闭按钮：有未保存修改时先确认，避免误触丢失正在写的内容 */
  const requestClose = useDiscardGuard({
    busy: saving,
    dirty,
    message: t("todos.editor.discardMessage"),
    onClose,
  });

  return (
    <Dialog
      open={editing !== null}
      onClose={onClose}
      requestClose={requestClose}
      title={dialogTitle}
      description={dialogDescription}
      width="lg"
    >
      <div className="flex flex-col gap-5">
        {/* 保存目标：新建时可切换作用域并选择具体工作区 / 员工 */}
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface-2 px-3 py-2.5 ui-type-note text-text-secondary">
          <div className="flex flex-wrap items-center gap-2">
            <span className="shrink-0">{t("memory.dialog.target")}</span>
            {editingItem ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-text">
                {dialogScopeKind === "global" ? (
                  <Brain className="h-3.5 w-3.5 text-accent" />
                ) : dialogScopeKind === "project" ? (
                  <FolderKanban className="h-3.5 w-3.5 text-hue-teal" />
                ) : (
                  <Briefcase className="h-3.5 w-3.5 text-hue-amber" />
                )}
                {scopeTitleFor(t, dialogScopeKind)}
                {dialogScopeName ? ` · ${dialogScopeName}` : ""}
              </span>
            ) : (
              <div className="inline-flex gap-0.5 rounded-lg border border-border bg-surface p-0.5">
                {targetSegment.map((item) => {
                  const active = targetKind === item.kind;
                  const Icon = SCOPE_ICONS[item.kind];
                  return (
                    <button
                      key={item.kind}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangeTargetKind(item.kind)}
                      className={`ui-press inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 ui-type-note transition-colors ${
                        active
                          ? "bg-accent-soft font-medium text-accent"
                          : "text-text-secondary hover:text-text"
                      }`}
                    >
                      <Icon className="h-3 w-3" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {!editingItem && targetKind !== "global" && (
            targetOptions.length === 0 ? (
              <p className="ui-type-note text-text-muted">
                {targetKind === "project"
                  ? t("memory.scope.noProjects")
                  : t("memory.scope.noEmployees")}
              </p>
            ) : (
              <Select
                value={targetScopeId}
                onChange={setTargetScopeId}
                options={targetOptions}
                className="ui-ring h-control-lg w-full rounded-input bg-input-bg px-3 ui-type-note text-text"
                minMenuWidth={300}
                aria-label={scopeTitleFor(t, targetKind)}
              />
            )
          )}
        </div>

        {/* 内容：主输入区，标题行右侧直接展示字数 */}
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <label
              htmlFor="memory-content-input"
              className="ui-type-label text-text-secondary"
            >
              {t("memory.field.content")}
              <span className="ml-0.5 text-error">*</span>
            </label>
            <span
              className={`ui-type-note tabular-nums ${
                contentLength(draft.content) >= MEMORY_CONTENT_MAX_LENGTH
                  ? "text-warning"
                  : "text-text-muted"
              }`}
            >
              {contentLength(draft.content)} / {MEMORY_CONTENT_MAX_LENGTH}
            </span>
          </div>
          <TextArea
            id="memory-content-input"
            rows={3}
            autoFocus
            value={draft.content}
            placeholder={contentPlaceholder}
            onChange={(event) => {
              // 按 Unicode 码点截断，与字数统计及宿主校验口径一致；
              // 原生 maxLength 按 UTF-16 码元计，会把 emoji 当成 2 个字符
              const chars = Array.from(event.target.value);
              const content =
                chars.length > MEMORY_CONTENT_MAX_LENGTH
                  ? chars.slice(0, MEMORY_CONTENT_MAX_LENGTH).join("")
                  : event.target.value;
              setDraft((current) => ({ ...current, content }));
            }}
            className="resize-none rounded-xl px-3.5 py-3 leading-relaxed"
          />
          <p className="mt-1.5 ui-type-note text-text-muted">{contentTip}</p>
        </div>

        {/* 分类：卡片式单选，下方说明所选分类含义 */}
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="ui-type-label text-text-secondary">
              {t("memory.field.kind")}
              <span className="ml-0.5 text-error">*</span>
            </span>
          </div>
          <div
            role="radiogroup"
            aria-label={t("memory.field.kind")}
            className="grid grid-cols-2 gap-2 sm:grid-cols-3"
          >
            {dialogKinds.map((kind) => {
              const KindIcon = KIND_ICONS[kind] ?? MoreHorizontal;
              const active = dialogKindInScope === kind;
              return (
                <button
                  key={kind}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  tabIndex={active ? 0 : -1}
                  data-radio-value={kind}
                  onClick={() =>
                    setDraft((current) => ({ ...current, kind }))
                  }
                  onKeyDown={(event) =>
                    handleRadioGroupKeyDown(event, dialogKinds, (nextKind) =>
                      setDraft((current) => ({ ...current, kind: nextKind })),
                    )
                  }
                  className={`ui-press group flex min-w-0 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                    active
                      ? "border-accent/50 bg-accent-soft text-accent"
                      : "border-border bg-surface-2 text-text-secondary hover:border-border-strong hover:bg-surface-hover hover:text-text"
                  }`}
                >
                  <span
                    aria-hidden
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                      active
                        ? "bg-accent/15 text-accent"
                        : "bg-surface-hover text-text-muted group-hover:text-text"
                    }`}
                  >
                    <KindIcon className="h-3.5 w-3.5" />
                  </span>
                  <span className="truncate ui-type-note font-medium">
                    {kindLabelFor(t, dialogScopeKind, kind)}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 ui-type-note text-text-muted">
            {kindDescriptionFor(t, dialogScopeKind, dialogKindInScope)}
          </p>
        </div>

        {/* 重要度：5 档分段按钮 */}
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="ui-type-label text-text-secondary">
              {t("memory.field.importance")}
            </span>
            <span className="ui-type-note text-text-muted">
              {t("memory.field.importanceHint")}
            </span>
          </div>
          <div
            role="radiogroup"
            aria-label={t("memory.field.importance")}
            className="grid grid-cols-5 gap-1.5"
          >
            {[1, 2, 3, 4, 5].map((level) => {
              const active = draft.importance === level;
              return (
                <button
                  key={level}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  tabIndex={active ? 0 : -1}
                  data-radio-value={String(level)}
                  onClick={() =>
                    setDraft((current) => ({
                      ...current,
                      importance: level,
                    }))
                  }
                  onKeyDown={(event) =>
                    handleRadioGroupKeyDown(
                      event,
                      IMPORTANCE_VALUES,
                      (value) =>
                        setDraft((current) => ({
                          ...current,
                          importance: Number(value),
                        })),
                    )
                  }
                  className={`ui-press flex h-10 items-center justify-center gap-1.5 rounded-lg border ui-type-body font-medium tabular-nums transition-colors ${
                    active
                      ? "border-accent/50 bg-accent-soft text-accent"
                      : "border-border bg-surface-2 text-text-secondary hover:border-border-strong hover:bg-surface-hover hover:text-text"
                  }`}
                >
                  {level}
                </button>
              );
            })}
          </div>
        </div>

        {/* 置顶：整行开关卡片 */}
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-2 px-3.5 py-3">
          <div className="flex min-w-0 items-start gap-2.5">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-hover text-accent">
              <Pin className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <div className="ui-type-body font-medium text-text">
                {t("memory.field.pinned")}
              </div>
              <p className="mt-0.5 ui-type-note text-text-muted">
                {t("memory.field.pinnedHint")}
              </p>
            </div>
          </div>
          <Toggle
            checked={draft.pinned}
            onChange={(checked) =>
              setDraft((current) => ({ ...current, pinned: checked }))
            }
            label={t("memory.field.pinned")}
          />
        </div>
      </div>

      <DialogActions>
        <Button onClick={() => void requestClose()} disabled={saving}>
          {t("common.cancel")}
        </Button>
        <Button
          variant="primary"
          loading={saving}
          disabled={!draft.content.trim() || targetMissing}
          onClick={() => onSave()}
        >
          {t("common.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
