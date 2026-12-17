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

import { useCallback, useEffect, useRef, useState } from "react";
import { CenterPane } from "./CenterPane";
import { SessionListPanel } from "./SessionListPanel";
import { SessionRail } from "./SessionRail";
import { useIsNarrowViewport } from "../../hooks/useMediaQuery";
import { useT } from "../../i18n";
import { isTopOverlay, popOverlay, pushOverlay } from "../ui/overlayStack";
import { useFocusTrap } from "../ui/useFocusTrap";

/** 窄屏下临时展开的完整会话列表：覆盖层抽屉，Esc / 点遮罩 / 选中会话后收起 */
function NarrowSessionDrawer({
  ariaLabel,
  onClose,
}: {
  ariaLabel: string;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef({});

  useEffect(() => {
    const layer = layerRef.current;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    pushOverlay(layer);
    const frame = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (panel && !panel.contains(document.activeElement)) panel.focus();
    });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (isTopOverlay(layer)) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey);
      popOverlay(layer);
      previous?.focus({ preventScroll: true });
    };
  }, [onClose]);

  useFocusTrap(panelRef, layerRef.current, true);

  return (
    <div
      className="absolute inset-0 z-50 flex"
      role="presentation"
    >
      <div
        aria-hidden
        className="ui-overlay-in absolute inset-0 bg-bg/70"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        tabIndex={-1}
        className="ui-drawer-left-in relative flex h-full flex-col shadow-[var(--c-shadow)] outline-none"
      >
        <SessionListPanel onRequestClose={onClose} />
      </div>
    </div>
  );
}

export function SessionsView() {
  const t = useT();
  const isNarrow = useIsNarrowViewport();
  const [listOpen, setListOpen] = useState(false);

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
          <SessionRail onExpandList={openList} />
        ) : (
          <SessionListPanel />
        )}
        <CenterPane />
      </div>
      {isNarrow && listOpen && (
        <NarrowSessionDrawer
          ariaLabel={t("chat.session.title")}
          onClose={closeList}
        />
      )}
    </div>
  );
}
