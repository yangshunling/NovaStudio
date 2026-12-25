/**
 * 智能组织视图
 *
 * 左侧为全员架构树形列表（搜索 + 公司 → 部门 → 成员，支持拖拽换部门 / 换上级），
 * 右侧为汇报线架构图（支持缩放 / 平移 / 拖拽改上级）。点击成员复用数字员工的
 * 完整编辑抽屉；部门与公司弹窗独立成组件。
 */

import { useEffect, useState } from "react";
import {
  Building2,
  Network,
  Plus,
  Settings,
} from "lucide-react";
import type { OrgCompanySummary, OrgUnit } from "@shared/types";
import { errorMessage } from "@shared/error";
import { useT } from "../../i18n";
import { useOrgStore } from "../../stores/org";
import { confirmDialog } from "../../stores/confirm";
import { toast } from "../../stores/toast";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { Page, PageHeader } from "../ui/Page";
import { Spinner } from "../ui/Spinner";
import { SearchInput } from "../ui/SearchInput";
import { EmptyState, ErrorState } from "../ui/EmptyState";
import { OrgTreeList } from "./OrgTreeList";
import { OrgChart } from "./OrgChart";
import { EmployeeDrawer } from "../employees/EmployeeDrawer";
import { OrgUnitDialog, type OrgUnitDialogTarget } from "./OrgUnitDialog";
import { OrgCompanyDialog } from "./OrgCompanyDialog";

