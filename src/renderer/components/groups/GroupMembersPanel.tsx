/**
 * 团队成员编辑区：查看 / 移出当前成员，添加新成员（嵌在群设置弹窗里）
 *
 * 通用助手固定在场不可移出；新成员加入后下一轮立即共享全部群聊上下文。
 */

import { useMemo, useState } from "react";
import { UserMinus, UserPlus } from "lucide-react";
import type { GroupSummary } from "@shared/types";
import { useT } from "../../i18n";
import { toMessage } from "../../lib/utils";
import { useEmployeesCatalog } from "../../hooks/useEmployeesCatalog";
import { useGroupsStore } from "../../stores/groups";
import { toast } from "../../stores/toast";
import { DEFAULT_ASSISTANT } from "../../lib/default-assistant";
import claudeAvatarUrl from "../../assets/claude.png";
import { IconButton } from "../ui/IconButton";
import { Pill } from "../ui/Pill";
import { RolePill } from "../ui/RolePill";
import { Spinner } from "../ui/Spinner";
import { EmployeeAvatar } from "../employees/EmployeeAvatar";

export function GroupMembersPanel({ group }: { group: GroupSummary }) {
  const t = useT();
  const { employees, loading } = useEmployeesCatalog();
  const addMembers = useGroupsStore((s) => s.addMembers);
  const removeMember = useGroupsStore((s) => s.removeMember);
  const [busyId, setBusyId] = useState<string | null>(null);

  const memberIds = useMemo(
    () => new Set(group.members.map((member) => member.id)),
    [group.members],
  );
  const candidates = useMemo(
    () =>
      employees.filter(
        (employee) => employee.enabled && !memberIds.has(employee.id),
      ),
    [employees, memberIds],
  );

  const handleAdd = async (employeeId: string) => {
    setBusyId(employeeId);
    try {
      await addMembers(group.id, [employeeId]);
    } catch (err) {
      toast.error(toMessage(err), 5000);
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (employeeId: string) => {
    setBusyId(employeeId);
    try {
      await removeMember(group.id, employeeId);
    } catch (err) {
      toast.error(toMessage(err), 5000);
    } finally {
      setBusyId(null);
    }
  };

  const rowClass =
    "flex items-center gap-2.5 rounded-lg border border-border/60 px-2.5 py-2";

  return (
    <div className="space-y-4">
      {/* 固定成员：通用助手 */}
      <div className="space-y-1.5">
        <p className="ui-type-label text-text-muted">
          {t("groups.members.current", { count: group.members.length + 1 })}
        </p>
        <div className={rowClass}>
          <img
            src={claudeAvatarUrl}
            alt={DEFAULT_ASSISTANT.name}
            className="h-8 w-8 shrink-0 rounded-lg object-cover ring-1 ring-border"
          />
          <div className="min-w-0 flex-1">
            <div className="truncate ui-type-item text-text">
              {DEFAULT_ASSISTANT.name}
            </div>
            <div className="mt-0.5 flex min-w-0">
              <Pill variant="neutral" className="max-w-full" maxWidth="max-w-full">
                {t("groups.members.fixedRole")}
              </Pill>
            </div>
          </div>
        </div>
        {group.members.map((member) => (
          <div key={member.id} className={rowClass}>
            <EmployeeAvatar
              employee={{ name: member.name, avatar: member.avatar }}
              size={32}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate ui-type-item text-text">
                  {member.name}
                </span>
                {!member.enabled && (
                  <span className="shrink-0 rounded-sm bg-surface-2 px-1 py-0.5 ui-type-sub text-text-muted">
                    {t("groups.members.disabled")}
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex min-w-0">
                <RolePill
                  role={member.role || t("chat.employee.fallbackRole")}
                  className="max-w-full"
                  maxWidth="max-w-full"
                />
              </div>
            </div>
            <IconButton
              icon={
                busyId === member.id ? (
                  <Spinner className="h-3.5 w-3.5" />
                ) : (
                  <UserMinus className="h-3.5 w-3.5" />
                )
              }
              label={t("groups.members.remove", { name: member.name })}
              tone="danger"
              size="sm"
              disabled={busyId !== null}
              onClick={() => void handleRemove(member.id)}
            />
          </div>
        ))}
      </div>

      {/* 添加成员：已启用且不在群里的员工 */}
      <div className="space-y-1.5">
        <p className="ui-type-label text-text-muted">
          {t("groups.members.addSection")}
        </p>
        {loading && candidates.length === 0 ? (
          <div className="flex items-center gap-2 px-1 py-2 ui-type-note text-text-muted">
            <Spinner className="h-3.5 w-3.5" />
            {t("groups.members.loading")}
          </div>
        ) : candidates.length === 0 ? (
          <p className="px-1 py-2 ui-type-note text-text-muted">
            {t("groups.members.noCandidates")}
          </p>
        ) : (
          <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
            {candidates.map((employee) => (
              <div key={employee.id} className={rowClass}>
                <EmployeeAvatar employee={employee} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="truncate ui-type-item text-text">
                    {employee.name}
                  </div>
                  <div className="mt-0.5 flex min-w-0">
                    <RolePill
                      role={employee.role || t("chat.employee.fallbackRole")}
                      className="max-w-full"
                      maxWidth="max-w-full"
                    />
                  </div>
                </div>
                <IconButton
                  icon={
                    busyId === employee.id ? (
                      <Spinner className="h-3.5 w-3.5" />
                    ) : (
                      <UserPlus className="h-3.5 w-3.5" />
                    )
                  }
                  label={t("groups.members.add", { name: employee.name })}
                  tone="accent"
                  size="sm"
                  disabled={busyId !== null}
                  onClick={() => void handleAdd(employee.id)}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
