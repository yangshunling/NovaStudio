import { Bot, Flag, Play, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { DigitalEmployee, WorkflowNode } from "@shared/types";
import { useT } from "../../../i18n";
import { AssistantIcon } from "../../ui/MessageAvatar";
import { DEFAULT_ASSISTANT } from "../../../lib/default-assistant";
import { EmployeeAvatar } from "../../employees/EmployeeAvatar";
import { SearchInput } from "../../ui/SearchInput";
import { Input, TextArea } from "../../ui/Field";
import { IconAction } from "../../ui/IconAction";
import { Button } from "../../ui/Button";
import { Select } from "../../ui/Select";
import {
  FAILURE_OPTIONS,
  INPUT_CLASS,
  LABEL_CLASS,
  REVIEW_OPTIONS,
  SECTION_TITLE_CLASS,
} from "./constants";
import { IntegerField } from "./IntegerField";
import { OptionChips } from "../../ui/OptionChips";

// ============================================================================
// 节点配置浮层
// ============================================================================

function NodeInspector({
  node,
  employees,
  onPatch,
  onDelete,
  onClose,
}: {
  node: WorkflowNode;
  employees: DigitalEmployee[];
  onPatch: (
    id: string,
    patch: Partial<Pick<WorkflowNode, "name">>,
    configPatch?: Partial<WorkflowNode["config"]>,
  ) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const employee = employees.find((item) => item.id === node.config.employeeId);
  const typeLabel =
    node.type === "start"
      ? t("workflows.editor.inspector.typeStart")
      : node.type === "end"
        ? t("workflows.editor.inspector.typeEnd")
        : employee
          ? t("workflows.editor.inspector.typeEmployee")
          : t("workflows.editor.inspector.typeExecute");
  /** 执行人下拉的本地过滤词：员工较多时直接在 Select 上方筛选 */
  const [employeeQuery, setEmployeeQuery] = useState("");
  useEffect(() => {
    setEmployeeQuery("");
  }, [node.id]);
  const query = employeeQuery.trim().toLowerCase();
  const matchEmployee = (name: string, role: string, id: string) =>
    !query ||
    name.toLowerCase().includes(query) ||
    role.toLowerCase().includes(query) ||
    id === node.config.employeeId;
  const showDefaultOption = matchEmployee(
    DEFAULT_ASSISTANT.name,
    DEFAULT_ASSISTANT.detail,
    "",
  );
  const employeeOptions = [
    ...(showDefaultOption
      ? [
          {
            value: "",
            label: DEFAULT_ASSISTANT.name,
            description: DEFAULT_ASSISTANT.detail,
            icon: <AssistantIcon size={18} />,
          },
        ]
      : []),
    ...employees
      .filter((item) =>
        matchEmployee(
          item.name,
          item.role ||
            (item.enabled
              ? t("workflows.editor.inspector.roleEmployee")
              : t("workflows.editor.inspector.roleDisabled")),
          item.id,
        ),
      )
      .map((item) => ({
        value: item.id,
        label: item.name,
        description:
          item.role ||
          (item.enabled
            ? t("workflows.editor.inspector.roleEmployee")
            : t("workflows.editor.inspector.roleDisabled")),
        icon: <EmployeeAvatar employee={item} size={18} />,
      })),
  ];
  const taskDetailEmpty = node.config.taskDetail.trim() === "";

  return (
    <aside
      // 浮层永远盖在画布之上；阻止指针事件外流，避免任何画布手势误触
      onPointerDown={(event) => event.stopPropagation()}
      style={{ maxHeight: "calc(100% - 32px)" }}
      className="ui-glass-strong ui-ring ui-panel-in absolute right-4 top-4 z-30 flex w-side-panel flex-col overflow-y-auto rounded-xl p-4"
    >
      <div className="mb-4 flex items-center gap-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center text-text-muted">
          {node.type === "start" ? (
            <Play className="h-4 w-4" />
          ) : node.type === "end" ? (
            <Flag className="h-4 w-4" />
          ) : (
            <Bot className="h-4 w-4" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate ui-type-item font-medium text-text">
            {typeLabel}
          </p>
          <p className="truncate ui-type-note text-text-muted">
            {node.name || t("workflows.editor.inspector.unnamedNode")}
          </p>
        </div>
        <IconAction
          icon={<X className="h-4 w-4" />}
          label={t("workflows.editor.inspector.collapse")}
          onClick={onClose}
        />
      </div>

      <label className={LABEL_CLASS}>
        {t("workflows.editor.inspector.nodeName")}
      </label>
      <Input
        size="sm"
        value={node.name}
        onChange={(event) => onPatch(node.id, { name: event.target.value })}
        className="w-full ui-type-note"
      />

      {node.type === "employee" ? (
        <>
          <div className="mt-4 border-t border-border pt-4">
            <label className={LABEL_CLASS}>
              {t("workflows.editor.inspector.executor")}
            </label>
            {employees.length > 3 && (
              <SearchInput
                widthClass="w-full"
                className="mb-2"
                value={employeeQuery}
                onChange={setEmployeeQuery}
                placeholder={t("workflows.editor.inspector.searchExecutorPlaceholder")}
                ariaLabel={t("workflows.editor.inspector.searchExecutor")}
              />
            )}
            <Select
              value={node.config.employeeId ?? ""}
              onChange={(next) =>
                onPatch(node.id, {}, { employeeId: next || null })
              }
              className={INPUT_CLASS}
              options={employeeOptions}
              placeholder={
                employeeOptions.length === 0
                  ? t("workflows.editor.inspector.noMatchingExecutor")
                  : t("workflows.editor.inspector.selectExecutor")
              }
            />

            {node.config.employeeId && !employee && (
              <p className="mt-2 rounded-lg bg-error-bg px-3 py-2 ui-type-note text-error">
                {t("workflows.editor.inspector.employeeMissing")}
              </p>
            )}
            {employee && !employee.enabled && (
              <p className="mt-2 rounded-lg bg-error-bg px-3 py-2 ui-type-note text-error">
                {t("workflows.editor.inspector.employeeDisabled", {
                  name: employee.name,
                })}
              </p>
            )}
            {!node.config.employeeId && (
              <p className="mt-2 ui-type-note text-text-muted">
                {t("workflows.editor.inspector.genericAssistantHint")}
              </p>
            )}
          </div>

          <div className="mt-4 border-t border-border pt-4">
            <label className={SECTION_TITLE_CLASS} htmlFor={`task-detail-${node.id}`}>
              {t("workflows.editor.inspector.taskDetail")}
              <span className="ml-0.5 text-error">*</span>
            </label>
            <TextArea
              id={`task-detail-${node.id}`}
              value={node.config.taskDetail}
              aria-invalid={taskDetailEmpty ? true : undefined}
              onChange={(event) =>
                onPatch(node.id, {}, { taskDetail: event.target.value })
              }
              rows={6}
              placeholder={t("workflows.editor.inspector.taskDetailPlaceholder")}
              className={`resize-none cursor-text rounded-lg px-3 py-2 ui-type-note ${
                taskDetailEmpty ? "border-error" : ""
              }`}
            />
            {taskDetailEmpty && (
              <p className="mt-1.5 ui-type-note text-error">
                {t("workflows.editor.inspector.taskDetailEmpty")}
              </p>
            )}
            <p className="mt-2 ui-type-note text-text-muted">
              {t("workflows.editor.inspector.taskDetailHelp")}
            </p>
          </div>

          {/* 失败策略：节点失败后的走向 */}
          <div className="mt-4 border-t border-border pt-4">
            <p className={SECTION_TITLE_CLASS}>
              {t("workflows.editor.inspector.failureStrategy")}
            </p>
            <OptionChips
              mode="single"
              variant="segmented"
              selected={node.config.failureStrategy}
              items={FAILURE_OPTIONS.map((item) => {
                const Icon = item.icon;
                return {
                  id: item.value,
                  label: t(item.labelKey),
                  icon: <Icon className="h-4 w-4 shrink-0" />,
                };
              })}
              onSelect={(value) =>
                onPatch(node.id, {}, {
                  failureStrategy: value as WorkflowNode["config"]["failureStrategy"],
                })
              }
            />
            <p className="mt-2 ui-type-note text-text-muted">
              {
                t(
                  FAILURE_OPTIONS.find(
                    (item) => item.value === node.config.failureStrategy,
                  )?.hintKey ?? "workflows.editor.failure.stop.hint",
                )
              }
            </p>

            {node.config.failureStrategy === "retry" && (
              <div className="mt-3 flex items-start justify-between gap-2 rounded-lg bg-surface-hover/60 px-3 py-2">
                <label
                  htmlFor={`retries-${node.id}`}
                  className="pt-1.5 ui-type-note text-text-secondary"
                >
                  {t("workflows.editor.inspector.maxRetries")}
                </label>
                <IntegerField
                  id={`retries-${node.id}`}
                  value={node.config.maxRetries}
                  min={1}
                  max={5}
                  suffix={t("workflows.editor.inspector.retriesUnit")}
                  onChange={(next) => onPatch(node.id, {}, { maxRetries: next })}
                />
              </div>
            )}
          </div>

          {/* 审核门禁：执行完成后是否需要人工确认产物 */}
          <div className="mt-4 border-t border-border pt-4">
            <p className={SECTION_TITLE_CLASS}>
              {t("workflows.editor.inspector.reviewGate")}
            </p>
            <OptionChips
              mode="single"
              variant="segmented"
              selected={node.config.reviewMode}
              items={REVIEW_OPTIONS.map((item) => {
                const Icon = item.icon;
                return {
                  id: item.value,
                  label: t(item.labelKey),
                  icon: <Icon className="h-4 w-4 shrink-0" />,
                };
              })}
              onSelect={(value) =>
                onPatch(node.id, {}, {
                  reviewMode: value as WorkflowNode["config"]["reviewMode"],
                })
              }
            />
            <p className="mt-2 ui-type-note text-text-muted">
              {
                t(
                  REVIEW_OPTIONS.find(
                    (item) => item.value === node.config.reviewMode,
                  )?.hintKey ?? "workflows.editor.review.auto.hint",
                )
              }
            </p>

            {node.config.reviewMode === "manual" && (
              <div className="mt-3 flex items-start justify-between gap-2 rounded-lg bg-surface-hover/60 px-3 py-2">
                <label
                  htmlFor={`revisions-${node.id}`}
                  className="pt-1.5 ui-type-note text-text-secondary"
                >
                  {t("workflows.editor.inspector.maxRevisions")}
                </label>
                <IntegerField
                  id={`revisions-${node.id}`}
                  value={node.config.maxRevisions ?? 1}
                  min={0}
                  max={3}
                  suffix={t("workflows.editor.inspector.revisionsUnit")}
                  onChange={(next) =>
                    onPatch(node.id, {}, { maxRevisions: next })
                  }
                />
              </div>
            )}
          </div>
        </>
      ) : (
        <p className="mt-4 rounded-lg bg-surface-hover/60 px-3 py-2.5 ui-type-note text-text-muted">
          {t("workflows.editor.inspector.startEndNote")}
        </p>
      )}

      <Button
        variant="dangerSoft"
        icon={<Trash2 className="h-4 w-4" />}
        onClick={() => onDelete(node.id)}
        className="mt-4 w-full"
      >
        {t("workflows.editor.inspector.deleteNode")}
      </Button>
    </aside>
  );
}

export { NodeInspector };
