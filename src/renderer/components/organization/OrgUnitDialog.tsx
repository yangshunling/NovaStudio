/**
 * 新建 / 编辑部门弹窗：部门名称与上级组织（编辑时排除自身与子部门，防止成环）
 */

import { useMemo, useState } from "react";
import type { OrgUnit } from "@shared/types";
import { errorMessage } from "@shared/error";
import { useT } from "../../i18n";
import { useOrgStore } from "../../stores/org";
import { Button } from "../ui/Button";
import { Dialog, DialogActions } from "../ui/Dialog";
import { Field, TextInput } from "../ui/Field";
import { Select, type SelectOption } from "../ui/Select";
import { descendantUnitIds, unitDepth } from "./OrgTreeModel";

/** 弹窗目标：新建时带预设上级，编辑时带待编辑部门 */
export type OrgUnitDialogTarget =
  | { mode: "create"; parentId: string }
  | { mode: "edit"; unit: OrgUnit };

export function OrgUnitDialog({
  target,
  company,
  units,
  onClose,
}: {
  target: OrgUnitDialogTarget;
  company: OrgUnit;
  units: OrgUnit[];
  onClose: () => void;
}) {
  const t = useT();
  const createUnit = useOrgStore((s) => s.createUnit);
  const updateUnit = useOrgStore((s) => s.updateUnit);

  const editingUnit = target.mode === "edit" ? target.unit : null;
  const [name, setName] = useState(editingUnit?.name ?? "");
  const [parentId, setParentId] = useState(
    target.mode === "edit"
      ? (target.unit.parentId ?? company.id)
      : target.parentId,
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const parentOptions: SelectOption[] = useMemo(() => {
    const excluded = editingUnit
      ? descendantUnitIds(units, editingUnit.id)
      : null;
    return [
      {
        value: company.id,
        label: t("org.newUnit.parentRoot", { company: company.name }),
      },
      ...units
        .filter((unit) => !excluded?.has(unit.id))
        .map((unit) => ({
          value: unit.id,
          label:
            "— ".repeat(Math.max(0, unitDepth(units, unit) - 1)) + unit.name,
        })),
    ];
  }, [company.id, company.name, units, editingUnit, t]);

  const handleSubmit = async () => {
    if (saving) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError(t("org.error.nameEmpty"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const nextParentId = parentId || company.id;
      if (target.mode === "edit") {
        await updateUnit({
          id: target.unit.id,
          name: trimmed,
          parentId: nextParentId,
        });
      } else {
        await createUnit(trimmed, nextParentId);
      }
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={
        target.mode === "edit"
          ? t("org.unit.editTitle")
          : t("org.newUnit.title")
      }
      description={
        target.mode === "edit" ? t("org.unit.editDesc") : t("org.newUnit.sub")
      }
      width="sm"
    >
      <div className="flex flex-col gap-3">
        <Field label={t("org.newUnit.name")} required>
          <TextInput
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setError(null);
            }}
            placeholder={t("org.newUnit.namePlaceholder")}
            maxLength={60}
            autoFocus
            onKeyDown={(event) => {
              if (event.key === "Enter") void handleSubmit();
            }}
          />
        </Field>
        <Field label={t("org.newUnit.parent")}>
          <Select
            value={parentId || company.id}
            onChange={setParentId}
            options={parentOptions}
            aria-label={t("org.newUnit.parent")}
            className="ui-ring h-control-lg w-full rounded-lg bg-input-bg px-2.5 text-text ui-type-body"
          />
        </Field>
        {error && (
          <div className="rounded-lg border border-warning/30 bg-warning-bg px-2.5 py-1.5 ui-type-sub text-warning">
            {error}
          </div>
        )}
      </div>
      <DialogActions>
        <Button variant="ghost" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button
          variant="primary"
          loading={saving}
          onClick={() => void handleSubmit()}
        >
          {target.mode === "edit"
            ? t("common.save")
            : t("org.newUnit.confirm")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
