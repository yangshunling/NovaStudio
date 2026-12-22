/**
 * 新建团队：群名、工作区（必选）、团队章程、成员多选
 *
 * 通用助手固定在场，不出现在成员候选里；成员只列已启用的数字员工。
 * 团队必须绑定一个工作区，成员的产物写入该目录；权限固定最高，模型跟随 Claude 默认。
 * 成员选择交互由 GroupMemberPicker 统一承载（与团队设置共用）。
 */

import { useEffect, useMemo, useState } from "react";
import { Users } from "lucide-react";
import { useT } from "../../i18n";
import { toMessage } from "../../lib/utils";
import { useEmployeesCatalog } from "../../hooks/useEmployeesCatalog";
import { useChatStore } from "../../stores/chat";
import { useGroupsStore } from "../../stores/groups";
import { toast } from "../../stores/toast";
import { Dialog, DialogActions } from "../ui/Dialog";
import { Button } from "../ui/Button";
import { Field, TextArea, TextInput } from "../ui/Field";
import { WorkspacePicker } from "./WorkspacePicker";
import { GroupMemberPicker } from "./GroupMemberPicker";

export function GroupCreateDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const { employees } = useEmployeesCatalog();
  const agents = useChatStore((s) => s.agents);
  const selectedAgentId = useChatStore((s) => s.selectedAgentId);
  const createGroup = useGroupsStore((s) => s.createGroup);

  const [name, setName] = useState("");
  const [projectId, setProjectId] = useState("");
  const [charter, setCharter] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName("");
    setProjectId("");
    setCharter("");
    setSelected(new Set());
  }, [open]);

  const selectedMembers = useMemo(
    () =>
      employees
        .filter((employee) => employee.enabled && selected.has(employee.id))
        .map((employee) => ({
          id: employee.id,
          name: employee.name,
          avatar: employee.avatar,
        })),
    [employees, selected],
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
    if (saving) return;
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
        charter: charter.trim(),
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
      width="lg"
    >
      <div className="space-y-4">
        <div className="space-y-4">
          <Field label={t("groups.create.nameLabel")} required>
            <TextInput
              value={name}
              maxLength={60}
              autoFocus
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                if (event.key === "Enter") {
                  event.preventDefault();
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
            label={t("groups.create.charterLabel")}
            hint={t("groups.create.charterHint")}
          >
            <TextArea
              value={charter}
              rows={4}
              maxLength={8000}
              onChange={(event) => setCharter(event.target.value)}
              placeholder={t("groups.create.charterPlaceholder")}
              className="resize-y"
            />
          </Field>
        </div>

        <GroupMemberPicker
          selectedIds={selected}
          selectedMembers={selectedMembers}
          onToggle={toggleMember}
          onClear={() => setSelected(new Set())}
        />
      </div>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>
          {t("groups.action.cancel")}
        </Button>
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
