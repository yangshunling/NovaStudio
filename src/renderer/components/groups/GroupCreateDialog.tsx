/**
 * 新建团队：身份预览、群名、工作区（必选）、成员多选
 *
 * 通用助手固定在场，不出现在成员候选里；成员只列已启用的数字员工。
 * 团队必须绑定一个工作区，成员的产物写入该目录；权限固定最高，模型跟随 Claude 默认。
 *
 * 成员选择交互：
 * - 顶部实时预览群头像宫格与群名；
 * - 已选条固定展示「通用助手 + 已选成员」胶囊，点 × 可逐个移除；
 * - 下方为可搜索的头像墙，点击卡片加入 / 取消，已选卡片带强调描边与勾选角标。
 */

import { useEffect, useMemo, useState } from "react";
import { Check, Plus, Users, X } from "lucide-react";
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
import { SearchInput } from "../ui/SearchInput";
import { Spinner } from "../ui/Spinner";
import { EmployeeAvatar } from "../employees/EmployeeAvatar";
import { GroupMemberTile } from "./GroupMemberTile";
import { IconAction } from "../ui/IconAction";
import { WorkspacePicker } from "./WorkspacePicker";
import { GroupAvatarGrid } from "./GroupAvatarGrid";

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
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName("");
    setProjectId("");
    setSelected(new Set());
    setQuery("");
  }, [open]);

  const enabledEmployees = useMemo(
    () => employees.filter((employee) => employee.enabled),
    [employees],
  );
  const selectedMembers = useMemo(
    () => enabledEmployees.filter((employee) => selected.has(employee.id)),
    [enabledEmployees, selected],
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

  const toggleMember = (id: string) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const clearMembers = () => setSelected(new Set());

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
        {/* 实时预览：群头像宫格随已选成员变化 */}
        <div className="flex items-center gap-3.5 rounded-2xl border border-border/70 bg-surface-2/50 p-3.5">
          <GroupAvatarGrid members={selectedMembers} size={56} />
          <div className="min-w-0 flex-1">
            <p
              className={`truncate ui-type-title ${
                name.trim() ? "text-text" : "text-text-muted"
              }`}
            >
              {name.trim() || t("groups.create.unnamed")}
            </p>
            <p className="mt-1 ui-type-sub text-text-muted">
              {t("groups.create.membersHint", { count: selected.size })}
            </p>
          </div>
        </div>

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
        </div>

        {/* 成员选择 */}
        <div className="space-y-2.5">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="ui-type-label text-text">
                {t("groups.create.membersLabel")}
              </p>
              <p className="mt-0.5 ui-type-sub text-text-muted">
                {t("groups.create.membersHint", { count: selected.size })}
              </p>
            </div>
            {selected.size > 0 && (
              <button
                type="button"
                onClick={clearMembers}
                className="ui-press shrink-0 rounded-md px-2 py-1 ui-type-sub text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
              >
                {t("groups.members.clearSelection")}
              </button>
            )}
          </div>

          {/* 已选条：固定成员 + 已选数字员工 */}
          <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-xl border border-border/70 bg-surface-2/40 p-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-accent/25 bg-accent-soft py-0.5 pl-0.5 pr-2 ui-type-sub text-text">
              <img
                src={claudeAvatarUrl}
                alt=""
                draggable={false}
                className="h-5 w-5 rounded-md object-cover"
              />
              <span className="max-w-28 truncate">{DEFAULT_ASSISTANT.name}</span>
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
                  icon={<X className="h-2.5 w-2.5" strokeWidth={2.5} />}
                  label={t("groups.members.remove", { name: member.name })}
                  tone="error"
                  size="xs"
                  onClick={() => toggleMember(member.id)}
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

          <div className="max-h-56 overflow-y-auto rounded-xl border border-border/60 bg-surface-2/30 p-2">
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
              <div className="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-1.5">
                {filteredEmployees.map((employee) => {
                  const active = selected.has(employee.id);
                  return (
                    <GroupMemberTile
                      key={employee.id}
                      name={employee.name}
                      role={employee.role || t("chat.employee.fallbackRole")}
                      avatar={employee.avatar}
                      avatarSize={44}
                      selected={active}
                      ariaPressed={active}
                      ariaLabel={t("groups.members.add", { name: employee.name })}
                      onClick={() => toggleMember(employee.id)}
                      badge={
                        <span
                          aria-hidden
                          className={`grid h-5 w-5 place-items-center rounded-full border-2 transition-[opacity,scale,background-color,color] duration-[var(--c-motion-fast)] ${
                            active
                              ? "scale-100 border-surface bg-accent text-accent-foreground opacity-100"
                              : "scale-75 border-border bg-surface text-text-muted opacity-0 group-hover/tile:scale-100 group-hover/tile:opacity-100 group-focus-visible/tile:scale-100 group-focus-visible/tile:opacity-100"
                          }`}
                        >
                          {active ? (
                            <Check className="h-3 w-3" strokeWidth={3} />
                          ) : (
                            <Plus className="h-3 w-3" strokeWidth={2.5} />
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