export function OrganizationView() {
  const t = useT();
  const summary = useOrgStore((s) => s.summary);
  const loading = useOrgStore((s) => s.loading);
  const error = useOrgStore((s) => s.error);
  const load = useOrgStore((s) => s.load);
  const deleteUnitAction = useOrgStore((s) => s.deleteUnit);
  const updateUnitAction = useOrgStore((s) => s.updateUnit);
  const placeEmployee = useOrgStore((s) => s.placeEmployee);

  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  /** 部门弹窗：新建 / 编辑共用；公司弹窗：编辑 / 引导创建共用 */
  const [unitDialog, setUnitDialog] = useState<OrgUnitDialogTarget | null>(null);
  const [companyDialog, setCompanyDialog] = useState<"create" | "edit" | null>(
    null,
  );

  useEffect(() => {
    // 每次进入都重新拉取：员工档案可能在数字员工页被修改过
    void load(true);
  }, [load]);

  /** 已创建公司的快照：公司非空时各区块统一使用这份窄类型 */
  const readySummary: OrgCompanySummary | null =
    summary && summary.company
      ? (summary as OrgCompanySummary)
      : null;
  const orgEmployees = readySummary
    ? readySummary.employees.filter((employee) => Boolean(employee.orgUnitId))
    : [];
  const selectedEmployee = selectedId
    ? (readySummary?.employees.find((employee) => employee.id === selectedId) ??
      null)
    : null;

  const openCreateCompanyDialog = () => {
    setCompanyDialog("create");
  };

  const openCompanyDialog = () => {
    if (!readySummary) return;
    setCompanyDialog("edit");
  };

  const openNewUnitDialog = (parentId: string) => {
    if (!readySummary) return;
    setUnitDialog({ mode: "create", parentId });
  };

  const openEditUnitDialog = (unit: OrgUnit) => {
    setUnitDialog({ mode: "edit", unit });
  };

  const handleDeleteUnit = async (unit: OrgUnit) => {
    const confirmed = await confirmDialog({
      title: t("org.unit.deleteTitle", { name: unit.name }),
      message: t("org.unit.deleteMessage"),
      confirmLabel: t("common.delete"),
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      await deleteUnitAction(unit.id);
      toast.success(t("org.unit.deleted", { name: unit.name }));
    } catch (err) {
      toast.error(errorMessage(err), 5000);
    }
  };

  const handleDropManager = (employeeId: string, managerId: string) => {
    if (!readySummary) return;
    const employee = readySummary.employees.find((item) => item.id === employeeId);
    const manager = readySummary.employees.find((item) => item.id === managerId);
    if (!employee || !manager) return;
    const previous = {
      orgUnitId: employee.orgUnitId,
      managerId: employee.managerId,
    };
    void placeEmployee({
      employeeId,
      orgUnitId: employee.orgUnitId || manager.orgUnitId,
      managerId,
    })
      .then(() =>
        toast.action(
          t("org.drawer.savedManager", {
            name: employee.name,
            manager: manager.name,
          }),
          {
            label: t("org.drawer.undo"),
            onClick: () => {
              void placeEmployee({
                employeeId,
                orgUnitId: previous.orgUnitId,
                managerId: previous.managerId,
              })
                .then(() => toast.success(t("org.drawer.undoDone")))
                .catch((err) => toast.error(errorMessage(err)));
            },
          },
          { tone: "success", duration: 5000 },
        ),
      )
      .catch((err) => toast.error(errorMessage(err)));
  };

  /** 拖拽成员到部门：调整所属组织（保留原有直接上级，与员工抽屉一致），支持撤销 */
  const handleMoveEmployee = (employeeId: string, unitId: string) => {
    if (!readySummary) return;
    const employee = readySummary.employees.find(
      (item) => item.id === employeeId,
    );
    const targetUnit =
      unitId === readySummary.company.id
        ? readySummary.company
        : readySummary.units.find((item) => item.id === unitId);
    if (!employee || !targetUnit || employee.orgUnitId === unitId) return;
    const previous = {
      orgUnitId: employee.orgUnitId,
      managerId: employee.managerId,
    };
    void placeEmployee({
      employeeId,
      orgUnitId: unitId,
      managerId: employee.managerId,
    })
      .then(() =>
        toast.action(
          t("org.list.movedMember", {
            name: employee.name,
            dept: targetUnit.name,
          }),
          {
            label: t("org.drawer.undo"),
            onClick: () => {
              void placeEmployee({
                employeeId,
                orgUnitId: previous.orgUnitId,
                managerId: previous.managerId,
              })
                .then(() => toast.success(t("org.list.undoDone")))
                .catch((err) => toast.error(errorMessage(err)));
            },
          },
          { tone: "success", duration: 5000 },
        ),
      )
      .catch((err) => toast.error(errorMessage(err), 5000));
  };

  /** 拖拽部门到部门 / 公司：调整上级组织，支持撤销 */
  const handleMoveUnit = (unitId: string, parentId: string) => {
    if (!readySummary) return;
    const unit = readySummary.units.find((item) => item.id === unitId);
    const parent =
      parentId === readySummary.company.id
        ? readySummary.company
        : readySummary.units.find((item) => item.id === parentId);
    if (!unit || !parent || !unit.parentId || unit.parentId === parentId) return;
    const previousParentId = unit.parentId;
    void updateUnitAction({ id: unit.id, name: unit.name, parentId })
      .then(() =>
        toast.action(
          t("org.list.movedUnit", {
            name: unit.name,
            parent: parent.name,
          }),
          {
            label: t("org.drawer.undo"),
            onClick: () => {
              void updateUnitAction({
                id: unit.id,
                name: unit.name,
                parentId: previousParentId,
              })
                .then(() => toast.success(t("org.list.undoDone")))
                .catch((err) => toast.error(errorMessage(err)));
            },
          },
          { tone: "success", duration: 5000 },
        ),
      )
      .catch((err) => toast.error(errorMessage(err), 5000));
  };

  const headerSubtitle = !summary
    ? undefined
    : !readySummary
      ? t("org.boot.headerSub")
      : t("org.header.sub", {
          members: orgEmployees.length,
          units: readySummary.units.length,
        });

  return (
    <Page>
      <PageHeader
        title={readySummary ? readySummary.company.name : t("sidebar.items.organization")}
        hue="blue"
        icon={<Network className="h-4 w-4" />}
        subtitle={headerSubtitle}
        actions={
          readySummary ? (
            <IconButton
              icon={<Settings className="h-4 w-4" />}
              label={t("org.company.title")}
              size="icon"
              onClick={openCompanyDialog}
            />
          ) : undefined
        }
      />

      {!summary && loading ? (
        <div className="flex flex-1 items-center justify-center text-text-muted">
          <Spinner className="h-5 w-5" />
        </div>
      ) : !summary && error ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <ErrorState message={error} onRetry={() => void load(true)} />
        </div>
      ) : summary && !readySummary ? (
        <div className="flex min-h-0 flex-1 items-center justify-center p-6">
          <EmptyState
            icon={<Building2 className="h-5 w-5" />}
            title={t("org.boot.emptyTitle")}
            description={t("org.boot.emptyDesc")}
            action={
              <Button
                variant="primary"
                icon={<Plus className="h-4 w-4" />}
                onClick={openCreateCompanyDialog}
              >
                {t("org.boot.create")}
              </Button>
            }
          />
        </div>
      ) : readySummary ? (
        <div className="flex min-h-0 flex-1">
          <aside className="flex w-[300px] shrink-0 flex-col border-r border-border bg-surface/40">
            <div className="px-3 pb-2 pt-3">
              <SearchInput
                value={query}
                onChange={setQuery}
                placeholder={t("org.search.placeholder")}
                widthClass="w-full"
              />
            </div>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <OrgTreeList
                summary={readySummary}
                query={query}
                selectedId={selectedId}
                onSelect={setSelectedId}
                onNewSubUnit={openNewUnitDialog}
                onEditUnit={openEditUnitDialog}
                onDeleteUnit={(unit) => void handleDeleteUnit(unit)}
                onEditCompany={openCompanyDialog}
                onMoveEmployee={handleMoveEmployee}
                onMoveUnit={handleMoveUnit}
              />
            </div>
            <div className="shrink-0 border-t border-border/70 px-3 py-2 ui-type-sub text-text-faint">
              {t("org.list.hint")}
            </div>
          </aside>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex h-12 shrink-0 items-center gap-1.5 border-b border-border px-4 ui-type-note text-text-muted">
              <span className="font-medium text-text">
                {t("org.crumb.all")}
              </span>
              <span className="ml-1 ui-type-sub text-text-faint">
                {t("org.crumb.summary", {
                  count: orgEmployees.length,
                  units: readySummary.units.length,
                })}
              </span>
            </div>

            <div
              className="relative min-h-0 flex-1 overflow-hidden"
              style={{
                backgroundImage:
                  "radial-gradient(circle at 50% 0%, color-mix(in srgb, var(--c-accent) 8%, transparent) 0%, transparent 46%), radial-gradient(circle, color-mix(in srgb, var(--c-text) 6%, transparent) 1px, transparent 1.2px)",
                backgroundSize: "auto, 22px 22px",
              }}
            >
              <div className="absolute inset-0 flex overflow-hidden">
                <OrgChart
                  summary={readySummary}
                  query={query}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  onDropManager={handleDropManager}
                />
              </div>
            </div>
            <div className="flex h-8 shrink-0 items-center justify-center gap-1.5 border-t border-border bg-surface/50 ui-type-sub text-text-faint">
              {t("org.chart.hint")}
            </div>
          </div>
        </div>
      ) : null}

      {readySummary && selectedEmployee && (
        <EmployeeDrawer
          key={selectedEmployee.id}
          employee={selectedEmployee}
          onClose={() => setSelectedId(null)}
          onSaved={async () => {
            await load(true);
            toast.success(
              t("org.drawer.saved", { name: selectedEmployee.name }),
            );
          }}
        />
      )}

      {readySummary && unitDialog && (
        <OrgUnitDialog
          key={
            unitDialog.mode === "edit"
              ? `edit-${unitDialog.unit.id}`
              : `create-${unitDialog.parentId}`
          }
          target={unitDialog}
          company={readySummary.company}
          units={readySummary.units}
          onClose={() => setUnitDialog(null)}
        />
      )}

      {companyDialog === "edit" && readySummary && (
        <OrgCompanyDialog
          mode="edit"
          companyName={readySummary.company.name}
          onClose={() => setCompanyDialog(null)}
        />
      )}

      {companyDialog === "create" && (
        <OrgCompanyDialog
          mode="create"
          onClose={() => setCompanyDialog(null)}
        />
      )}
    </Page>
  );
}
