/**
 * 团队成员选择器（新建团队与团队设置共用）
 *
 * - 顶部标题 + 已选人数提示（可选的「清空已选」）；
 * - 已选条固定展示「通用助手 + 已选成员」胶囊，点 × 移除；
 * - 下方为可搜索的头像墙，点击卡片加入 / 取消，已选卡片带强调描边与勾选角标。
 */

import { useMemo, useState } from "react";
import { Bot, Check, Plus, Users, X } from "lucide-react";
import { useT } from "../../i18n";
import { useEmployeesCatalog } from "../../hooks/useEmployeesCatalog";
import { GROUP_ASSISTANT } from "../../lib/default-assistant";
import claudeAvatarUrl from "../../assets/claude.png";
import { FieldLabel } from "../ui/Field";
import { SearchInput } from "../ui/SearchInput";
import { Spinner } from "../ui/Spinner";
import { EmployeeAvatar } from "../employees/EmployeeAvatar";
import { IconAction } from "../ui/IconAction";
import { GroupMemberTile } from "./GroupMemberTile";

export interface GroupMemberPickerMember {
  id: string;
  name: string;
  avatar: string | null;
}

export function GroupMemberPicker({
  selectedIds,
  selectedMembers,
  onToggle,
  onClear,
  busyId = null,
  assistantName = GROUP_ASSISTANT.name,
}: {
  /** 已选成员 id 集合（用于头像墙的选中态） */
  selectedIds: ReadonlySet<string>;
  /** 已选条展示顺序；可为停用成员（不在头像墙里） */
  selectedMembers: GroupMemberPickerMember[];
  /** 点击卡片或已选胶囊 × 切换成员 */
  onToggle: (employeeId: string) => void;
  /** 提供时显示「清空已选」 */
  onClear?: () => void;
  /** 正在增删的成员 id：该成员显示加载态，并暂时禁用其他操作 */
  busyId?: string | null;
  /** 通用助手（协调者）的展示名：随团队绑定的 Agent 执行器走 */
  assistantName?: string;
}) {
  const t = useT();
  const { employees, loading } = useEmployeesCatalog();
  const [query, setQuery] = useState("");

  const enabledEmployees = useMemo(
    () => employees.filter((employee) => employee.enabled),
    [employees],
  );
  const filteredEmployees = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return enabledEmployees;
    return enabledEmployees.filter(
      (employee) =>
        employee.name.toLowerCase().includes(keyword) ||
        (employee.role ?? "").toLowerCase().includes(keyword),
    );
  }, [enabledEmployees, query]);

  const busy = busyId !== null;

  return (
    <div className="space-y-2.5">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <FieldLabel label={t("groups.create.membersLabel")} />
          <p className="mt-0.5 ui-type-note text-text-muted">
            {t("groups.create.membersHint", { count: selectedMembers.length })}
          </p>
        </div>
        {onClear && selectedIds.size > 0 && (
          <button
            type="button"
            onClick={onClear}
            disabled={busy}
            className="ui-press shrink-0 rounded-md px-2 py-1 ui-type-sub text-text-muted transition-colors hover:bg-surface-hover hover:text-text disabled:cursor-not-allowed disabled:opacity-60"
          >
            {t("groups.members.clearSelection")}
          </button>
        )}
      </div>

      {/* 已选条：固定成员 + 已选数字员工 */}
      <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-xl border border-border/70 bg-surface-2/40 p-2">
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-accent/25 bg-accent-soft py-0.5 pl-0.5 pr-2 ui-type-sub text-text">
          {assistantName === GROUP_ASSISTANT.name ? (
            <img
              src={claudeAvatarUrl}
              alt=""
              draggable={false}
              className="h-5 w-5 rounded-md object-cover"
            />
          ) : (
            <span className="flex h-5 w-5 items-center justify-center rounded-md bg-surface-hover text-text-muted">
              <Bot className="h-3.5 w-3.5" />
            </span>
          )}
          <span className="max-w-28 truncate">{assistantName}</span>
          <span className="rounded-full bg-accent/15 px-1.5 py-px text-accent">
            {t("groups.members.fixedBadge")}
          </span>
        </span>
        {selectedMembers.map((member) => (
          <span
            key={member.id}
            className="inline-flex min-w-0 items-center gap-1.5 rounded-lg border border-border/70 bg-surface py-0.5 pl-0.5 pr-1 ui-type-sub text-text"
          >
            <EmployeeAvatar employee={member} size={20} />
            <span className="max-w-24 truncate">{member.name}</span>
            <IconAction
              icon={
                busyId === member.id ? (
                  <Spinner className="h-2.5 w-2.5" />
                ) : (
                  <X className="h-2.5 w-2.5" strokeWidth={2.5} />
                )
              }
              label={t("groups.members.remove", { name: member.name })}
              tone="error"
              size="xs"
              disabled={busy}
              onClick={() => onToggle(member.id)}
            />
          </span>
        ))}
      </div>

      {enabledEmployees.length > 0 && (
        <SearchInput
          widthClass="w-full"
          value={query}
          onChange={setQuery}
          placeholder={t("groups.members.searchPlaceholder")}
        />
      )}

      <div className="max-h-48 overflow-y-auto rounded-xl border border-border/60 bg-surface-2/30 p-1.5">
        {loading && enabledEmployees.length === 0 ? (
          <div className="flex items-center justify-center gap-2 px-3 py-8 ui-type-note text-text-muted">
            <Spinner className="h-3.5 w-3.5" />
            {t("groups.members.loading")}
          </div>
        ) : enabledEmployees.length === 0 ? (
          <div className="flex flex-col items-center gap-1.5 px-3 py-8 text-center">
            <Users className="h-5 w-5 text-text-muted" />
            <p className="ui-type-note text-text-muted">
              {t("groups.create.noEmployees")}
            </p>
          </div>
        ) : filteredEmployees.length === 0 ? (
          <div className="flex flex-col items-center gap-1.5 px-3 py-8 text-center">
            <Users className="h-5 w-5 text-text-muted" />
            <p className="ui-type-note text-text-muted">
              {t("groups.members.noMatches")}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(68px,1fr))] gap-1">
            {filteredEmployees.map((employee) => {
              const active = selectedIds.has(employee.id);
              const tileBusy = busyId === employee.id;
              return (
                <GroupMemberTile
                  key={employee.id}
                  name={employee.name}
                  role={employee.role || t("chat.employee.fallbackRole")}
                  avatar={employee.avatar}
                  avatarSize={34}
                  selected={active}
                  ariaPressed={active}
                  ariaLabel={t("groups.members.add", { name: employee.name })}
                  disabled={busy}
                  onClick={() => onToggle(employee.id)}
                  badge={
                    <span
                      aria-hidden
                      className={`grid h-4 w-4 place-items-center rounded-full border-2 transition-[opacity,scale,background-color,color] duration-[var(--c-motion-fast)] ${
                        active
                          ? "scale-100 border-surface bg-accent text-accent-foreground opacity-100"
                          : "scale-75 border-border bg-surface text-text-muted opacity-0 group-hover/tile:scale-100 group-hover/tile:opacity-100 group-focus-visible/tile:scale-100 group-focus-visible/tile:opacity-100"
                      }`}
                    >
                      {tileBusy ? (
                        <Spinner className="h-2.5 w-2.5" />
                      ) : active ? (
                        <Check className="h-2.5 w-2.5" strokeWidth={3} />
                      ) : (
                        <Plus className="h-2.5 w-2.5" strokeWidth={2.5} />
                      )}
                    </span>
                  }
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
