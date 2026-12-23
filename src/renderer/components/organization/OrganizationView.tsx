/**
 * 智能组织视图
 *
 * 两个视图：树状视图（按汇报线排布，支持缩放 / 平移 / 拖拽改上级）与列表视图
 * （按公司 → 部门 → 成员展开）。左侧组织导航（公司 / 部门树 + 待归属员工），
 * 点击成员打开右侧抽屉调整所属组织与直接上级；部门与公司弹窗独立成组件。
 */

import { useEffect, useState } from "react";
import {
  Building2,
  ChevronRight,
  ListTree,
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
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { Spinner } from "../ui/Spinner";
import { EmptyState, ErrorState } from "../ui/EmptyState";
import { usePersistentState } from "../../hooks/usePersistentState";
import { OrgTreeList } from "./OrgTreeList";
import { OrgChart } from "./OrgChart";
import { descendantUnitIds, unitPath } from "./OrgTreeModel";
import { OrgNav } from "./OrgNav";
import { OrgMemberDrawer } from "./OrgMemberDrawer";
import { OrgUnitDialog, type OrgUnitDialogTarget } from "./OrgUnitDialog";
import { OrgCompanyDialog } from "./OrgCompanyDialog";

type OrgViewMode = "map" | "list";

export function OrganizationView() {
  const t = useT();
  const summary = useOrgStore((s) => s.summary);
  const loading = useOrgStore((s) => s.loading);
  const error = useOrgStore((s) => s.error);
  const load = useOrgStore((s) => s.load);
  const deleteUnitAction = useOrgStore((s) => s.deleteUnit);
  const placeEmployee = useOrgStore((s) => s.placeEmployee);

  const [viewMode, setViewMode] = usePersistentState<OrgViewMode>(
    "nova-org-view-mode",
    "map",
    {
      parse: (raw) => (raw === "list" ? "list" : "map"),
      serialize: (value) => value,
    },
  );
  const [focusUnitId, setFocusUnitId] = useState<string | null>(null);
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
  const focusedUnit =
    readySummary && focusUnitId
      ? (readySummary.units.find((unit) => unit.id === focusUnitId) ?? null)
      : null;
  const focusScope =
    readySummary && focusedUnit
      ? descendantUnitIds(readySummary.units, focusedUnit.id)
      : null;
  const focusMemberCount = focusScope
    ? orgEmployees.filter(
        (employee) => employee.orgUnitId && focusScope.has(employee.orgUnitId),
      ).length
    : 0;

  const openCreateCompanyDialog = () => {
    setCompanyDialog("create");
  };

  const openCompanyDialog = () => {
    if (!readySummary) return;
    setCompanyDialog("edit");
  };

  const openNewUnitDialog = (parentId?: string) => {
    if (!readySummary) return;
    setUnitDialog({
      mode: "create",
      parentId: parentId ?? readySummary.company.id,
    });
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
      if (focusUnitId === unit.id) setFocusUnitId(null);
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
    void placeEmployee({
      employeeId,
      orgUnitId: employee.orgUnitId || manager.orgUnitId,
      managerId,
    })
      .then(() =>
        toast.success(
          t("org.drawer.savedManager", {
            name: employee.name,
            manager: manager.name,
          }),
        ),
      )
      .catch((err) => toast.error(errorMessage(err)));
  };

  const handleDropUnit = (employeeId: string, unitId: string) => {
    if (!readySummary) return;
    const employee = readySummary.employees.find((item) => item.id === employeeId);
    const unit =
      unitId === readySummary.company.id
        ? readySummary.company
        : readySummary.units.find((item) => item.id === unitId);
    if (!employee || !unit) return;
    void placeEmployee({
      employeeId,
      orgUnitId: unitId,
      managerId: employee.managerId ?? null,
    })
      .then(() =>
        toast.success(
          t("org.drawer.savedUnit", {
            name: employee.name,
            unit: unit.name,
          }),
        ),
      )
      .catch((err) => toast.error(errorMessage(err)));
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
          <OrgNav
            summary={readySummary}
            focusUnitId={focusUnitId}
            query={query}
            onQueryChange={setQuery}
            onFocus={setFocusUnitId}
            onSelectEmployee={setSelectedId}
            onNewSubUnit={(parentId) => openNewUnitDialog(parentId)}
            onEditUnit={openEditUnitDialog}
            onDeleteUnit={(unit) => void handleDeleteUnit(unit)}
            onEditCompany={openCompanyDialog}
          />

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border px-4">
              <div className="flex min-w-0 items-center gap-1.5 ui-type-note text-text-muted">
                {readySummary && focusedUnit ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setFocusUnitId(null)}
                      className="rounded-md px-1 py-0.5 hover:bg-surface-hover hover:text-text"
                    >
                      {readySummary.company.name}
                    </button>
                    {unitPath(readySummary.units, focusedUnit).map((name, index) => (
                      <span key={`${name}-${index}`} className="flex items-center gap-1.5">
                        <ChevronRight className="h-3 w-3 text-text-faint" aria-hidden />
                        <span className="font-medium text-text">{name}</span>
                      </span>
                    ))}
                    <span className="ml-1 ui-type-sub text-text-faint">
                      {t("org.memberCount", { count: focusMemberCount })}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="font-medium text-text">
                      {t("org.crumb.all")}
                    </span>
                    <span className="ml-1 ui-type-sub text-text-faint">
                      {t("org.crumb.summary", {
                        count: orgEmployees.length,
                        units: readySummary.units.length,
                      })}
                    </span>
                  </>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <SegmentedTabs<OrgViewMode>
                  size="md"
                  className="h-10 items-stretch [&_[data-slot=segmented-tab]]:px-4"
                  options={[
                    {
                      id: "map",
                      label: t("org.view.map"),
                      icon: <Network className="h-3.5 w-3.5" />,
                    },
                    {
                      id: "list",
                      label: t("org.view.list"),
                      icon: <ListTree className="h-3.5 w-3.5" />,
                    },
                  ]}
                  value={viewMode}
                  onChange={setViewMode}
                />
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Plus className="h-3.5 w-3.5" />}
                  onClick={() => openNewUnitDialog(focusUnitId ?? undefined)}
                >
                  {t("org.toolbar.newUnit")}
                </Button>
              </div>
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
                {viewMode === "list" ? (
                  <OrgTreeList
                    summary={readySummary}
                    focusUnitId={focusUnitId}
                    query={query}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    onDropManager={handleDropManager}
                    onDropUnit={handleDropUnit}
                  />
                ) : (
                  <OrgChart
                    summary={readySummary}
                    focusUnitId={focusUnitId}
                    query={query}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    onDropManager={handleDropManager}
                  />
                )}
              </div>
            </div>
            <div className="flex h-8 shrink-0 items-center justify-center gap-1.5 border-t border-border bg-surface/50 ui-type-sub text-text-faint">
              {viewMode === "list" ? t("org.list.hint") : t("org.chart.hint")}
            </div>
          </div>
        </div>
      ) : null}

      {readySummary && selectedEmployee && (
        <OrgMemberDrawer
          key={`${selectedEmployee.id}-${selectedEmployee.orgUnitId ?? ""}-${selectedEmployee.managerId ?? ""}`}
          summary={readySummary}
          employee={selectedEmployee}
          onClose={() => setSelectedId(null)}
          onSaved={(message) => toast.success(message)}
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
