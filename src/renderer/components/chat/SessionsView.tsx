/**
 * 会话页 — 左侧扁平会话列表 + 右侧会话详情
 *
 * 会话不再按项目分组展示：新建会话即进入空白对话，需要读写本地文件时
 * 在输入框旁绑定项目（工作目录）。项目选择从「创建会话的前置步骤」
 * 变成「会话的可选上下文」，与主流 AI 客户端的心智保持一致。
 *
 * 窄屏适配：
 * - 窗口宽度 >= 1024px：保持完整会话列表（268px）+ 对话区三栏原状；
 * - 窗口宽度 < 1024px：会话列表自动折叠为 48px 图标侧栏，需要时以
 *   覆盖层抽屉临时展开，不占常驻宽度，也不写入宽屏的持久化偏好。
 */

import { useCallback, useEffect, useState } from "react";
import { CenterPane } from "./CenterPane";
import { SessionListPanel } from "./SessionListPanel";
import { SessionRail } from "./SessionRail";
import { GroupListPanel } from "../groups/GroupListPanel";
import { GroupEmptyCenter } from "../groups/GroupEmptyCenter";
import { useChatStore } from "../../stores/chat";
import { useGroupsStore } from "../../stores/groups";
import { useIsNarrowViewport } from "../../hooks/useMediaQuery";
import { useT } from "../../i18n";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useDialogFocusRestore } from "../../hooks/useDialogFocusRestore";

/**
 * 窄屏下临时展开的完整会话列表：覆盖层抽屉（Radix Dialog）。
 *
 * 不用 Portal：抽屉只覆盖会话页主体，不盖住侧栏 / 标题栏；
 * 遮罩、Esc、焦点陷阱与焦点归还由 Radix Dialog 负责。
 */
function NarrowSessionDrawer({
  ariaLabel,
  onClose,
  groups = false,
}: {
  ariaLabel: string;
  onClose: () => void;
  groups?: boolean;
}) {
  const { contentRef, onOpenAutoFocus, onCloseAutoFocus } =
    useDialogFocusRestore();

  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogPrimitive.Overlay
        data-slot="narrow-drawer-overlay"
        className="ui-overlay absolute inset-0 z-50 bg-scrim backdrop-blur-[2px]"
      />
      <DialogPrimitive.Content
        ref={contentRef}
        tabIndex={-1}
        data-slot="narrow-drawer-content"
        onOpenAutoFocus={onOpenAutoFocus}
        onCloseAutoFocus={onCloseAutoFocus}
        // 点击遮罩不关闭抽屉
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        className="ui-drawer-left absolute inset-y-0 left-0 z-50 flex flex-col shadow-[var(--c-shadow)] outline-none"
      >
        <DialogPrimitive.Title className="sr-only">
          {ariaLabel}
        </DialogPrimitive.Title>
        {groups ? (
          <GroupListPanel onRequestClose={onClose} />
        ) : (
          <SessionListPanel onRequestClose={onClose} />
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Root>
  );
}

export function SessionsView() {
  const t = useT();
  const isNarrow = useIsNarrowViewport();
  const [listOpen, setListOpen] = useState(false);
  const viewMode = useChatStore((s) => s.viewMode);
  const groupsLoaded = useGroupsStore((s) => s.loaded);
  const groupCount = useGroupsStore((s) => s.groups.length);
  const isGroups = viewMode === "groups";
  /*
   * 空态只在「群列表确实加载完成且一个群都没有」时出现；
   * 不能拿「当前没选中群」当空态——重载 / 状态恢复期间群列表可能已在，
   * 但选中态尚未对齐，此时应展示对话区等待自动选中，而不是误报还没有团队。
   */
  const groupsEmpty = isGroups && groupsLoaded && groupCount === 0;

  /*
   * 跨过断点回到宽屏时重置临时展开态；窄屏展开只存在于本次组件状态，
   * 不写入 localStorage，因此不会覆盖用户在宽屏下的折叠偏好。
   */
  useEffect(() => {
    if (!isNarrow) setListOpen(false);
  }, [isNarrow]);

  const openList = useCallback(() => setListOpen(true), []);
  const closeList = useCallback(() => setListOpen(false), []);

  return (
    <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
      <div className="ui-page ui-page-enter relative z-10 flex min-h-0 flex-1 overflow-hidden rounded-xl">
        {isNarrow ? (
          <SessionRail onExpandList={openList} groups={isGroups} />
        ) : isGroups ? (
          <GroupListPanel />
        ) : (
          <SessionListPanel />
        )}
        {/* 中间区域常驻挂载（终端 / 预览不丢），无群时用空态占位 */}
        <div
          className={
            groupsEmpty
              ? "hidden"
              : "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
          }
        >
          <CenterPane />
        </div>
        {groupsEmpty && <GroupEmptyCenter />}
      </div>
      {isNarrow && listOpen && (
        <NarrowSessionDrawer
          ariaLabel={
            isGroups ? t("groups.list.title") : t("chat.session.title")
          }
          onClose={closeList}
          groups={isGroups}
        />
      )}
    </div>
  );
}
