/**
 * 群设置：改名、工作区、成员增删、清空聊天历史、删除群
 */

import { useEffect, useState } from "react";
import { Eraser, Trash2 } from "lucide-react";
import type { GroupSummary } from "@shared/types";
import { useT } from "../../i18n";
import { toMessage } from "../../lib/utils";
import { switchWorkspace } from "../../lib/workspace-switch";
import { useChatStore } from "../../stores/chat";
import { useGroupsStore } from "../../stores/groups";
import { confirmDialog } from "../../stores/confirm";
import { confirmDiscardChanges } from "../../hooks/useDiscardGuard";
import { toast } from "../../stores/toast";
import { Dialog, DialogActions } from "../ui/Dialog";
import { Button } from "../ui/Button";
import { Field, TextInput } from "../ui/Field";
import { GroupMembersPanel } from "./GroupMembersPanel";
import { WorkspacePicker } from "./WorkspacePicker";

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
  const sessionProjectId = useChatStore(
    (s) =>
      s.sessions.find((item) => item.id === group.session.id)?.projectId ??
      group.session.projectId ??
      "",
  );
  const renameGroup = useGroupsStore((s) => s.renameGroup);
  const clearHistory = useGroupsStore((s) => s.clearHistory);
  const deleteGroup = useGroupsStore((s) => s.deleteGroup);
  const refreshGroups = useGroupsStore((s) => s.refresh);

  const [name, setName] = useState(group.name);
  const [savingName, setSavingName] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (open) setName(group.name);
  }, [open, group.name]);

  const handleWorkspace = async (value: string) => {
    // 团队必须绑定工作区，不允许切回「未绑定」
    if (!value) return;
    const result = await switchWorkspace(value);
    if (result === "switched") {
      await refreshGroups().catch(() => {});
      useChatStore.getState().setShowWorkspace(true);
    }
  };

  const handleRename = async () => {
    if (savingName) return;
    const next = name.trim();
    if (!next || next === group.name) {
      onClose();
      return;
    }
    setSavingName(true);
    try {
      await renameGroup(group.id, next);
      toast.success(t("groups.settings.renamed"), 2500);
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

  /** 遮罩 / Esc / 关闭：群名有未保存修改或操作在途时先处理 */
  const requestClose = async () => {
    if (savingName || clearing || deleting) return;
    if (
      await confirmDiscardChanges(
        name.trim() !== group.name,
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
      requestClose={requestClose}
      title={t("groups.settings.title")}
      width="lg"
    >
      <div className="space-y-5">
        {/* 基本信息 */}
        <div className="space-y-4 rounded-2xl border border-border/70 bg-surface-2/30 p-4">
          <Field label={t("groups.create.nameLabel")} required>
            <TextInput
              value={name}
              maxLength={60}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                if (event.key === "Enter") {
                  event.preventDefault();
                  void handleRename();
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
        </div>

        {/* 成员管理 */}
        <section className="space-y-2">
          <p className="ui-type-label text-text-muted">
            {t("groups.members.title")}
          </p>
          <GroupMembersPanel group={group} />
        </section>

        {/* 危险操作 */}
        <section className="space-y-2">
          <p className="ui-type-label text-text-muted">
            {t("groups.settings.danger")}
          </p>
          <div className="rounded-xl border border-border/70 p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="ui-type-item text-text">{t("groups.clear.title")}</p>
                <p className="mt-0.5 ui-type-sub leading-snug text-text-muted">
                  {t("groups.clear.hint")}
                </p>
              </div>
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
          <div className="rounded-xl border border-border/70 p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="ui-type-item text-text">{t("groups.delete.title")}</p>
                <p className="mt-0.5 ui-type-sub leading-snug text-text-muted">
                  {t("groups.delete.hint")}
                </p>
              </div>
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
          onClick={() => void handleRename()}
        >
          {t("groups.action.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
