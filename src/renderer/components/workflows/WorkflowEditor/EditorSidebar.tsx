import { Bot, Flag, Play, Plus } from "lucide-react";
import type { DigitalEmployee, WorkflowNodeType } from "@shared/types";
import { useT } from "../../../i18n";
import { EmployeeAvatar } from "../../employees/EmployeeAvatar";
import { PaletteItem } from "./PaletteItem";

function EditorSidebar({
  employees,
  onAddNode,
}: {
  employees: DigitalEmployee[];
  onAddNode: (type: WorkflowNodeType, employee?: DigitalEmployee) => void;
}) {
  const t = useT();
  return (
    <aside className="flex w-[var(--c-size-side-panel)] shrink-0 flex-col border-r border-border bg-[var(--c-panel-bg)]">
      <div className="p-4">
        <p className="mb-3 px-1 ui-type-note font-medium text-text-muted">
          {t("workflows.editor.nodesSection")}
        </p>
        <div className="space-y-2">
          <PaletteItem
            icon={<Play className="h-4 w-4" />}
            title={t("workflows.editor.palette.startTitle")}
            description={t("workflows.editor.palette.startDesc")}
            onClick={() => onAddNode("start")}
          />
          <PaletteItem
            icon={<Flag className="h-4 w-4" />}
            title={t("workflows.editor.palette.endTitle")}
            description={t("workflows.editor.palette.endDesc")}
            onClick={() => onAddNode("end")}
          />
          <PaletteItem
            icon={<Bot className="h-4 w-4" />}
            title={t("workflows.editor.palette.nodeTitle")}
            description={t("workflows.editor.palette.nodeDesc")}
            onClick={() => onAddNode("employee")}
          />
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col border-t border-border">
        <div className="flex items-center justify-between px-4 pb-2 pt-4">
          <p className="ui-type-note font-medium text-text-muted">
            {t("workflows.editor.employeesSection")}
          </p>
          <span className="ui-type-sub tabular-nums text-text-muted">
            {employees.length}
          </span>
        </div>
        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {employees.length === 0 ? (
            <p className="px-1.5 py-2 ui-type-note text-text-muted">
              {t("workflows.editor.noEmployees")}
            </p>
          ) : (
            employees.map((employee) => (
              <button
                key={employee.id}
                type="button"
                onClick={() => onAddNode("employee", employee)}
                title={t("workflows.editor.addEmployeeNode", {
                  name: employee.name,
                })}
                className="group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-surface-hover active:scale-[0.99]"
              >
                <EmployeeAvatar employee={employee} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate ui-type-item text-text">
                    {employee.name}
                  </span>
                  <span className="block truncate ui-type-note text-text-muted">
                    {employee.role || t("workflows.editor.noRole")}
                  </span>
                </span>
                <Plus className="h-4 w-4 shrink-0 text-text-muted opacity-0 transition-opacity group-hover:opacity-100" />
              </button>
            ))
          )}
        </div>
      </div>
    </aside>
  );
}

export { EditorSidebar };
