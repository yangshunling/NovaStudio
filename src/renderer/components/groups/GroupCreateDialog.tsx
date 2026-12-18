/**
 * 新建团队：群名、工作区（必选）、成员（多选）
 *
 * 通用助手固定在场，不出现在成员候选里；成员只列已启用的数字员工。
 * 团队必须绑定一个工作区，成员的产物写入该目录；权限固定最高，模型跟随 Claude 默认。
 */

import { useEffect, useMemo, useState } from "react";
import { Check, Users } from "lucide-react";
import { useT } from "../../i18n";
import { toMessage } from "../../lib/utils";
import { useEmployeesCatalog } from "../../hooks/useEmployeesCatalog";
import { useChatStore } from "../../stores/chat";
import { useGroupsStore } from "../../stores/groups";
import { toast } from "../../stores/toast";
import { DEFAULT_ASSISTANT } from "../../lib/default-assistant";
import claudeAvatarUrl from "../../assets/claude.png";
import { Dialog, DialogActions } from "../ui/Dialog";
import { Button } from "../ui/Button";
import { Field, TextInput } from "../ui/Field";
import { RolePill } from "../ui/RolePill";
import { EmployeeAvatar } from "../employees/EmployeeAvatar";
import { WorkspacePicker } from "./WorkspacePicker";

export function GroupCreateDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const { employees, loading } = useEmployeesCatalog();
  const agents = useChatStore((s) => s.agents);
  const selectedAgentId = useChatStore((s) => s.selectedAgentId);
  const createGroup = useGroupsStore((s) => s.createGroup);

  const [name, setName] = useState("");
  const [projectId, setProjectId] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName("");
    setProjectId("");
    setSelected(new Set());
  }, [open]);

  const enabledEmployees = useMemo(
    () => employees.filter((employee) => employee.enabled),
    [employees],
  );
  const toggleMember = (id: string) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCreate = async () => {
    const trimmed = name.trim();
    if (!trimmed || !projectId) return;
    const agentId =
      selectedAgentId || agents.find((agent) => agent.status.installed)?.id || "";
    if (!agentId) {
      toast.error(t("groups.create.noAgent"), 5000);
      return;
    }
    setSaving(true);
    try {
      await createGroup({
        name: trimmed,
        projectId,
        agentId,
        employeeIds: [...selected],
      });
      onClose();
    } catch (err) {
      toast.error(toMessage(err), 5000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("groups.create.title")}
      width="md"
    >
      <div className="space-y-4">
        <Field label={t("groups.create.nameLabel")} required>
          <TextInput
            value={name}
            maxLength={60}
            autoFocus
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                void handleCreate();
              }
            }}
            placeholder={t("groups.create.namePlaceholder")}
          />
        </Field>
        <Field
          label={t("groups.create.workspaceLabel")}
          hint={t("groups.create.workspaceRequiredHint")}
          required
        >
          <WorkspacePicker
            value={projectId}
            onChange={setProjectId}
            aria-label={t("groups.create.workspaceLabel")}
          />
        </Field>
        <Field
          label={t("groups.create.membersLabel")}
          hint={t("groups.create.membersHint", { count: selected.size })}
        >
          <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
            {/* 固定成员：通用助手 */}
            <div className="flex items-center gap-2.5 rounded-lg border border-border/60 bg-surface-2/40 px-2.5 py-2">
              <img
                src={claudeAvatarUrl}
                alt={DEFAULT_ASSISTANT.name}
                className="h-7 w-7 shrink-0 rounded-lg object-cover ring-1 ring-border"
              />
              <div className="min-w-0 flex-1">
                <div className="truncate ui-type-item text-text">
                  {DEFAULT_ASSISTANT.name}
                </div>
                <div className="truncate ui-type-sub text-text-muted">
                  {t("groups.members.fixedRole")}
                </div>
              </div>
              <Check className="h-4 w-4 shrink-0 text-text-muted" />
            </div>
            {loading && enabledEmployees.length === 0 ? (
              <p className="px-1 py-2 ui-type-note text-text-muted">
                {t("groups.members.loading")}
              </p>
            ) : enabledEmployees.length === 0 ? (
              <p className="px-1 py-2 ui-type-note text-text-muted">
                {t("groups.create.noEmployees")}
              </p>
            ) : (
              enabledEmployees.map((employee) => {
                const active = selected.has(employee.id);
                return (
                  <button
                    key={employee.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleMember(employee.id)}
                    className={`flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                      active
                        ? "border-accent/60 bg-accent/5"
                        : "border-border/60 hover:bg-surface-hover"
                    }`}
                  >
                    <EmployeeAvatar employee={employee} size={28} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate ui-type-item text-text">
                        {employee.name}
                      </span>
                      <span className="mt-0.5 flex min-w-0">
                        <RolePill
                          role={employee.role || t("chat.employee.fallbackRole")}
                          className="max-w-full"
                          maxWidth="max-w-full"
                        />
                      </span>
                    </span>
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        active
                          ? "border-accent bg-accent text-on-accent"
                          : "border-border text-transparent"
                      }`}
                    >
                      <Check className="h-3 w-3" />
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </Field>
      </div>
      <DialogActions>
        <Button onClick={onClose}>{t("groups.action.cancel")}</Button>
        <Button
          variant="primary"
          loading={saving}
          disabled={!name.trim() || !projectId}
          icon={<Users className="h-4 w-4" />}
          onClick={() => void handleCreate()}
        >
          {t("groups.create.submit")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
