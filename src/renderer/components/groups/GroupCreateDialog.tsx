/**
 * 新建团队：群名、工作区（必选）、团队章程、成员多选
 *
 * 群组类型由入口菜单决定（弹窗内不再重复选择）：
 * - 公司群：自动加入公司全部已启用员工，仍可继续手动增减；
 * - 部门群：可按部门批量加入（含下级部门）已启用员工，其余成员手动选择；
 * - 内部群：自由选择成员。
 *
 * 通用助手固定在场，不出现在成员候选里；成员只列已启用的数字员工。
 * 团队必须绑定一个工作区，成员的产物写入该目录；权限固定最高；团队绑定的
 * Agent 是主 Agent（协调者）的执行器，数字员工（子 Agent）的执行器 / 模型 /
 * 推理档位由员工自己的运行时定义决定。
 * 成员选择交互由 GroupMemberPicker 统一承载（与团队设置共用）。
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Users } from "lucide-react";
import { useT } from "../../i18n";
import { toMessage } from "../../lib/utils";
import { groupAssistantName } from "../../lib/default-assistant";
import { useEmployeesCatalog } from "../../hooks/useEmployeesCatalog";
import { useChatStore } from "../../stores/chat";
import { useGroupsStore } from "../../stores/groups";
import { useOrgStore } from "../../stores/org";
import { toast } from "../../stores/toast";
import { Dialog, DialogActions } from "../ui/Dialog";
import { Button } from "../ui/Button";
import { Field, TextArea, TextInput } from "../ui/Field";
import { WorkspacePicker } from "./WorkspacePicker";
import { GroupMemberPicker } from "./GroupMemberPicker";
import { GroupDepartmentPicker } from "./GroupDepartmentPicker";

export type GroupCreateType = "company" | "department" | "internal";

export function GroupCreateDialog({
  open,
  type = "internal",
  onClose,
}: {
  open: boolean;
  /** 打开时预选的群组类型（由「新建团队」类型菜单传入） */
  type?: GroupCreateType;
  onClose: () => void;
}) {
  const t = useT();
  const { employees, loading: employeesLoading } = useEmployeesCatalog();
  const agents = useChatStore((s) => s.agents);
  const selectedAgentId = useChatStore((s) => s.selectedAgentId);
  /*
   * 通用助手（协调者）的执行器 = 建群时的默认 Agent 执行器
   * （聊天选中态与「Agent 配置 → 默认 Agent」是同一份 defaultAgent 设置），
   * 展示名随执行器走：Claude 沿用 Claude，其它用其显示名。
   */
  const assistantAgentId =
    selectedAgentId || agents.find((agent) => agent.status.installed)?.id || "";
  const assistantName = groupAssistantName(assistantAgentId, agents);
  const createGroup = useGroupsStore((s) => s.createGroup);
  const orgSummary = useOrgStore((s) => s.summary);
  const orgLoading = useOrgStore((s) => s.loading);

  const [name, setName] = useState("");
  const [projectId, setProjectId] = useState("");
  const [charter, setCharter] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const activeType = type;
  const [saving, setSaving] = useState(false);
  /** 公司群是否已经完成「自动全选」，避免员工异步加载 / store 刷新时反复覆盖手动增减 */
  const companySeededRef = useRef(false);

  const enabledIds = useMemo(
    () =>
      employees
        .filter((employee) => employee.enabled)
        .map((employee) => employee.id),
    [employees],
  );

  /** 公司群自动选中的成员：仅含已归属组织架构（orgUnitId 非空）的已启用员工 */
  const companyMemberIds = useMemo(() => {
    if (!orgSummary) return null;
    const enabledSet = new Set(enabledIds);
    return orgSummary.employees
      .filter(
        (employee) =>
          employee.enabled &&
          Boolean(employee.orgUnitId) &&
          enabledSet.has(employee.id),
      )
      .map((employee) => employee.id);
  }, [orgSummary, enabledIds]);

  useEffect(() => {
    if (!open) return;
    setName("");
    setProjectId("");
    setCharter("");
    companySeededRef.current = false;
    setSelected(
      type === "company" && !employeesLoading && companyMemberIds
        ? new Set(companyMemberIds)
        : new Set(),
    );
    if (type === "company" && !employeesLoading && companyMemberIds) {
      companySeededRef.current = true;
    }
    // 仅在打开 / 切换预选类型时重置，员工列表变化不应重置表单
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, type]);

  // 公司群：公司成员尚未加载完成时，加载完成后再自动全选一次
  useEffect(() => {
    if (!open || activeType !== "company") return;
    if (companySeededRef.current || employeesLoading || !companyMemberIds) return;
    companySeededRef.current = true;
    setSelected(new Set(companyMemberIds));
  }, [open, activeType, employeesLoading, companyMemberIds]);

  // 部门群需要读取组织架构（公司 / 部门树）
  useEffect(() => {
    if (!open) return;
    void useOrgStore.getState().load();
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

  const addMembers = (ids: string[]) => {
    setSelected((previous) => {
      const next = new Set(previous);
      for (const id of ids) next.add(id);
      return next;
    });
  };

  const removeMembers = (ids: string[]) => {
    setSelected((previous) => {
      const next = new Set(previous);
      for (const id of ids) next.delete(id);
      return next;
    });
  };

  const handleCreate = async () => {
    if (saving) return;
    const trimmed = name.trim();
    if (!trimmed || !projectId) return;
    const agentId = assistantAgentId;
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
        groupType: activeType,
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
      footer={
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
      }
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

        {activeType === "department" && (
          <GroupDepartmentPicker
            summary={orgSummary}
            companiesLoading={orgLoading}
            employees={employees}
            selectedIds={selected}
            onAdd={addMembers}
            onRemove={removeMembers}
          />
        )}

        <GroupMemberPicker
          selectedIds={selected}
          selectedMembers={selectedMembers}
          onToggle={toggleMember}
          onClear={() => setSelected(new Set())}
          assistantName={assistantName}
        />
      </div>
    </Dialog>
  );
}
