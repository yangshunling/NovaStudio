/**
 * 公司设置弹窗：编辑公司名称（公司不允许删除）
 *
 * mode = "create" 用于无公司时的引导兜底（迁移会内置默认公司，正常不可达）。
 */

import { useState } from "react";
import { Check } from "lucide-react";
import { errorMessage } from "@shared/error";
import { useT } from "../../i18n";
import { useOrgStore } from "../../stores/org";
import { Button } from "../ui/Button";
import { Dialog, DialogActions } from "../ui/Dialog";
import { Field, TextInput } from "../ui/Field";

export function OrgCompanyDialog({
  mode,
  companyName = "",
  onClose,
}: {
  mode: "create" | "edit";
  /** 编辑模式下的当前公司名称 */
  companyName?: string;
  onClose: () => void;
}) {
  const t = useT();
  const createCompany = useOrgStore((s) => s.createCompany);
  const updateCompany = useOrgStore((s) => s.updateCompany);
  const isEdit = mode === "edit";

  const [name, setName] = useState(companyName);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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
      if (isEdit) {
        await updateCompany({ name: trimmed });
      } else {
        await createCompany(trimmed);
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
      title={isEdit ? t("org.company.title") : t("org.boot.dialogTitle")}
      description={isEdit ? t("org.company.sub") : t("org.boot.dialogDesc")}
      width="sm"
    >
      <div className="flex flex-col gap-3">
        <Field label={t("org.company.name")} required>
          <TextInput
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setError(null);
            }}
            placeholder={isEdit ? undefined : t("org.boot.namePlaceholder")}
            maxLength={60}
            autoFocus
            onKeyDown={(event) => {
              if (event.key === "Enter") void handleSubmit();
            }}
          />
        </Field>
        {error && (
          <div className="rounded-lg border border-warning/30 bg-warning-bg px-2.5 py-1.5 ui-type-sub text-warning">
            {error}
          </div>
        )}
        {isEdit && (
          <div className="flex items-start gap-2 rounded-lg border border-border bg-surface-hover/40 px-2.5 py-2 ui-type-sub leading-relaxed text-text-muted">
            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden />
            <span>{t("org.company.info")}</span>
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
          {isEdit ? t("common.save") : t("org.boot.confirm")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
