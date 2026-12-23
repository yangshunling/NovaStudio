/**
 * 员工归属抽屉：调整所属组织与直接上级，查看直接下属与职责简介
 */

import { useMemo, useState } from "react";
import { Network } from "lucide-react";
import type { DigitalEmployee, OrgCompanySummary } from "@shared/types";
import { errorMessage } from "@shared/error";
import { useT } from "../../i18n";
import { useOrgStore } from "../../stores/org";
import { Button } from "../ui/Button";
import { Select, type SelectOption } from "../ui/Select";
import { Field } from "../ui/Field";
import {
  Drawer,
  DrawerBody,
  DrawerCloseButton,
  DrawerFooter,
  DrawerHeader,
} from "../ui/Drawer";
import { EmployeeAvatar } from "../employees/EmployeeAvatar";
import {
  deptLabelOf,
  directReports,
  isDescendant,
  unitDepth,
  unitTone,
} from "./OrgTreeModel";

export function OrgMemberDrawer({
  summary,
  employee,
  onClose,
  onSaved,
}: {
  summary: OrgCompanySummary;
  employee: DigitalEmployee;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const t = useT();
  const placeEmployee = useOrgStore((s) => s.placeEmployee);
  const [deptId, setDeptId] = useState(employee.orgUnitId ?? "");
  const [managerId, setManagerId] = useState(employee.managerId ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const deptOptions: SelectOption[] = useMemo(() => {
    const options: SelectOption[] = [
      { value: "", label: t("org.dept.unassigned") },
      { value: summary.company.id, label: t("org.dept.root") },
      ...summary.units.map((unit) => ({
        value: unit.id,
        label:
          "— ".repeat(Math.max(0, unitDepth(summary.units, unit) - 1)) +
          unit.name,
      })),
    ];
    return options;
  }, [summary, t]);

  const managerOptions: SelectOption[] = useMemo(() => {
    const options: SelectOption[] = [
      { value: "", label: t("org.dept.managerNone") },
      ...summary.employees
        .filter(
          (candidate) =>
            Boolean(candidate.orgUnitId) &&
            candidate.id !== employee.id &&
            !isDescendant(summary.employees, candidate.id, employee.id),
        )
        .map((candidate) => ({
          value: candidate.id,
          label: `${candidate.name} · ${candidate.role || "—"}`,
        })),
    ];
    return options;
  }, [summary.employees, employee.id, t]);

  const reports = directReports(summary.employees, employee.id);
  const deptTone = unitTone(summary, employee.orgUnitId);
  const deptName = deptLabelOf(summary, employee);

  const handleSave = async () => {
    if (saving) return;
    if (!deptId && managerId) {
      setError(t("org.error.managerRequiresUnit"));
      return;
    }
    if (managerId && isDescendant(summary.employees, managerId, employee.id)) {
      setError(t("org.error.managerCycle"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const oldManager = employee.managerId;
      await placeEmployee({
        employeeId: employee.id,
        orgUnitId: deptId || null,
        managerId: managerId || null,
      });
      const manager = managerId
        ? summary.employees.find((item) => item.id === managerId)
        : null;
      const message = !deptId
        ? t("org.drawer.savedRemoved", { name: employee.name })
        : manager && managerId !== oldManager
          ? t("org.drawer.savedManager", {
              name: employee.name,
              manager: manager.name,
            })
          : t("org.drawer.saved", { name: employee.name });
      onSaved(message);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Drawer
      onClose={onClose}
      ariaLabel={t("org.drawer.dept")}
      widthClass="w-[min(392px,92vw)]"
    >
      <DrawerHeader>
        <EmployeeAvatar employee={employee} size={44} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate ui-type-title font-semibold text-text">
              {employee.name}
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-2">
            <span className="truncate ui-type-note text-text-secondary">
              {employee.role || "—"}
            </span>
            <span
              className="inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 ui-type-sub leading-4"
              style={{
                color: deptTone,
                borderColor: `color-mix(in srgb, ${deptTone} 26%, transparent)`,
                backgroundColor: `color-mix(in srgb, ${deptTone} 12%, transparent)`,
              }}
            >
              <span
                className="h-1 w-1 rounded-full"
                style={{ backgroundColor: deptTone }}
              />
              {deptName}
            </span>
          </div>
        </div>
        <DrawerCloseButton onClose={onClose} />
      </DrawerHeader>
      <DrawerBody className="flex flex-col gap-4">
        <Field label={t("org.drawer.dept")}>
          <Select
            value={deptId}
            onChange={(next) => {
              setDeptId(next);
              if (!next) setManagerId("");
              setError(null);
            }}
            options={deptOptions}
            aria-label={t("org.drawer.dept")}
            className="ui-ring h-control-lg w-full rounded-lg bg-input-bg px-2.5 text-text ui-type-body"
            minMenuWidth={240}
          />
        </Field>
        <Field
          label={t("org.drawer.manager")}
          hint={t("org.drawer.managerHint")}
        >
          <Select
            value={managerId}
            onChange={(next) => {
              setManagerId(next);
              setError(null);
            }}
            options={managerOptions}
            disabled={!deptId}
            aria-label={t("org.drawer.manager")}
            className="ui-ring h-control-lg w-full rounded-lg bg-input-bg px-2.5 text-text ui-type-body disabled:opacity-50"
            minMenuWidth={240}
          />
        </Field>
        {error && (
          <div className="rounded-lg border border-warning/30 bg-warning-bg px-2.5 py-1.5 ui-type-sub text-warning">
            {error}
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <span className="ui-type-sub font-medium text-text-muted">
            {t("org.drawer.reports")}
          </span>
          <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-border bg-input-bg p-2">
            {reports.length === 0 ? (
              <span className="px-0.5 ui-type-sub text-text-faint">
                {t("org.drawer.reportsEmpty")}
              </span>
            ) : (
              reports.map((report) => (
                <span
                  key={report.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 py-0.5 pl-1 pr-2 ui-type-sub text-text"
                >
                  <EmployeeAvatar employee={report} size={18} />
                  {report.name}
                </span>
              ))
            )}
          </div>
        </div>
        <Field label={t("org.drawer.desc")}>
          <p className="ui-type-note leading-relaxed text-text-secondary">
            {employee.description.trim() || t("org.drawer.descEmpty")}
          </p>
        </Field>
        <div className="flex items-start gap-2 rounded-lg border border-border bg-surface-hover/40 px-2.5 py-2 ui-type-sub leading-relaxed text-text-muted">
          <Network className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-hover" aria-hidden />
          <span>{t("org.drawer.info")}</span>
        </div>
      </DrawerBody>
      <DrawerFooter>
        <Button variant="ghost" onClick={onClose} disabled={saving}>
          {t("common.cancel")}
        </Button>
        <Button variant="primary" onClick={() => void handleSave()} loading={saving}>
          {t("org.drawer.save")}
        </Button>
      </DrawerFooter>
    </Drawer>
  );
}
