/**
 * 任务创建弹框 — 录入自然语言任务，绑定项目与执行人后下发
 *
 * 当前仅支持 Claude，Agent 固定为 claude，无需用户选择；
 * 执行人可选数字员工，默认「通用助手」（不绑定员工，走 Agent 全局配置）。
 * Ctrl/Cmd + Enter 快捷提交
 */

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Dialog, DialogActions } from "../ui/Dialog";
import { Button } from "../ui/Button";
import { Field, TextArea, FORM_INPUT_CLASS } from "../ui/Field";
import { Select } from "../ui/Select";
import { EmployeeAvatar } from "../employees/EmployeeAvatar";
import claudeAvatarUrl from "../../assets/claude.png";
import { useAutomationStore } from "../../stores/automation";
import { useChatStore } from "../../stores/chat";
import { useEmployeesCatalog } from "../../hooks/useEmployeesCatalog";
import { DEFAULT_ASSISTANT } from "../../lib/employee-switch";
import { confirmDialog } from "../../stores/confirm";
import { toast } from "../../stores/toast";
import { toMessage } from "../../lib/utils";
import { useT } from "../../i18n";

/** 自动化任务当前固定使用的 Agent（仅支持 Claude） */
const AGENT_ID = "claude";

export function TaskCreateModal({ onClose }: { onClose: () => void }) {
  const t = useT();
  const projects = useChatStore((s) => s.projects);
  const createTask = useAutomationStore((s) => s.createTask);

  const { employees } = useEmployeesCatalog();

  const [prompt, setPrompt] = useState("");
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [promptError, setPromptError] = useState<string | null>(null);
  /** 执行人：空字符串表示通用助手（不绑定数字员工） */
  const [employeeId, setEmployeeId] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // 工作区列表可能异步到达：当前选择为空或已失效时自动选中第一个
  useEffect(() => {
    if (projects.length === 0) return;
    if (!projectId || !projects.some((project) => project.id === projectId)) {
      setProjectId(projects[0].id);
    }
  }, [projects, projectId]);

  /** 只展示已启用的员工：停用员工运行时不可用 */
  const employeeOptions = [
    {
      value: "",
      label: DEFAULT_ASSISTANT.name,
      description: DEFAULT_ASSISTANT.detail,
      icon: (
        <img
          src={claudeAvatarUrl}
          alt=""
          width={20}
          height={20}
          draggable={false}
          className="rounded-full object-cover"
        />
      ),
    },
    ...employees
      .filter((employee) => employee.enabled)
      .map((employee) => ({
        value: employee.id,
        label: employee.name,
        description:
          employee.role || t("automation.create.employeeDefaultDesc"),
        icon: <EmployeeAvatar employee={employee} size={20} />,
      })),
  ];

  const handleSubmit = async () => {
    const trimmed = prompt.trim();
    if (submitting) return;
    if (!trimmed) {
      setPromptError(t("automation.create.promptRequired"));
      return;
    }
    if (!projectId) {
      setPromptError(t("automation.create.projectRequired"));
      return;
    }
    setPromptError(null);
    setSubmitting(true);
    try {
      await createTask(trimmed, projectId, AGENT_ID, employeeId || null);
      onClose();
    } catch (err) {
      // 创建失败时弹框保持打开，正文不丢；明确提示，避免用户以为按钮没反应
      toast.error(toMessage(err), 5000);
    } finally {
      setSubmitting(false);
    }
  };

  const requestClose = async () => {
    if (!prompt.trim()) {
      onClose();
      return;
    }
    const confirmed = await confirmDialog({
      title: t("automation.create.discardTitle"),
      message: t("automation.create.discardMessage"),
      confirmLabel: t("automation.create.discardConfirm"),
      tone: "danger",
    });
    if (confirmed) onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      requestClose={requestClose}
      title={t("automation.create.title")}
      width="md"
    >
      <div className="space-y-3">
        <Field
                   label={t("automation.create.promptLabel")}
          required
          hint={promptError ?? t("automation.create.promptHint")}
        >
          <TextArea
            autoFocus
            value={prompt}
            aria-invalid={promptError ? true : undefined}
            onChange={(e) => {
              setPrompt(e.target.value);
              if (promptError && e.target.value.trim()) setPromptError(null);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleSubmit();
            }}
            placeholder={t("automation.create.promptPlaceholder")}
            rows={4}
            className={`resize-none ${promptError ? "border-error" : ""}`}
          />
        </Field>

        <Field
          label={t("automation.create.projectLabel")}
          required
          hint={
            projects.length === 0
              ? t("automation.create.projectEmptyHint")
              : undefined
          }
        >
          <Select
            value={projectId}
            onChange={(next) => {
              setProjectId(next);
              setPromptError(null);
            }}
            placeholder={
              projects.length === 0
                ? t("automation.create.projectNoOptions")
                : t("automation.create.projectPlaceholder")
            }
            className={FORM_INPUT_CLASS}
            minMenuWidth={420}
            title={projects.find((project) => project.id === projectId)?.cwd}
            aria-label={t("automation.create.projectLabel")}
            options={projects.map((project) => ({
              value: project.id,
              label: project.name,
              // 名称与路径同行展示；过长的路径由菜单项统一截断
              description: project.cwd,
            }))}
          />
        </Field>

        <Field label={t("automation.create.employeeLabel")}>
          <Select
            value={employeeId}
            onChange={setEmployeeId}
            className={FORM_INPUT_CLASS}
            options={employeeOptions}
            minMenuWidth={240}
          />
        </Field>
      </div>

      <DialogActions>
        <Button onClick={() => void requestClose()}>
          {t("common.cancel")}
        </Button>
        <Button
          variant="primary"
          onClick={handleSubmit}
          disabled={!prompt.trim() || !projectId}
          loading={submitting}
          icon={<Plus className="h-4 w-4" />}
        >
          {t("automation.create.submit")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
