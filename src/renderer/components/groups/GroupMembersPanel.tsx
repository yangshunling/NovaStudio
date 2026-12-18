/**
 * 团队成员编辑区：查看 / 移出当前成员，添加新成员（嵌在群设置弹窗里）
 *
 * 通用助手固定在场不可移出；新成员加入后下一轮立即共享全部群聊上下文。
 * 当前成员采用钉钉式头像墙（头像 + 姓名平铺换行，悬停出现移出按钮），
 * 人数较多时可以滚动，不再用逐行列表占满弹窗。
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
import { Spinner } from "../ui/Spinner";
import { EmployeeAvatar } from "../employees/EmployeeAvatar";

const TILE_CLASS =
  "group/member relative flex min-w-0 flex-col items-center gap-0.5 rounded-lg px-0.5 pb-1 pt-1.5 transition-colors hover:bg-surface-hover/60";

const TILE_AVATAR = 36;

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

  return (
    <div className="space-y-4">
      {/* 固定成员：通用助手 + 当前成员（钉钉式头像墙） */}
      <div className="space-y-1.5">
        <p className="ui-type-label text-text-muted">
          {t("groups.members.current", { count: group.members.length + 1 })}
        </p>
        <div className="max-h-48 overflow-y-auto rounded-lg border border-border/60 p-1">
          <div className="grid grid-cols-[repeat(auto-fill,minmax(68px,1fr))] gap-0.5">
            <div className={TILE_CLASS}>
              <img
                src={claudeAvatarUrl}
                alt={DEFAULT_ASSISTANT.name}
                style={{ width: TILE_AVATAR, height: TILE_AVATAR }}
                className="shrink-0 rounded-lg object-cover ring-1 ring-border"
              />
              <span className="max-w-full truncate ui-type-sub leading-tight text-text">
                {DEFAULT_ASSISTANT.name}
              </span>
              <span className="max-w-full truncate ui-type-sub leading-tight text-text-muted">
                {t("groups.members.fixedRole")}
              </span>
            </div>
            {group.members.map((member) => (
              <div key={member.id} className={TILE_CLASS}>
                <div className="relative">
                  <EmployeeAvatar
                    employee={{ name: member.name, avatar: member.avatar }}
                    size={TILE_AVATAR}
                  />
                  <span
                    className={`absolute -right-1 -top-1 transition-opacity ${
                      busyId === member.id
                        ? "opacity-100"
                        : "opacity-0 group-hover/member:opacity-100 focus-within:opacity-100"
                    }`}
                  >
                    <IconButton
                      icon={
                        busyId === member.id ? (
                          <Spinner className="h-3 w-3" />
                        ) : (
                          <UserMinus className="h-3 w-3" />
                        )
                      }
                      label={t("groups.members.remove", { name: member.name })}
                      tone="danger"
                      size="xs"
                      className="border border-border bg-surface shadow-[var(--c-shadow-sm)]"
                      disabled={busyId !== null}
                      onClick={() => void handleRemove(member.id)}
                    />
                  </span>
                </div>
                <span className="max-w-full truncate ui-type-sub leading-tight text-text">
                  {member.name}
                </span>
                <span className="max-w-full truncate ui-type-sub leading-tight text-text-muted">
                  {!member.enabled
                    ? t("groups.members.disabled")
                    : member.role || t("chat.employee.fallbackRole")}
                </span>
              </div>
            ))}
          </div>
        </div>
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
          <div className="max-h-48 overflow-y-auto rounded-lg border border-border/60 p-1">
            <div className="grid grid-cols-[repeat(auto-fill,minmax(68px,1fr))] gap-0.5">
              {candidates.map((employee) => (
                <button
                  key={employee.id}
                  type="button"
                  aria-label={t("groups.members.add", { name: employee.name })}
                  disabled={busyId !== null}
                  onClick={() => void handleAdd(employee.id)}
                  className={`${TILE_CLASS} text-center disabled:cursor-not-allowed disabled:opacity-60`}
                >
                  <span className="relative">
                    <EmployeeAvatar employee={employee} size={TILE_AVATAR} />
                    <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full border border-accent/30 bg-surface text-accent opacity-0 transition-opacity group-hover/member:opacity-100 group-focus-visible/member:opacity-100">
                      {busyId === employee.id ? (
                        <Spinner className="h-3 w-3" />
                      ) : (
                        <UserPlus className="h-3 w-3" />
                      )}
                    </span>
                  </span>
                  <span className="max-w-full truncate ui-type-sub leading-tight text-text">
                    {employee.name}
                  </span>
                  <span className="max-w-full truncate ui-type-sub leading-tight text-text-muted">
                    {employee.role || t("chat.employee.fallbackRole")}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
