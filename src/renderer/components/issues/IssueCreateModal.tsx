/**
 * Issue 创建 / 编辑弹框 — 录入自然语言 Issue、工作区与可选的执行人
 *
 * 传入 issue 时进入编辑模式（仅待指派 Issue 可编辑）。
 * 当前仅支持 Claude，Agent 固定为 claude，无需用户选择；
 * 执行人选填：不指派则创建后停留在「待指派」列，稍后在看板指派；
 * 创建 / 编辑时直接指派则立即开始执行。
 * Ctrl/Cmd + Enter 快捷提交
 */

import { useEffect, useState } from "react";
import { Plus, Check } from "lucide-react";
import { Dialog, DialogActions } from "../ui/Dialog";
import { Button } from "../ui/Button";
import { Combobox } from "../ui/Combobox";
import { Field, TextArea, FORM_INPUT_CLASS } from "../ui/Field";
import { Select } from "../ui/Select";
import { useIssueStore } from "../../stores/issues";
import { useChatStore } from "../../stores/chat";
import { confirmDialog } from "../../stores/confirm";
import { toast } from "../../stores/toast";
import { toMessage } from "../../lib/utils";
import { useAssigneeOptions } from "./useAssigneeOptions";
import { ISSUE_AGENT_ID } from "@shared/issue-policy";
import type { Issue } from "@shared/types";
import { useT } from "../../i18n";

export function IssueCreateModal({
  issue,
  onClose,
}: {
  /** 传入则进入编辑模式 */
  issue?: Issue;
  onClose: () => void;
}) {
  const t = useT();
  const projects = useChatStore((s) => s.projects);
  const assigneeOptions = useAssigneeOptions({ includeUnassigned: true });
  const createIssue = useIssueStore((s) => s.createIssue);
  const updateIssue = useIssueStore((s) => s.updateIssue);
  const isEdit = Boolean(issue);

  const initialPrompt = issue?.prompt ?? "";
  const initialProjectId = issue?.projectId ?? projects[0]?.id ?? "";
  const initialEmployeeId = issue?.employeeId ?? "";
  const [prompt, setPrompt] = useState(initialPrompt);
  const [projectId, setProjectId] = useState(initialProjectId);
  /** 执行人；空串表示暂不指派（选填） */
  const [employeeId, setEmployeeId] = useState(initialEmployeeId);
  const [promptError, setPromptError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // 工作区列表可能异步到达：当前选择为空或已失效时自动选中第一个
  useEffect(() => {
    if (projects.length === 0) return;
    if (!projectId || !projects.some((project) => project.id === projectId)) {
      setProjectId(projects[0].id);
    }
  }, [projects, projectId]);

  const isDirty = isEdit
    ? prompt.trim() !== initialPrompt.trim() ||
      projectId !== initialProjectId ||
      employeeId !== initialEmployeeId
    : Boolean(prompt.trim()) || employeeId !== "";

  const handleSubmit = async () => {
    const trimmed = prompt.trim();
    if (submitting) return;
    if (!trimmed) {
      setPromptError(t("issues.create.promptRequired"));
      return;
    }
    if (!projectId) {
      setPromptError(t("issues.create.projectRequired"));
      return;
    }
    setPromptError(null);
    setSubmitting(true);
    try {
      const assignee = employeeId || null;
      if (issue) {
        const ok = await updateIssue(issue.id, trimmed, projectId, assignee);
        if (!ok) return;
      } else {
        await createIssue(trimmed, projectId, ISSUE_AGENT_ID, assignee);
      }
      onClose();
    } catch (err) {
      // 创建失败时弹框保持打开，正文不丢；明确提示，避免用户以为按钮没反应
      toast.error(toMessage(err), 5000);
    } finally {
      setSubmitting(false);
    }
  };

  const requestClose = async () => {
    if (!isDirty) {
      onClose();
      return;
    }
    const confirmed = await confirmDialog({
      title: t(
        isEdit ? "issues.edit.discardTitle" : "issues.create.discardTitle",
      ),
      message: t(
        isEdit ? "issues.edit.discardMessage" : "issues.create.discardMessage",
      ),
      confirmLabel: t(
        isEdit ? "issues.edit.discardConfirm" : "issues.create.discardConfirm",
      ),
      tone: "danger",
    });
    if (confirmed) onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      requestClose={requestClose}
      title={t(isEdit ? "issues.edit.title" : "issues.create.title")}
      width="md"
    >
      <div className="space-y-4">
        <Field
          label={t("issues.create.promptLabel")}
          required
          hint={promptError ?? t("issues.create.promptHint")}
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
            placeholder={t("issues.create.promptPlaceholder")}
            rows={5}
            className={`resize-none ${promptError ? "border-error" : ""}`}
          />
        </Field>

        <Field
          label={t("issues.create.projectLabel")}
          required
          hint={
            projects.length === 0
              ? t("issues.create.projectEmptyHint")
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
                ? t("issues.create.projectNoOptions")
                : t("issues.create.projectPlaceholder")
            }
            className={FORM_INPUT_CLASS}
            minMenuWidth={420}
            aria-label={t("issues.create.projectLabel")}
            options={projects.map((project) => ({
              value: project.id,
              label: project.name,
              // 名称与路径同行展示；过长的路径由菜单项统一截断
              description: project.cwd,
            }))}
          />
        </Field>

        <Field
          label={t("issues.create.assigneeLabel")}
          hint={t("issues.create.assigneeHint")}
        >
          <Combobox
            value={employeeId}
            onChange={setEmployeeId}
            options={assigneeOptions}
            freeText={false}
            placeholder={t("issues.create.assigneePlaceholder")}
            className="w-full"
            minMenuWidth={360}
            aria-label={t("issues.create.assigneeLabel")}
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
          disabled={!prompt.trim() || !projectId || (isEdit && !isDirty)}
          loading={submitting}
          icon={isEdit ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
        >
          {t(isEdit ? "issues.edit.submit" : "issues.create.submit")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
