/**
 * 侧栏列表窗格
 *
 * 会话 / 工作区 / 知识库 / 终端四个左栏使用同一套尺寸与行样式：
 * - 宽度统一取 --c-layout-session-list（268px）
 * - 头部：小号章节标签 + 计数徽标 + 圆形图标按钮
 * - 行：36px 图标容器 + 两行文字 + 右侧附加信息
 *
 * 业务只提供内容；选中态、悬浮态、右键菜单与键盘行为由这里统一。
 */

import type {
  CSSProperties,
  DragEvent,
  ReactNode,
  MouseEvent,
} from "react";
import { PAGE_HUE_VAR, type PageHue } from "./Page";
import { Tooltip } from "./Tooltip";

/** 拖拽落点：放在目标行的上方或下方 */
export type DropPosition = "before" | "after";

interface ListPaneProps {
  title: string;
  count?: number;
  /** 头部右侧操作（通常是圆形图标按钮） */
  action?: ReactNode;
  /** 底部说明区 */
  footer?: ReactNode;
  /** 列表上方的工具条（搜索框 / 筛选等），固定不随列表滚动 */
  toolbar?: ReactNode;
  /** 分区色：列表选中态跟随页面身份 */
  hue?: PageHue;
  children: ReactNode;
  className?: string;
}

export function ListPane({
  title,
  count,
  action,
  footer,
  toolbar,
  hue,
  children,
  className = "",
}: ListPaneProps) {
  return (
    <aside
      className={`ui-tray flex w-[var(--c-layout-session-list)] shrink-0 flex-col border-r border-border ${className}`.trim()}
      style={
        hue
          ? ({ "--list-hue": PAGE_HUE_VAR[hue] } as CSSProperties)
          : undefined
      }
    >
      <div className="ui-header-bar flex h-[var(--c-layout-header)] shrink-0 items-center justify-between gap-2 border-b border-border px-card">
        <div className="flex min-w-0 items-center gap-2">
          <p className="ui-type-label truncate text-text-muted">{title}</p>
          {count !== undefined && (
            <span className="ui-type-sub shrink-0 tabular-nums text-text-muted">
              {count}
            </span>
          )}
        </div>
        {action}
      </div>

      {toolbar && (
        <div className="shrink-0 px-card pb-1 pt-row">{toolbar}</div>
      )}

      <div
        className={`min-h-0 flex-1 space-y-0.5 overflow-y-auto px-sidebar pb-4 ${
          toolbar ? "pt-1" : "pt-3"
        }`}
      >
        {children}
      </div>

      {footer && (
        <div className="shrink-0 border-t border-border p-3">{footer}</div>
      )}
    </aside>
  );
}

interface ListItemProps {
  /** 图标容器内容；与 leading 二选一 */
  icon?: ReactNode;
  /** 无图标时的行首节点（如状态点 / 转圈） */
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  /** 副标题使用等宽字体（路径 / 目录） */
  monoSubtitle?: boolean;
  trailing?: ReactNode;
  /** trailing 的垂直对齐：默认与整行居中；title 时与标题同一行（如时间） */
  trailingAlign?: "center" | "title";
  active?: boolean;
  onClick?: () => void;
  onContextMenu?: (event: MouseEvent) => void;
  titleAttr?: string;
  /** 拖拽排序：整行作为拖拽源，落点为目标行的上 / 下半区 */
  draggable?: boolean;
  /** 正在被拖动：降低不透明度，避免与落点提示混淆 */
  dragging?: boolean;
  /** 当前行是否显示落点指示线 */
  dropPosition?: DropPosition | null;
  onDragStart?: (event: DragEvent<HTMLDivElement>) => void;
  onDragOver?: (event: DragEvent<HTMLDivElement>) => void;
  onDrop?: (event: DragEvent<HTMLDivElement>) => void;
  onDragEnd?: () => void;
}

export function ListItem({
  icon,
  leading,
  title,
  subtitle,
  monoSubtitle = false,
  trailing,
  trailingAlign = "center",
  active = false,
  onClick,
  onContextMenu,
  titleAttr,
  draggable = false,
  dragging = false,
  dropPosition = null,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: ListItemProps) {
  return (
    <div
      draggable={draggable}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={`group ui-cv-row ui-surface-transition relative flex w-full items-center rounded-lg ${
        active
          ? "ui-list-active text-text"
          : "text-text-secondary hover:bg-surface-hover hover:text-text"
      } ${dragging ? "bg-surface-hover/30 opacity-40" : ""}`}
    >
      {/* 拖拽落点：目标行的上半区显示在上方，下半区显示在下方 */}
      {dropPosition && (
        <span
          aria-hidden
          className={`pointer-events-none absolute inset-x-2 z-10 h-0.5 rounded-full bg-accent ${
            dropPosition === "before" ? "-top-px" : "-bottom-px"
          }`}
        />
      )}

      {/* 选中态：左侧细竖条，与会话列表保持一致。常驻挂载，只做透明度 / 缩放过渡 */}
      <span
        aria-hidden
        className="ui-list-rail absolute left-0 top-1/2 h-5 w-indicator -translate-y-1/2 rounded-full"
      />

      <Tooltip content={titleAttr ?? ""} disabled={!titleAttr}>
      <button
        type="button"
        onClick={onClick}
        onContextMenu={onContextMenu}
        onKeyDown={(event) => {
          // 键盘打开右键菜单：ContextMenu 键或 Shift+F10，贴住行右下角定位
          if (!onContextMenu) return;
          const isMenuKey =
            event.key === "ContextMenu" ||
            (event.shiftKey && event.key === "F10");
          if (!isMenuKey) return;
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          onContextMenu({
            preventDefault: () => {},
            clientX: Math.max(8, rect.right - 8),
            clientY: Math.min(window.innerHeight - 8, rect.bottom - 4),
          } as unknown as MouseEvent);
        }}
        aria-current={active ? "true" : undefined}
        aria-haspopup={onContextMenu ? "menu" : undefined}
        className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-2 text-left"
      >
        {icon ? (
          <span
            className={`grid h-6 w-6 shrink-0 place-items-center ${
              active ? "ui-list-icon-active" : "text-text-muted"
            }`}
          >
            {icon}
          </span>
        ) : (
          leading
        )}

        <span className="min-w-0 flex-1">
          {trailingAlign === "title" ? (
            <span className="flex min-w-0 items-center gap-2">
              <span
                className={`min-w-0 flex-1 truncate ui-type-item ${
                  active ? "font-medium" : ""
                }`}
              >
                {title}
              </span>
              {trailing}
            </span>
          ) : (
            <span
              className={`block truncate ui-type-item ${
                active ? "font-medium" : ""
              }`}
            >
              {title}
            </span>
          )}
          {subtitle !== undefined && subtitle !== null && (
            <span
              className={`block truncate ${
                monoSubtitle ? "ui-type-code-sm" : "ui-type-sub"
              } text-text-muted`}
            >
              {subtitle}
            </span>
          )}
        </span>

        {trailingAlign === "center" && trailing}
      </button>
      </Tooltip>
    </div>
  );
}
