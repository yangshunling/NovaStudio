/**
 * 工作区绑定器 — 输入框旁的工作目录选择器（Radix Popover + cmdk Command）
 *
 * 项目不再作为会话的前置层级：新建会话后，用户在这里按需把会话绑定到一个
 * 本地文件夹。绑定后 Agent 在该目录运行，@ 提及与右侧工作区文件树也以它为根。
 *
 * 浮层定位 / Esc / 外部点击关闭由 Radix Popover 负责；候选项的键盘导航、
 * Enter 选择与搜索由 cmdk Command 负责。
 *
 * 列表数据复用 buildWorkspaceItems，与「管理工作区…」的条目、排序与样式保持一致。
 */

import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Command } from "cmdk";
import { useMemo, useState } from "react";
import { Check, Folder, Search, X } from "lucide-react";
import { IconAction } from "../ui/IconAction";
import {
  SELECTOR_ITEM_CLASS,
  SELECTOR_MENU_CLASS,
  SelectorChevron,
  SelectorMenuHeader,
} from "../ui/SelectorMenu";
import { ToolbarChip } from "../ui/ToolbarChip";
import { cn } from "../../lib/cn";
import { useChatStore } from "../../stores/chat";
import { switchWorkspace } from "../../lib/workspace-switch";
import { requestComposerFocus } from "../../lib/chat-events";
import { useT } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
import {
  buildWorkspaceItems,
  ItemIcon,
  useWorkspaceDefaultCwd,
} from "./WorkspaceMenu";

export function ProjectSelector() {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const projects = useChatStore((s) => s.projects);
  const currentProjectId = useChatStore((s) => s.currentProjectId);
  const setViewMode = useChatStore((s) => s.setViewMode);
  const setShowWorkspace = useChatStore((s) => s.setShowWorkspace);
  const defaultCwd = useWorkspaceDefaultCwd();

  const [open, setOpen] = useState(false);
  /** 工作区多时的搜索词 */
  const [query, setQuery] = useState("");

  const currentProject = projects.find((p) => p.id === currentProjectId);

  /**
   * 菜单项顺序：解绑（可选）→ 各工作区 → 管理工作区。
   */
  const menuItems = useMemo(
    () =>
      buildWorkspaceItems({ projects, currentProjectId, defaultCwd, locale }),
    [projects, currentProjectId, defaultCwd, locale],
  );

  /**
   * 搜索时只匹配工作区；管理入口不进入搜索态，
   * 避免搜索无结果时按 Enter 误跳到「工作区」页面（鼠标仍可点击底部管理项）。
   */
  const visibleItems = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return menuItems;
    return menuItems.filter(
      (item) =>
        item.kind !== "manage" &&
        (item.name.toLowerCase().includes(keyword) ||
          item.detail.toLowerCase().includes(keyword) ||
          (item.title ?? "").toLowerCase().includes(keyword)),
    );
  }, [menuItems, query]);

  /** 绑定 / 切换 / 解绑。已开始的会话换目录前确认上下文重置 */
  const choose = async (projectId: string | null) => {
    setOpen(false);
    const result = await switchWorkspace(projectId);
    // 选定工作区后自动展开右侧文件树；取消 / 被拦截时不打扰
    if (result === "switched" || result === "unchanged") {
      setShowWorkspace(true);
    }
    // 选完工作区回到输入框：菜单已关闭，焦点不应留在消失的列表项上
    requestComposerFocus();
  };

  /** 工作区的登记与删除统一在「工作区」页面完成 */
  const manageWorkspaces = () => {
    setOpen(false);
    setViewMode("workspaces");
  };

  return (
    <PopoverPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setQuery("");
      }}
    >
      <PopoverPrimitive.Trigger asChild>
        <ToolbarChip
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              if (!open) setOpen(true);
            }
          }}
          title={
            currentProject
              ? t("chat.project.titleWithCwd", { cwd: currentProject.cwd })
              : t("chat.project.titleNoProject")
          }
          leading={
            <Folder
              className={cn(
                "h-icon-sm w-icon-sm shrink-0",
                currentProject ? "text-accent" : "text-text-muted",
              )}
            />
          }
          label={currentProject?.name ?? t("chat.project.placeholder")}
          labelClassName="text-text"
          trailing={<SelectorChevron />}
        />
      </PopoverPrimitive.Trigger>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          asChild
          side="top"
          align="start"
          sideOffset={8}
          collisionPadding={8}
          // Esc 放弃选择后把焦点交还输入框；其它关闭方式（点击外部 / 选中）
          // 由各自动作决定焦点去向
          onEscapeKeyDown={() => requestComposerFocus()}
          // 阻止 Popover 关闭时把焦点抢回触发器按钮（如选中工作区后已聚焦输入框）
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          <Command
            shouldFilter={false}
            loop
            label={t("chat.workspace.searchPlaceholder")}
            className={cn(SELECTOR_MENU_CLASS, "flex max-h-72 w-dropdown flex-col")}
          >
            <SelectorMenuHeader
              title={t("chat.workspace.header")}
              hint={t("chat.selector.navHint")}
            />

            <div className="relative px-1 pb-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder={t("chat.workspace.searchPlaceholder")}
                className="ui-ring ui-control-sm w-full rounded-input bg-input-bg pl-8 pr-8 ui-type-note text-text outline-none transition-colors placeholder-text-muted focus:border-input-border-focus"
              />
              {query !== "" && (
                <IconAction
                  icon={<X className="h-3 w-3" />}
                  label={t("empty.clearSearch")}
                  tooltip={false}
                  title={t("empty.clearSearch")}
                  size="xs"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => setQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2"
                />
              )}
            </div>

            <Command.List
              label={t("chat.workspace.header")}
              className="min-h-0 flex-1 overflow-y-auto"
            >
              <Command.Empty className="px-2.5 py-2 ui-type-note text-text-muted">
                {query.trim()
                  ? t("chat.workspace.noMatches")
                  : t("chat.workspace.emptyHint")}
              </Command.Empty>
              {visibleItems.map((item) => (
                <Command.Item
                  key={item.key}
                  value={item.key}
                  onSelect={() => {
                    if (item.kind === "manage") manageWorkspaces();
                    else void choose(item.id);
                  }}
                  title={
                    item.title
                      ? `${item.name} · ${item.title}`
                      : `${item.name} · ${item.detail}`
                  }
                  className={cn(
                    SELECTOR_ITEM_CLASS,
                    item.current
                      ? "bg-surface-active text-text data-[selected=true]:bg-surface-hover"
                      : "text-text-secondary data-[selected=true]:bg-surface-hover data-[selected=true]:text-text",
                  )}
                >
                  <ItemIcon kind={item.kind} current={item.current} />
                  <span className="max-w-[55%] shrink-0 truncate ui-type-body font-medium">
                    {item.name}
                  </span>
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate text-text-muted",
                      item.kind === "manage" ? "ui-type-sub" : "ui-type-code-sm",
                    )}
                  >
                    {item.detail}
                  </span>
                  {item.current && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-accent" />
                  )}
                </Command.Item>
              ))}
            </Command.List>
          </Command>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
