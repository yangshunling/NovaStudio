/**
 * 群设置：群名、工作区、团队章程、成员增删、清空聊天历史、删除群
 *
 * 表单与成员选择 UI 与新建团队保持一致（共用 GroupMemberPicker）。
 * 群名 / 章程 / 成员增删均先暂存在弹窗内，点击保存后统一生效；
 * 工作区切换会重置团队上下文，仍即时生效。
 */

import { useEffect, useMemo, useState } from "react";
import { Eraser, Trash2 } from "lucide-react";
import type { GroupSummary } from "@shared/types";
import { useT } from "../../i18n";
import { toMessage } from "../../lib/utils";
import { groupAssistantName } from "../../lib/default-assistant";
import { switchWorkspace } from "../../lib/workspace-switch";
import { useEmployeesCatalog } from "../../hooks/useEmployeesCatalog";
import { useChatStore } from "../../stores/chat";
import { useGroupsStore } from "../../stores/groups";
import { confirmDialog } from "../../stores/confirm";
import { confirmDiscardChanges } from "../../hooks/useDiscardGuard";
import { toast } from "../../stores/toast";
import { Dialog, DialogActions } from "../ui/Dialog";
import { Button } from "../ui/Button";
import { Field, TextArea, TextInput } from "../ui/Field";
import { WorkspacePicker } from "./WorkspacePicker";
import {
  GroupMemberPicker,
  type GroupMemberPickerMember,
} from "./GroupMemberPicker";

