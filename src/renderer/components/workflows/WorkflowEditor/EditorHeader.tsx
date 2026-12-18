import {
  ArrowLeft,
  LayoutGrid,
  Redo2,
  Save,
  Undo2,
} from "lucide-react";
import type { RefObject } from "react";
import type { Project } from "@shared/types";
import { useT } from "../../../i18n";
import { Button } from "../../ui/Button";
import { Select } from "../../ui/Select";

function EditorHeader({
  name,
  onNameChange,
  nameMeasureRef,
  nameWidth,
  dirty,
  workspaces,
  workspaceId,
  onWorkspaceChange,
  error,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onAutoLayout,
  saving,
  onSave,
  onBack,
}: {
  name: string;
  onNameChange: (next: string) => void;
  nameMeasureRef: RefObject<HTMLSpanElement>;
  nameWidth: number;
  dirty: boolean;
  workspaces: Project[];
  workspaceId: string;
  onWorkspaceChange: (next: string) => void;
  error: string | null;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onAutoLayout: () => void;
  saving: boolean;
  onSave: () => void;
  onBack: () => void;
}) {
  const t = useT();
  return (
    <header className="ui-glass relative z-10 flex h-[var(--c-layout-header)] shrink-0 items-center gap-3 border-b border-border px-4">
      <Button
        variant="ghost"
        size="sm"
        icon={<ArrowLeft className="h-4 w-4" />}
        onClick={onBack}
        title={t("workflows.editor.backTitle")}
      >
        {t("workflows.editor.back")}
      </Button>

      <span className="h-5 w-px shrink-0 bg-border" />

      {/* 名称与状态徽标成组，徽标紧跟名称，不随剩余空间漂移 */}
      <div className="relative flex min-w-0 shrink-0 items-center gap-2">
        {/* 用同字号的隐藏文本量出真实宽度；输入框再按这个宽度收缩 */}
        <span
          ref={nameMeasureRef}
          aria-hidden
          className="ui-type-title pointer-events-none invisible absolute whitespace-pre"
        >
          {name || t("workflows.editor.unnamed")}
        </span>

        <input
          value={name}
          onChange={(event) => {
            onNameChange(event.target.value);
          }}
          placeholder={t("workflows.editor.unnamed")}
          style={{ width: nameWidth }}
          className="ui-type-title min-w-0 bg-transparent text-text outline-none placeholder:text-text-muted"
        />

        {dirty && (
          <span
            title={t("workflows.editor.unsavedTitle")}
            className="inline-flex shrink-0 items-center gap-1.5 ui-type-sub text-accent"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            {t("workflows.editor.unsavedBadge")}
          </span>
        )}
      </div>

      {workspaces.length > 0 ? (
        <Select
          value={
            workspaces.some((item) => item.id === workspaceId)
              ? workspaceId
              : ""
          }
          onChange={(next) => {
            onWorkspaceChange(next);
          }}
          className="ui-ring h-8 shrink-0 rounded-lg bg-input-bg px-2.5 ui-type-note text-text transition-colors focus:border-input-border-focus"
          options={[
            {
              value: "",
              label: t("workflows.editor.workspaceUnassignedSelect"),
            },
            ...workspaces.map((item) => ({
              value: item.id,
              label: item.name,
            })),
          ]}
        />
      ) : (
        <span className="shrink-0 ui-type-note text-error">
          {t("workflows.editor.workspaceUnassignedNoWorkspace")}
        </span>
      )}

      <div className="min-w-0 flex-1" />

      {error && (
        <span className="truncate ui-type-note text-error" title={error}>
          {error}
        </span>
      )}

      <Button
        variant="ghost"
        size="sm"
        className="shrink-0 rounded-full text-text-muted"
        icon={<Undo2 className="h-4 w-4" />}
        onClick={onUndo}
        disabled={!canUndo}
        title={t("workflows.editor.undoTitle")}
        aria-label={t("workflows.editor.undo")}
      />
      <Button
        variant="ghost"
        size="sm"
        className="shrink-0 rounded-full text-text-muted"
        icon={<Redo2 className="h-4 w-4" />}
        onClick={onRedo}
        disabled={!canRedo}
        title={t("workflows.editor.redoTitle")}
        aria-label={t("workflows.editor.redo")}
      />

      <Button
        variant="ghost"
        size="sm"
        className="shrink-0 rounded-full"
        icon={<LayoutGrid className="h-4 w-4" />}
        onClick={onAutoLayout}
        title={t("workflows.editor.autoLayoutTitle")}
      >
        {t("workflows.editor.autoLayout")}
      </Button>

      <Button
        variant="ghost"
        size="sm"
        className="shrink-0 rounded-full"
        loading={saving}
        icon={<Save className="h-4 w-4" />}
        onClick={onSave}
      >
        {t("common.save")}
      </Button>
    </header>
  );
}

export { EditorHeader };
