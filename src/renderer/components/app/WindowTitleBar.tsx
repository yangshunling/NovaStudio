/**
 * Windows 自绘状态栏（窗口外壳）
 *
 * 左侧是项目图标 + 紧贴其后的品牌标语，右侧是窗口控制。
 *
 * 这里不展示任何业务状态：工作区、会话、Git 分支、当前回答者都属于
 * 页面内容，放进状态栏会让它随操作不断变化，也会与侧栏 / 页头重复。
 * 状态栏保持稳定，只回答「这是哪个应用」。
 *
 * 整条是窗口拖拽区；窗口按钮由应用绘制，因此丢失了 Windows 11 的
 * 贴边分屏浮层，双击拖拽区、Win+↑、系统贴边仍然由系统提供。
 */

import { useEffect, useState } from "react";
import { Copy, Minus, Square, X } from "lucide-react";
import logoUrl from "../../assets/logo-mark.png";
import { ipc } from "../../lib/ipc";
import { useT } from "../../i18n";
import { Tooltip } from "../ui/Tooltip";

export function WindowTitleBar() {
  const t = useT();
  const [maximized, setMaximized] = useState(false);

  // 最大化状态：初始读一次，之后跟随主进程推送
  useEffect(() => {
    let cancelled = false;
    void ipc.getWindowState().then((state) => {
      if (!cancelled) setMaximized(state.maximized);
    });
    const off = ipc.onWindowMaximized(({ maximized: next }) => {
      setMaximized(next);
    });
    return () => {
      cancelled = true;
      off();
    };
  }, []);

  return (
    <header className="ui-titlebar relative z-50 flex h-[var(--c-layout-titlebar)] shrink-0 items-center justify-between border-b border-border pl-4">
      {/* 品牌：项目图标 + 紧贴其后的标语 */}
      <div className="flex min-w-0 shrink items-center gap-3">
        <img
          src={logoUrl}
          alt=""
          aria-hidden
          draggable={false}
          className="h-4 w-4 shrink-0 select-none object-contain"
        />
        <span className="ui-titlebar-slogan-text">
          Work is <span className="ui-titlebar-slogan-accent">Agentic</span>
        </span>
      </div>

      {/* 右簇：窗口控制 */}
      <div className="ui-titlebar-side">
        <div className="ui-titlebar-controls">
          <Tooltip content={t("titlebar.minimize")}>
            <button
              type="button"
              className="ui-window-btn"
              aria-label={t("titlebar.minimize")}
              onClick={() => void ipc.minimizeWindow()}
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
          </Tooltip>
          <Tooltip
            content={
              maximized ? t("titlebar.restore") : t("titlebar.maximize")
            }
          >
            <button
              type="button"
              className="ui-window-btn"
              aria-label={
                maximized ? t("titlebar.restore") : t("titlebar.maximize")
              }
              onClick={() => {
                void ipc.toggleMaximizeWindow().then((state) => {
                  setMaximized(state.maximized);
                });
              }}
            >
              {maximized ? (
                <Copy className="h-3.5 w-3.5" />
              ) : (
                <Square className="h-3.5 w-3.5" />
              )}
            </button>
          </Tooltip>
          <Tooltip content={t("titlebar.close")}>
            <button
              type="button"
              className="ui-window-btn ui-window-btn--close"
              aria-label={t("titlebar.close")}
              onClick={() => void ipc.closeWindow()}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </Tooltip>
        </div>
      </div>
    </header>
  );
}