export function GroupSettingsDialog({
  open,
  onClose,
  group,
}: {
  open: boolean;
  onClose: () => void;
  group: GroupSummary;
}) {
  const t = useT();
  const { employees } = useEmployeesCatalog();
  const agents = useChatStore((s) => s.agents);
  /** 协调者展示名随团队绑定的 Agent 执行器走 */
  const assistantName = groupAssistantName(group.agentId, agents);
  const sessionProjectId = useChatStore(
    (s) =>
      s.sessions.find((item) => item.id === group.session.id)?.projectId ??
      group.session.projectId ??
      "",
  );
  const updateGroup = useGroupsStore((s) => s.updateGroup);
  const addMembers = useGroupsStore((s) => s.addMembers);
  const removeMember = useGroupsStore((s) => s.removeMember);
  const clearHistory = useGroupsStore((s) => s.clearHistory);
  const deleteGroup = useGroupsStore((s) => s.deleteGroup);
  const refreshGroups = useGroupsStore((s) => s.refresh);

  const [name, setName] = useState(group.name);
  const [charter, setCharter] = useState(group.charter);
  const [selectedMemberIds, setSelectedMemberIds] = useState<Set<string>>(
    () => new Set(group.members.map((member) => member.id)),
  );
  const [savingName, setSavingName] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(group.name);
    setCharter(group.charter);
    setSelectedMemberIds(new Set(group.members.map((member) => member.id)));
  }, [open, group.name, group.charter, group.members]);

  const nameDirty = name.trim() !== group.name;
  const charterDirty = charter.trim() !== group.charter;
  const memberIdSet = useMemo(
    () => new Set(group.members.map((member) => member.id)),
    [group.members],
  );
  const memberDirty = useMemo(() => {
    if (selectedMemberIds.size !== memberIdSet.size) return true;
    for (const id of selectedMemberIds) {
      if (!memberIdSet.has(id)) return true;
    }
    return false;
  }, [selectedMemberIds, memberIdSet]);
  const dirty = nameDirty || charterDirty || memberDirty;

  /**
   * 已选条展示用的成员信息：优先用群成员快照（含已停用成员），
   * 新勾选但尚未保存的成员从员工目录补齐。
   */
  const selectedMembers = useMemo<GroupMemberPickerMember[]>(() => {
    const byId = new Map<string, GroupMemberPickerMember>();
    for (const member of group.members) {
      byId.set(member.id, {
        id: member.id,
        name: member.name,
        avatar: member.avatar,
      });
    }
    for (const employee of employees) {
      if (!byId.has(employee.id)) {
        byId.set(employee.id, {
          id: employee.id,
          name: employee.name,
          avatar: employee.avatar,
        });
      }
    }
    return [...selectedMemberIds]
      .map((id) => byId.get(id))
      .filter((member): member is GroupMemberPickerMember => Boolean(member));
  }, [group.members, employees, selectedMemberIds]);

  const handleWorkspace = async (value: string) => {
    // 团队必须绑定工作区，不允许切回「未绑定」
    if (!value) return;
    const result = await switchWorkspace(value);
    if (result === "switched") {
      await refreshGroups().catch(() => {});
      useChatStore.getState().setShowWorkspace(true);
    }
  };

  const handleToggleMember = (employeeId: string) => {
    setSelectedMemberIds((previous) => {
      const next = new Set(previous);
      if (next.has(employeeId)) next.delete(employeeId);
      else next.add(employeeId);
      return next;
    });
  };

  const handleSave = async () => {
    if (savingName) return;
    const nextName = name.trim();
    if (!nextName) return;
    if (!dirty) {
      onClose();
      return;
    }
    setSavingName(true);
    try {
      if (nameDirty || charterDirty) {
        await updateGroup(group.id, {
          ...(nameDirty ? { name: nextName } : {}),
          ...(charterDirty ? { charter: charter.trim() } : {}),
        });
      }
      if (memberDirty) {
        const toRemove = group.members
          .filter((member) => !selectedMemberIds.has(member.id))
          .map((member) => member.id);
        const toAdd = [...selectedMemberIds].filter((id) => !memberIdSet.has(id));
        for (const employeeId of toRemove) {
          await removeMember(group.id, employeeId);
        }
        if (toAdd.length > 0) {
          await addMembers(group.id, toAdd);
        }
      }
      toast.success(t("groups.settings.saved"), 2500);
      onClose();
    } catch (err) {
      toast.error(toMessage(err), 5000);
    } finally {
      setSavingName(false);
    }
  };

  const handleClearHistory = async () => {
    const confirmed = await confirmDialog({
      title: t("groups.clear.confirmTitle"),
      message: t("groups.clear.confirmMessage", { name: group.name }),
      confirmLabel: t("groups.clear.confirm"),
      tone: "danger",
    });
    if (!confirmed) return;
    setClearing(true);
    try {
      await clearHistory(group.id);
      toast.success(t("groups.clear.success"), 2500);
      // 历史已清空，回到对话区直接看到空会话，不再停留在群设置弹窗
      onClose();
    } catch (err) {
      toast.error(toMessage(err), 5000);
    } finally {
      setClearing(false);
    }
  };

  const handleDelete = async () => {
    const confirmed = await confirmDialog({
      title: t("groups.delete.title"),
      message: t("groups.delete.message", { name: group.name }),
      confirmLabel: t("groups.delete.confirm"),
      tone: "danger",
    });
    if (!confirmed) return;
    setDeleting(true);
    try {
      await deleteGroup(group.id);
      onClose();
    } catch (err) {
      toast.error(toMessage(err), 5000);
    } finally {
      setDeleting(false);
    }
  };

  /** 遮罩 / Esc / 关闭：有未保存修改或操作在途时先处理 */
  const requestClose = async () => {
    if (savingName || clearing || deleting) return;
    if (
      await confirmDiscardChanges(
        dirty,
        t("agents.confirm.discardMessage"),
        t,
      )
    ) {
      onClose();
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      requestClose={() => void requestClose()}
      title={t("groups.settings.title")}
      width="lg"
      footer={
        <DialogActions>
          <Button
            onClick={() => void requestClose()}
            disabled={savingName || clearing || deleting}
          >
            {t("groups.action.cancel")}
          </Button>
          <Button
            variant="primary"
            loading={savingName}
            disabled={!name.trim()}
            onClick={() => void handleSave()}
          >
            {t("groups.action.save")}
          </Button>
        </DialogActions>
      }
    >
      <div className="space-y-4">
        <div className="space-y-4">
          <Field label={t("groups.create.nameLabel")} required>
            <TextInput
              value={name}
              maxLength={60}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                if (event.key === "Enter") {
                  event.preventDefault();
                  void handleSave();
                }
              }}
              placeholder={t("groups.create.namePlaceholder")}
            />
          </Field>

          <Field
            label={t("groups.create.workspaceLabel")}
            hint={t("groups.settings.workspaceHint")}
            required
          >
            <WorkspacePicker
              value={sessionProjectId}
              onChange={(value) => void handleWorkspace(value)}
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

        {/* 成员管理：与新建团队共用同一套选择器 */}
        <GroupMemberPicker
          selectedIds={selectedMemberIds}
          selectedMembers={selectedMembers}
          onToggle={handleToggleMember}
          assistantName={assistantName}
        />

        {/* 危险操作 */}
        <section className="space-y-2">
          <p className="ui-type-label text-text-muted">
            {t("groups.settings.danger")}
          </p>
          <div className="rounded-xl border border-border/70 px-3 py-2">
            <div className="flex items-center justify-between gap-3">
              <p className="min-w-0 truncate ui-type-item text-text">
                {t("groups.clear.title")}
              </p>
              <Button
                variant="dangerSoft"
                size="sm"
                loading={clearing}
                icon={<Eraser className="h-3.5 w-3.5" />}
                onClick={() => void handleClearHistory()}
              >
                {t("groups.clear.action")}
              </Button>
            </div>
          </div>
          <div className="rounded-xl border border-border/70 px-3 py-2">
            <div className="flex items-center justify-between gap-3">
              <p className="min-w-0 truncate ui-type-item text-text">
                {t("groups.delete.title")}
              </p>
              <Button
                variant="dangerSoft"
                size="sm"
                loading={deleting}
                icon={<Trash2 className="h-3.5 w-3.5" />}
                onClick={() => void handleDelete()}
              >
                {t("groups.delete.action")}
              </Button>
            </div>
          </div>
        </section>
      </div>
    </Dialog>
  );
}
