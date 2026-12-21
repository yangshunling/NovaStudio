/**
 * 团队成员管理：当前成员（可移出）+ 添加成员（可搜索的候选墙）
 *
 * 通用助手固定在场不可移出；新成员加入后下一轮立即共享全部群聊上下文。
 * 四类卡片（固定助手 / 当前成员 / 候选成员 / 新建可选）统一走 GroupMemberTile：
 * - 当前成员：头像右上角常驻「移出」按钮（悬停变红）；
 * - 添加成员：头像右上角常驻「+」角标，整卡可点，悬停显出强调色。
 */

import { useEffect, useMemo, useState } from "react";
import { Lock, Plus, Users, X } from "lucide-react";
import type { GroupSummary } from "@shared/types";
import { useT } from "../../i18n";
import { toMessage } from "../../lib/utils";
import { useEmployeesCatalog } from "../../hooks/useEmployeesCatalog";
import { useGroupsStore } from "../../stores/groups";
import { toast } from "../../stores/toast";
import { DEFAULT_ASSISTANT } from "../../lib/default-assistant";
import claudeAvatarUrl from "../../assets/claude.png";
import { SearchInput } from "../ui/SearchInput";
import { Spinner } from "../ui/Spinner";
import { GroupMemberTile } from "./GroupMemberTile";
import { IconAction } from "../ui/IconAction";

const TILE_AVATAR = 40;

const WALL_CLASS =
  "grid max-h-52 grid-cols-[repeat(auto-fill,minmax(78px,1fr))] gap-1 overflow-y-auto p-1.5";

export function GroupMembersPanel({ group }: { group: GroupSummary }) {
  const t = useT();
  const { employees, loading } = useEmployeesCatalog();
  const addMembers = useGroupsStore((s) => s.addMembers);
  const removeMember = useGroupsStore((s) => s.removeMember);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    setQuery("");
  }, [group.id]);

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
  const filteredCandidates = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return candidates;
    return candidates.filter(
      (employee) =>
        employee.name.toLowerCase().includes(keyword) ||
        (employee.role ?? "").toLowerCase().includes(keyword),
    );
  }, [candidates, query]);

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

  const memberCount = group.members.length + 1;

  return (
    <div className="space-y-5">
      {/* 当前成员：通用助手（固定）+ 已加入的数字员工 */}
      <section className="space-y-2">
        <p className="ui-type-label text-text-muted">
          {t("groups.members.current", { count: memberCount })}
        </p>
        <div className="rounded-xl border border-border/60 bg-surface-2/30">
          <div className={WALL_CLASS}>
            {/* 固定成员：通用助手 */}
            <GroupMemberTile
              fixed
              name={DEFAULT_ASSISTANT.name}
              role={t("groups.members.fixedRole")}
              avatar={claudeAvatarUrl}
              avatarSize={TILE_AVATAR}
              title={t("groups.members.fixedBadge")}
              badge={
                <span
                  title={t("groups.members.fixedBadge")}
                  className="grid h-5 w-5 place-items-center rounded-full border border-accent/25 bg-surface text-accent shadow-[var(--c-shadow-sm)]"
                >
                  <Lock className="h-2.5 w-2.5" strokeWidth={2.5} />
                </span>
              }
            />

            {group.members.map((member) => {
              const busy = busyId === member.id;
              return (
                <GroupMemberTile
                  key={member.id}
                  muted={!member.enabled}
                  name={member.name}
                  role={
                    !member.enabled
                      ? t("groups.members.disabled")
                      : member.role || t("chat.employee.fallbackRole")
                  }
                  avatar={member.avatar}
                  avatarSize={TILE_AVATAR}
                  badge={
                    <IconAction
                      icon={
                        busy ? (
                          <Spinner className="h-3 w-3" />
                        ) : (
                          <X className="h-3 w-3" strokeWidth={2.5} />
                        )
                      }
                      label={t("groups.members.remove", { name: member.name })}
                      tooltip={false}
                      title={t("groups.members.remove", { name: member.name })}
                      tone="plain"
                      size="xs"
                      disabled={busyId !== null}
                      onClick={() => void handleRemove(member.id)}
                      className="rounded-full border border-border bg-surface text-text-muted shadow-[var(--c-shadow-sm)] hover:border-error/50 hover:bg-error-bg hover:text-error disabled:cursor-not-allowed"
                    />
                  }
                />
              );
            })}
          </div>
        </div>
      </section>

      {/* 添加成员：已启用且不在群里的员工 */}
      <section className="space-y-2">
        <p className="ui-type-label text-text-muted">
          {t("groups.members.addSection")}
        </p>
        {candidates.length > 0 && (
          <SearchInput
            widthClass="w-full"
            value={query}
            onChange={setQuery}
            placeholder={t("groups.members.searchPlaceholder")}
          />
        )}
        {loading && candidates.length === 0 ? (
          <div className="flex items-center gap-2 px-1 py-2 ui-type-note text-text-muted">
            <Spinner className="h-3.5 w-3.5" />
            {t("groups.members.loading")}
          </div>
        ) : candidates.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border/70 px-3 py-4 text-center ui-type-note text-text-muted">
            {t("groups.members.noCandidates")}
          </p>
        ) : filteredCandidates.length === 0 ? (
          <div className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-border/70 px-3 py-5 text-center">
            <Users className="h-4 w-4 text-text-muted" />
            <p className="ui-type-note text-text-muted">
              {t("groups.members.noMatches")}
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-border/60 bg-surface-2/30">
            <div className={WALL_CLASS}>
              {filteredCandidates.map((employee) => {
                const busy = busyId === employee.id;
                return (
                  <GroupMemberTile
                    key={employee.id}
                    variant="add"
                    name={employee.name}
                    role={employee.role || t("chat.employee.fallbackRole")}
                    avatar={employee.avatar}
                    avatarSize={TILE_AVATAR}
                    disabled={busyId !== null}
                    ariaLabel={t("groups.members.add", { name: employee.name })}
                    onClick={() => void handleAdd(employee.id)}
                    badge={
                      <span
                        aria-hidden
                        className="grid h-5 w-5 place-items-center rounded-full border border-accent/30 bg-surface text-accent shadow-[var(--c-shadow-sm)] transition-colors group-hover/tile:border-accent group-hover/tile:bg-accent group-hover/tile:text-accent-foreground"
                      >
                        {busy ? (
                          <Spinner className="h-3 w-3" />
                        ) : (
                          <Plus className="h-3 w-3" strokeWidth={2.5} />
                        )}
                      </span>
                    }
                  />
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
