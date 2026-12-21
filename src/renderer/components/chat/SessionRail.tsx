/**
 * 会话列表图标栏（窗口宽度 < 1024px 时替代完整会话列表）
 *
 * 窄窗口下 268px 的会话列表会把对话区挤到几乎不可用，因此自动折叠成
 * 48px 图标侧栏（类似 VS Code 的活动栏）：
 * - 顶部按钮展开完整会话列表（以覆盖层抽屉形式，按需出现，不占常驻宽度）；
 * - 「新建会话」快捷入口；
 * - 最近会话以图标快捷方式纵向排列，悬停 / 聚焦显示会话标题与运行状态。
 *
 * 只读 store 与现有 UI 原语，不改动会话状态结构。
 */

import { useEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { MessageSquare, PanelLeftOpen, Plus } from "lucide-react";
import { useChatStore } from "../../stores/chat";
import { useGroupsStore } from "../../stores/groups";
import { useFileViewerStore } from "../../stores/fileViewer";
import { usePermissionPromptStore } from "../../stores/permissionPrompt";
import { requestComposerFocus } from "../../lib/chat-events";
import { useStartNewSession } from "../../hooks/useStartNewSession";
import { useT } from "../../i18n";
import { Tooltip } from "../ui/Tooltip";
import type { Session } from "@shared/types";

interface RailButtonProps {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  ariaExpanded?: boolean;
}

function RailButton({ icon, label, onClick, ariaExpanded }: RailButtonProps) {
  return (
    <Tooltip content={label} side="right">
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        aria-expanded={ariaExpanded}
        className="ui-nav-item relative flex h-9 w-9 items-center justify-center rounded-lg text-text-secondary outline-none hover:bg-surface-hover hover:text-text focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        <span aria-hidden className="ui-nav-rail" />
        {icon}
      </button>
    </Tooltip>
  );
}

function orderSessions(sessions: Session[]): Session[] {
  return [...sessions].sort((a, b) => {
    const pinDiff = (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0);
    if (pinDiff !== 0) return pinDiff;
    return b.updatedAt - a.updatedAt;
  });
}

interface SessionRailProps {
  /** 展开完整会话列表（覆盖层抽屉） */
  onExpandList: () => void;
  /** 是否处于「数字团队」视图：此时快捷栏只列群会话，不提供新建普通会话 */
  groups?: boolean;
}

export function SessionRail({ onExpandList, groups = false }: SessionRailProps) {
  const t = useT();
  const sessions = useChatStore((s) => s.sessions);
  const currentSessionId = useChatStore((s) => s.currentSessionId);
  const streamingBySession = useChatStore((s) => s.streamingBySession);
  const permissionCountBySession = usePermissionPromptStore(
    (s) => s.countBySession,
  );
  const selectSession = useChatStore((s) => s.selectSession);
  const selectGroup = useGroupsStore((s) => s.selectGroup);
  const activateCenterTab = useFileViewerStore((s) => s.activateTab);
  const startNewSession = useStartNewSession();

  const orderedSessions = useMemo(
    () =>
      orderSessions(
        groups
          ? sessions.filter((session) => session.source === "group")
          : sessions.filter((session) => session.source !== "group"),
      ),
    [sessions, groups],
  );

  /** 当前会话可能在长列表下方：进入窄屏时把它滚进可视区 */
  const activeRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [currentSessionId]);

  const openSession = (sessionId: string) => {
    const session = sessions.find((item) => item.id === sessionId);
    if (groups && session?.groupId) void selectGroup(session.groupId);
    else void selectSession(sessionId);
    // 点击会话即回到「对话」标签，与完整列表行为一致
    activateCenterTab(null);
    requestComposerFocus();
  };

  return (
    <aside
      aria-label={t("chat.session.title")}
      className="ui-tray flex w-12 shrink-0 flex-col border-r border-border"
    >
      <div className="flex h-[var(--c-layout-header)] shrink-0 items-center justify-center border-b border-border">
        <RailButton
          icon={<PanelLeftOpen className="h-4 w-4 shrink-0" />}
          label={t("chat.session.title")}
          ariaExpanded={false}
          onClick={onExpandList}
        />
      </div>

      {!groups && (
        <div className="flex shrink-0 flex-col items-center px-2 py-2">
          <RailButton
            icon={<Plus className="h-4 w-4 shrink-0" />}
            label={t("chat.session.newSession")}
            onClick={() => void startNewSession()}
          />
        </div>
      )}

      {orderedSessions.length > 0 && (
        <>
          <div aria-hidden className="mx-auto h-px w-8 shrink-0 bg-border" />
          <div className="mt-2 min-h-0 flex-1 overflow-y-auto ui-scroll-hidden">
            <div className="flex flex-col items-center gap-1 px-2 pb-3">
              {orderedSessions.map((session) => {
                const permissionCount =
                  permissionCountBySession[session.id] ?? 0;
                const isStreaming = !!streamingBySession[session.id];
                const active = session.id === currentSessionId;
                const hint =
                  permissionCount > 0
                    ? t("chat.session.waitingPermission")
                    : isStreaming
                      ? t("chat.session.running")
                      : undefined;
                const label = hint
                  ? t("sidebar.accessibleLabel", {
                      label: session.title,
                      hint,
                    })
                  : session.title;
                return (
                  <Tooltip key={session.id} content={label} side="right">
                    <button
                      type="button"
                      ref={active ? activeRef : undefined}
                      onClick={() => openSession(session.id)}
                      aria-label={label}
                      aria-current={active ? "page" : undefined}
                      className={`ui-nav-item relative flex h-9 w-9 items-center justify-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
                        active
                          ? "ui-nav-item-active font-medium text-text"
                          : "text-text-secondary hover:bg-surface-hover hover:text-text"
                      }`}
                    >
                      <span aria-hidden className="ui-nav-rail" />
                      <MessageSquare className="h-4 w-4 shrink-0" />
                      {isStreaming && (
                        <span
                          aria-hidden
                          className="ui-running-pulse absolute bottom-1 left-1/2 flex h-2 -translate-x-1/2 items-end gap-[2px]"
                        >
                          <i />
                          <i />
                          <i />
                        </span>
                      )}
                      {permissionCount > 0 && (
                        <span
                          aria-hidden
                          className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-error"
                        />
                      )}
                    </button>
                  </Tooltip>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* 下方留白：列表较短时保持托盘底部与列表侧栏一致的边界 */}
      <div className="min-h-2 shrink-0" />
    </aside>
  );
}
