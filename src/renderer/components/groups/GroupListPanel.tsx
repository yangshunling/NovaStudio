/**
 * 数字团队页左栏 — 群列表
 *
 * 与会话列表同款 ListPane / ListItem / EmptyState 组件：
 * 顶部「+」新建团队，行内展示头像堆叠、群名、最后一条消息与运行状态，
 * 右键菜单提供重命名与删除。
 */

import { useEffect, useMemo, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import {
  Building2,
  Network,
  PenLine,
  Pin,
  PinOff,
  Plus,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type { GroupSummary, GroupType } from "@shared/types";
import { formatHm } from "@shared/time";
import { useT } from "../../i18n";
import { toMessage } from "../../lib/utils";
import { requestComposerFocus } from "../../lib/chat-events";
import { useChatStore } from "../../stores/chat";
import { useGroupsStore } from "../../stores/groups";
import { groupAssistantName } from "../../lib/default-assistant";
import { confirmDialog } from "../../stores/confirm";
import { toast } from "../../stores/toast";
import { useContextMenu } from "../../hooks/useContextMenu";
import { ListPane, ListItem } from "../ui/ListPane";
import { cn } from "../../lib/cn";
import { SearchInput } from "../ui/SearchInput";
import { EmptyState } from "../ui/EmptyState";
import { IconButton } from "../ui/IconButton";
import { Spinner } from "../ui/Spinner";
import { MENU_WIDTH, MenuItem, MenuPanel } from "../ui/Menu";
import { Button } from "../ui/Button";
import { Dialog, DialogActions } from "../ui/Dialog";
import { Field, TextInput } from "../ui/Field";
import { GroupAvatarGrid } from "./GroupAvatarGrid";
import {
  GroupCreateDialog,
  type GroupCreateType,
} from "./GroupCreateDialog";

const GROUP_TYPE_META: Record<
  GroupType,
  {
    labelKey:
      | "groups.create.type.company"
      | "groups.create.type.department"
      | "groups.create.type.internal";
    className: string;
  }
> = {
  company: {
    labelKey: "groups.create.type.company",
    className: "border-accent/30 bg-accent-soft text-accent-hover",
  },
  department: {
    labelKey: "groups.create.type.department",
    className: "border-accent/30 bg-accent-soft text-accent-hover",
  },
  internal: {
    labelKey: "groups.create.type.internal",
    className: "border-accent/30 bg-accent-soft text-accent-hover",
  },
};

export function GroupListPanel({
  onRequestClose,
}: {
  onRequestClose?: () => void;
} = {}) {
  const t = useT();
  const groups = useGroupsStore((s) => s.groups);
  const loaded = useGroupsStore((s) => s.loaded);
  const loading = useGroupsStore((s) => s.loading);
  const error = useGroupsStore((s) => s.error);
  const currentSessionId = useChatStore((s) => s.currentSessionId);
  const load = useGroupsStore((s) => s.load);
  const selectGroup = useGroupsStore((s) => s.selectGroup);
  const renameGroup = useGroupsStore((s) => s.renameGroup);
  const deleteGroup = useGroupsStore((s) => s.deleteGroup);
  const setGroupPinned = useGroupsStore((s) => s.setGroupPinned);
  const streamingBySession = useChatStore((s) => s.streamingBySession);
  const sessions = useChatStore((s) => s.sessions);
  const agents = useChatStore((s) => s.agents);

  const [query, setQuery] = useState("");
  const [createType, setCreateType] = useState<GroupCreateType | null>(null);
  const [typeMenu, setTypeMenu] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [renameTarget, setRenameTarget] = useState<GroupSummary | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renaming, setRenaming] = useState(false);

  const { menu, openAt, close } =
    useContextMenu<GroupSummary>();

  /*
   * 列表兜底自加载：不依赖外层同步 hook 一定触发（例如开发期 HMR 重建了
   * store、切页时序竞态等）。已加载过则 load() 直接返回，不会重复请求。
   */
  useEffect(() => {
    if (!loaded) void load().catch(() => {});
  }, [loaded, load]);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return groups;
    return groups.filter((group) => {
      return (
        group.name.toLowerCase().includes(keyword) ||
        group.members.some((member) => member.name.toLowerCase().includes(keyword)) ||
        (group.lastMessage ?? "").toLowerCase().includes(keyword)
      );
    });
  }, [groups, query]);

  /** 置顶与未置顶分栏展示，避免混排时难以区分 */
  const sections = useMemo(() => {
    const pinned = filtered.filter((group) => group.pinnedAt !== null);
    const unpinned = filtered.filter((group) => group.pinnedAt === null);
    return [
      {
        id: "pinned" as const,
        label: t("groups.list.group.pinned"),
        items: pinned,
      },
      {
        id: "unpinned" as const,
        label: t("groups.list.group.unpinned"),
        items: unpinned,
      },
    ].filter((section) => section.items.length > 0);
  }, [filtered, t]);

  const openTypeMenu = (event: ReactMouseEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setTypeMenu({ x: rect.right - MENU_WIDTH, y: rect.bottom + 4 });
  };

  const startCreate = (type: GroupCreateType) => {
    setTypeMenu(null);
    setCreateType(type);
  };

  const requestRename = (group: GroupSummary) => {
    setRenameTarget(group);
    setRenameValue(group.name);
  };

  const submitRename = async () => {
    if (!renameTarget || renaming) return;
    const next = renameValue.trim();
    if (!next) return;
    setRenaming(true);
    try {
      await renameGroup(renameTarget.id, next);
      setRenameTarget(null);
    } catch (err) {
      toast.error(toMessage(err), 5000);
    } finally {
      setRenaming(false);
    }
  };

  /** 置顶后群会跳到列表顶部；失败时提示并保持原状态 */
  const togglePin = (group: GroupSummary) => {
    void setGroupPinned(group.id, !group.pinnedAt).catch((err) => {
      toast.error(toMessage(err), 5000);
    });
  };

  const requestDelete = async (group: GroupSummary) => {
    const confirmed = await confirmDialog({
      title: t("groups.delete.title"),
      message: t("groups.delete.message", { name: group.name }),
      confirmLabel: t("groups.delete.confirm"),
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      await deleteGroup(group.id);
    } catch (err) {
      toast.error(toMessage(err), 5000);
    }
  };

  return (
    <ListPane
      title={t("groups.list.title")}
      count={groups.length}
      action={
        <div className="flex items-center gap-0.5">
          <IconButton
            icon={<Plus className="h-4 w-4" />}
            label={t("groups.create.title")}
            tone="accent"
            onClick={openTypeMenu}
          />
          {onRequestClose && (
            <IconButton
              icon={<X className="h-4 w-4" />}
              label={t("chat.tabs.close")}
              tone="muted"
              size="sm"
              onClick={onRequestClose}
            />
          )}
        </div>
      }
      toolbar={
        groups.length > 0 ? (
          <SearchInput
            widthClass="w-full"
            value={query}
            onChange={setQuery}
            placeholder={t("groups.list.searchPlaceholder")}
          />
        ) : undefined
      }
    >
      {groups.length === 0 && !loaded ? (
        <div className="flex justify-center py-6 text-text-muted">
          <Spinner className="h-4 w-4" />
        </div>
      ) : groups.length === 0 && error ? (
        <EmptyState
          size="compact"
          icon={<Users />}
          title={t("groups.list.loadFailed")}
          description={error}
          action={
            <Button size="sm" onClick={() => void load(true).catch(() => {})}>
              {t("common.retry")}
            </Button>
          }
        />
      ) : groups.length === 0 ? (
        <EmptyState
          size="compact"
          icon={<Users />}
          title={t("groups.list.emptyTitle")}
          description={t("groups.list.emptyDescription")}
          action={
            <Button
              size="sm"
              variant="primary"
              icon={<Plus className="h-3.5 w-3.5" />}
              onClick={openTypeMenu}
            >
              {t("groups.create.title")}
            </Button>
          }
        />
      ) : (
        <>
          {filtered.length === 0 ? (
            <EmptyState
              size="compact"
              icon={<Users />}
              title={t("groups.list.noMatchesTitle")}
              description={t("groups.list.noMatchesDescription", {
                query: query.trim(),
              })}
              action={
                <Button size="sm" onClick={() => setQuery("")}>
                  {t("groups.list.clearSearch")}
                </Button>
              }
            />
          ) : (
            <div className="space-y-1">
              {sections.map((section) => (
                <div key={section.id} className="pb-1">
                  <div className="ui-group-seam flex items-center gap-1.5 px-2 pb-1 pt-1.5 text-text-muted">
                    {section.id === "pinned" && (
                      <Pin className="h-3 w-3 shrink-0" aria-hidden />
                    )}
                    <span className="ui-type-sub font-medium">
                      {section.label}
                    </span>
                    <span className="ui-count-badge">
                      {section.items.length}
                    </span>
                  </div>
                  <div className="space-y-0.5">
                    {section.items.map((group) => {
                      const sessionId = group.session.id;
                      const liveSession = sessions.find(
                        (item) => item.id === sessionId,
                      );
                      const running = Boolean(streamingBySession[sessionId]);
                      const subtitle =
                        group.lastMessage ||
                        t("groups.list.memberSummary", {
                          count: group.members.length + 1,
                        });
                      return (
                        <ListItem
                          key={group.id}
                          active={currentSessionId === sessionId}
                          leading={
                            <GroupAvatarGrid
                              members={group.members}
                              size={36}
                              assistantName={groupAssistantName(group.agentId, agents)}
                              assistantIsClaude={(group.agentId || "claude") === "claude"}
                            />
                          }
                          title={group.name}
                          subtitle={subtitle}
                          titleAttr={group.name}
                          trailingAlign="title"
                          onClick={() => {
                            void selectGroup(group.id);
                            requestComposerFocus();
                            onRequestClose?.();
                          }}
                          onContextMenu={(event) => openAt(group, event)}
                          trailing={
                            <span className="ml-auto flex shrink-0 items-center gap-1.5">
                              <span
                                className={cn(
                                  "inline-flex shrink-0 items-center rounded border px-1 leading-[14px] font-medium",
                                  (
                                    GROUP_TYPE_META[group.groupType] ??
                                    GROUP_TYPE_META.internal
                                  ).className,
                                )}
                                style={{ fontSize: "var(--c-font-size-micro)" }}
                              >
                                {
                                  t(
                                    (
                                      GROUP_TYPE_META[group.groupType] ??
                                      GROUP_TYPE_META.internal
                                    ).labelKey,
                                  )
                                }
                              </span>
                              {running ? (
                                <span className="ui-running-pulse flex h-2.5 shrink-0 items-end gap-[2px]">
                                  <i aria-hidden />
                                  <i aria-hidden />
                                  <i aria-hidden />
                                </span>
                              ) : (
                                <span className="shrink-0 ui-type-sub tabular-nums text-text-muted">
                                  {formatHm(
                                    liveSession?.updatedAt ??
                                      group.session.updatedAt,
                                  )}
                                </span>
                              )}
                            </span>
                          }
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
          {loading && groups.length > 0 && (
            <div className="flex justify-center py-2 text-text-muted">
              <Spinner className="h-3.5 w-3.5" />
            </div>
          )}
        </>
      )}

      {menu && (
        <MenuPanel onClose={close} x={menu.x} y={menu.y}>
          <MenuItem
            icon={menu.value.pinnedAt !== null ? PinOff : Pin}
            label={
              menu.value.pinnedAt !== null
                ? t("groups.action.unpin")
                : t("groups.action.pin")
            }
            onClick={() => {
              const target = menu.value;
              close();
              togglePin(target);
            }}
          />
          <MenuItem
            icon={PenLine}
            label={t("groups.action.rename")}
            onClick={() => {
              const target = menu.value;
              close();
              requestRename(target);
            }}
          />
          <MenuItem
            icon={Trash2}
            label={t("groups.action.delete")}
            danger
            onClick={() => {
              const target = menu.value;
              close();
              void requestDelete(target);
            }}
          />
        </MenuPanel>
      )}

      {typeMenu && (
        <MenuPanel
          onClose={() => setTypeMenu(null)}
          x={typeMenu.x}
          y={typeMenu.y}
        >
          <MenuItem
            icon={Building2}
            label={t("groups.create.type.company")}
            onClick={() => startCreate("company")}
          />
          <MenuItem
            icon={Network}
            label={t("groups.create.type.department")}
            onClick={() => startCreate("department")}
          />
          <MenuItem
            icon={Users}
            label={t("groups.create.type.internal")}
            onClick={() => startCreate("internal")}
          />
        </MenuPanel>
      )}

      <GroupCreateDialog
        open={createType !== null}
        type={createType ?? "internal"}
        onClose={() => setCreateType(null)}
      />

      <Dialog
        open={renameTarget !== null}
        onClose={() => setRenameTarget(null)}
        title={t("groups.action.rename")}
        width="sm"
      >
        <Field label={t("groups.create.nameLabel")} required>
          <TextInput
            value={renameValue}
            maxLength={60}
            autoFocus
            onChange={(event) => setRenameValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === "Enter") {
                event.preventDefault();
                void submitRename();
              }
            }}
          />
        </Field>
        <DialogActions>
          <Button
            onClick={() => setRenameTarget(null)}
            disabled={renaming}
          >
            {t("groups.action.cancel")}
          </Button>
          <Button
            variant="primary"
            loading={renaming}
            disabled={!renameValue.trim()}
            onClick={() => void submitRename()}
          >
            {t("groups.action.save")}
          </Button>
        </DialogActions>
      </Dialog>
    </ListPane>
  );
}
