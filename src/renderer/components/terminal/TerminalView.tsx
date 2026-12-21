/**
 * 系统终端标签
 *
 * xterm.js 负责终端渲染与键盘输入；真实 shell 运行在主进程 node-pty 中。
 * 终端配色跟随皮肤：背景 / 前景取皮肤的表面与正文色，光标 / 选区取强调色，
 * ANSI 十六色按皮肤明暗换用 GitHub Dark / Light —— 浅色皮肤下终端也是浅底深字，
 * 深色皮肤下与画布同族，不再是一块与皮肤割裂的纯黑区域。
 */

import { useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import {
  Clipboard,
  Copy,
  Eraser,
  PanelRightOpen,
  RotateCcw,
  SquareTerminal,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import "@xterm/xterm/css/xterm.css";
import { useTerminalStore, type TerminalSession } from "../../stores/terminal";
import { ipc } from "../../lib/ipc";
import { copyText, readText } from "../../lib/clipboard";
import { newId } from "../../lib/utils";
import { useSkin } from "../../hooks/useTheme";
import { useContextMenu } from "../../hooks/useContextMenu";
import { MenuItem, MenuPanel, MenuSeparator } from "../ui/Menu";
import { Button } from "../ui/Button";
import { PageHeader } from "../ui/Page";
import { IconButton } from "../ui/IconButton";
import { t as translate, useT } from "../../i18n";
import { KEY_TERMINAL_FONT_SIZE, readNumber, writeNumber } from "../../storage";

/**
 * 终端默认使用操作系统自带的等宽字体。
 *
 * 不跟随皮肤里的 --c-font-mono：代码块的字号与终端单元格度量不同，
 * 终端需要自己声明字体，才能保证各平台列宽与行高一致。
 */
const SYSTEM_MONO_FONT =
  'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';

/** 终端字号：默认 15，可手动缩放并持久化；不跟随界面字号设置 */
const DEFAULT_TERMINAL_FONT_SIZE = 15;
const MIN_TERMINAL_FONT_SIZE = 11;
const MAX_TERMINAL_FONT_SIZE = 24;
const FONT_SIZE_KEY = KEY_TERMINAL_FONT_SIZE;

function readStoredFontSize(): number {
  const raw = readNumber(FONT_SIZE_KEY);
  if (raw !== null && Number.isFinite(raw)) {
    return Math.min(
      MAX_TERMINAL_FONT_SIZE,
      Math.max(MIN_TERMINAL_FONT_SIZE, Math.round(raw)),
    );
  }
  return DEFAULT_TERMINAL_FONT_SIZE;
}

function clampFontSize(size: number): number {
  return Math.min(
    MAX_TERMINAL_FONT_SIZE,
    Math.max(MIN_TERMINAL_FONT_SIZE, Math.round(size)),
  );
}

export function TerminalView({
  tab,
  active = true,
  showWorkspace,
  onToggleWorkspace,
}: {
  tab: TerminalSession;
  /** 是否是当前激活的中心标签；切回终端时把键盘焦点还给 xterm */
  active?: boolean;
  /**
   * 右侧工作区文件面板是否展开。与对话页一致，由终端顶栏按钮切换；
   * 不传 onToggleWorkspace 时不渲染切换按钮。
   */
  showWorkspace?: boolean;
  onToggleWorkspace?: () => void;
}) {
  const t = useT();
  const tRef = useRef(t);
  tRef.current = t;
  const containerRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  /** 当前 PTY 的进程 id（随 generation 变化）；输入 / 输出以它为准 */
  const processIdRef = useRef<string | null>(null);
  const [runtime, setRuntime] = useState<{
    id: string;
    shell: string;
    cwd: string;
  } | null>(null);
  const skin = useSkin();
  /** PTY 退出后置为退出码，用于在顶栏给出「重新启动」入口 */
  const [exited, setExited] = useState<number | null>(tab.exited ?? null);
  const [fontSize, setFontSize] = useState(readStoredFontSize);
  const fontSizeRef = useRef(fontSize);
  fontSizeRef.current = fontSize;
  const restart = useTerminalStore((s) => s.restart);
  const setStoreExited = useTerminalStore((s) => s.setExited);

  const {
    menu,
    openAt: openMenu,
    close: closeMenu,
  } = useContextMenu<null>();

  const changeFontSize = (next: number) => {
    const clamped = clampFontSize(next);
    if (clamped === fontSizeRef.current) return;
    setFontSize(clamped);
    writeNumber(FONT_SIZE_KEY, clamped);
  };

  /*
   * 终端实例只在标签创建时建一次：重启 PTY（generation 变化）复用同一个
   * xterm 实例，保留之前的回滚缓冲与输出日志，只重建 shell 进程。
   */
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // 换肤不会重建终端（见下方主题 effect），这里取挂载时的皮肤明暗
    const theme = terminalTheme(skin.appearance);
    // 先写容器背景：.xterm-viewport 会继承它，避免首帧出现默认黑边
    container.style.setProperty("--c-terminal-bg", theme.background);
    const term = new Terminal({
      cursorBlink: true,
      convertEol: false,
      fontFamily: SYSTEM_MONO_FONT,
      fontSize: fontSizeRef.current,
      lineHeight: 1.25,
      scrollback: 10000,
      // FitAddon 会从可用宽度里扣掉 overviewRuler.width（未设置时默认 14px），
      // 目的是给右侧滚动条 / 概览标尺留位。终端不需要它，压到 1px，
      // 字符区才能铺满容器宽度，不会只剩右边一条空白。
      overviewRuler: { width: 1 },
      theme,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(container);
    terminalRef.current = term;
    fitRef.current = fit;

    let disposed = false;
    const dataSub = ipc.on.terminalData((payload) => {
      if (payload.id === processIdRef.current) term.write(payload.data);
    });
    const exitSub = ipc.on.terminalExit((payload) => {
      if (payload.id !== processIdRef.current) return;
      setExited(payload.exitCode);
      setStoreExited(tab.id, payload.exitCode);
      term.writeln(
        `\r\n\x1b[90m[process exited with code ${payload.exitCode}]\x1b[0m`,
      );
    });
    const inputSub = term.onData((data) => {
      const id = processIdRef.current;
      if (id) void ipc.writeTerminal(id, data);
    });

    /**
     * 剪贴板快捷键。
     *
     * xterm 默认把 Ctrl+V 当成控制字符 0x16 发给 PTY（终端里的 ^V），
     * 并不会粘贴，所以这里显式处理：
     * - Ctrl/Cmd+V、Ctrl+Shift+V、Shift+Insert → 粘贴文本
     * - Ctrl+Shift+C、Ctrl+Insert、Cmd+C → 复制选中内容
     *
     * 剪贴板里没有文本时（例如复制的是图片，Claude Code 用 Ctrl+V 贴图），
     * 原样把 0x16 转发给终端程序，保留它的图片粘贴能力。
     */
    const pasteFromClipboard = async () => {
      const text = await readText();
      if (text) {
        term.paste(text);
        return;
      }
      const id = processIdRef.current;
      if (id) void ipc.writeTerminal(id, "\x16");
    };

    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== "keydown") return true;
      const key = event.key.toLowerCase();
      const pasteCombo =
        (event.ctrlKey && !event.altKey && !event.metaKey && key === "v") ||
        (event.ctrlKey && event.shiftKey && !event.altKey && key === "v") ||
        (event.metaKey && !event.altKey && key === "v") ||
        (event.shiftKey && !event.ctrlKey && !event.metaKey && event.key === "Insert");
      if (pasteCombo) {
        event.preventDefault();
        void pasteFromClipboard();
        return false;
      }

      const copyCombo =
        (event.ctrlKey && event.shiftKey && !event.altKey && key === "c") ||
        (event.ctrlKey && !event.altKey && !event.shiftKey && event.key === "Insert") ||
        (event.metaKey && !event.altKey && key === "c");
      if (copyCombo) {
        const selection = term.getSelection();
        if (selection) {
          event.preventDefault();
          void copyText(selection);
          return false;
        }
      }

      // 字号缩放快捷键：Ctrl/Cmd + = / - / 0
      if (event.ctrlKey || event.metaKey) {
        const current = fontSizeRef.current;
        if (key === "=" || key === "+") {
          event.preventDefault();
          changeFontSize(current + 1);
          return false;
        }
        if (key === "-") {
          event.preventDefault();
          changeFontSize(current - 1);
          return false;
        }
        if (key === "0") {
          event.preventDefault();
          changeFontSize(DEFAULT_TERMINAL_FONT_SIZE);
          return false;
        }
      }

      return true;
    });

    const fitTerminal = () => {
      if (disposed) return;
      // 终端标签在非激活侧栏 / 非当前标签下是 display:none：此时容器没有尺寸，
      // 不要按 0 列去 resize PTY，等重新显示后再适配。
      if (!container.clientWidth || !container.clientHeight) return;
      try {
        fit.fit();
        const id = processIdRef.current;
        if (id) void ipc.resizeTerminal(id, term.cols, term.rows);
      } catch {
        // 容器在切换标签时可能暂时无尺寸。
      }
    };
    const observer = new ResizeObserver(() => {
      requestAnimationFrame(fitTerminal);
    });
    observer.observe(container);
    requestAnimationFrame(fitTerminal);

    return () => {
      disposed = true;
      observer.disconnect();
      dataSub();
      exitSub();
      inputSub.dispose();
      term.dispose();
      terminalRef.current = null;
      fitRef.current = null;
      const id = processIdRef.current;
      processIdRef.current = null;
      if (id) void ipc.killTerminal(id);
    };
    // 字体 / 字号变化走单独 effect，不销毁终端；generation 由下一个 effect 处理
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id]);

  /** 启动 / 重启 PTY：复用已有 xterm 实例，保留之前的输出缓冲 */
  useEffect(() => {
    const term = terminalRef.current;
    if (!term) return;

    setRuntime(null);
    setExited(null);
    setStoreExited(tab.id, null);
    if (tab.generation > 0) {
      term.writeln(
 `\r\n\x1b[90m${tRef.current("workspaces.terminal.restarting")}\x1b[0m`,
    );
    }

    const processId = `${tab.id}:${tab.generation}:${newId()}`;
    processIdRef.current = processId;
    let cancelled = false;

    const fitNow = () => {
      const container = containerRef.current;
      const fit = fitRef.current;
      if (!container || !fit || !container.clientWidth || !container.clientHeight) {
        return;
      }
      try {
        fit.fit();
        void ipc.resizeTerminal(processId, term.cols, term.rows);
      } catch {
        // 容器暂时无尺寸
      }
    };

    void ipc
      .createTerminal(processId, tab.cwd, term.cols, term.rows)
      .then((result) => {
        if (cancelled) {
          void ipc.killTerminal(processId);
          return;
        }
        setRuntime(result);
        // createTerminal 是异步的：第一帧的 fit 可能先于 PTY 创建发出，
        // 主进程会因找不到会话而忽略。这里在创建完成后再同步一次尺寸。
        requestAnimationFrame(fitNow);
        term.focus();
      })
      .catch((error) => {
        if (cancelled) return;
        setExited(-1);
        setStoreExited(tab.id, -1);
        term.writeln(
          `\x1b[31m${translate("workspaces.terminal.startError", { error: String(error) })}\x1b[0m`,
        );
      });

    return () => {
      cancelled = true;
      if (processIdRef.current === processId) processIdRef.current = null;
      void ipc.killTerminal(processId);
    };
  }, [tab.id, tab.cwd, tab.generation, setStoreExited]);

  /*
   * 终端与其他标签一样常驻挂载、仅切换显隐：隐藏期间不会收到焦点，
   * 切回该标签时把焦点交还 xterm，否则键盘输入不会生效。
   */
  useEffect(() => {
    if (!active) return;
    const frame = requestAnimationFrame(() => {
      try {
        fitRef.current?.fit();
      } catch {
        // 容器暂时无尺寸
      }
      terminalRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [active, runtime?.id]);

  // 皮肤切换：只更新终端配色，不重建 PTY
  useEffect(() => {
    const term = terminalRef.current;
    if (!term) return;
    const theme = terminalTheme(skin.appearance);
    term.options.theme = theme;
    containerRef.current?.style.setProperty(
      "--c-terminal-bg",
      theme.background,
    );
  }, [skin.id, skin.appearance]);

  // 字号变化：更新 xterm 并重新适配列宽
  useEffect(() => {
    const term = terminalRef.current;
    if (!term) return;
    term.options.fontSize = fontSize;
    const fit = fitRef.current;
    const container = containerRef.current;
    if (fit && container && container.clientWidth && container.clientHeight) {
      requestAnimationFrame(() => {
        try {
          fit.fit();
          const id = processIdRef.current;
          if (id) void ipc.resizeTerminal(id, term.cols, term.rows);
        } catch {
          // 容器暂时无尺寸
        }
      });
    }
  }, [fontSize]);

  const copySelection = () => {
    const selection = terminalRef.current?.getSelection() ?? "";
    if (selection) void copyText(selection);
  };

  const paste = async () => {
    const text = await readText();
    if (text) terminalRef.current?.paste(text);
  };

  return (
    <main className="flex h-full min-h-0 flex-col overflow-hidden">
      {/* 与其他中心区域标题栏保持同一高度（--c-layout-header）。
          页头沿用皮肤的强调色：终端配色本身跟随皮肤，图标与底边也应当
          随手强调色变化，而不是所有皮肤共用一条青色底边。 */}
      <PageHeader
        icon={<SquareTerminal className="h-4 w-4" />}
        title={tab.name}
        hue="blue"
        subtitle={`${runtime?.shell ?? "shell"} · ${runtime?.cwd ?? tab.cwd}`}
        actions={
          <>
            <IconButton
              icon={<ZoomOut className="h-3.5 w-3.5" />}
              label={t("workspaces.terminal.zoomOut")}
              size="sm"
              tone="muted"
              disabled={fontSize <= MIN_TERMINAL_FONT_SIZE}
              onClick={() => changeFontSize(fontSize - 1)}
            />
            <IconButton
              icon={<ZoomIn className="h-3.5 w-3.5" />}
              label={t("workspaces.terminal.zoomIn")}
              size="sm"
              tone="muted"
              disabled={fontSize >= MAX_TERMINAL_FONT_SIZE}
              onClick={() => changeFontSize(fontSize + 1)}
            />
            {exited !== null ? (
              <>
                <span className="ui-type-note text-text-muted">
                  {exited === -1
                    ? t("workspaces.terminal.startFailed")
                    : t("workspaces.terminal.exited", { code: exited })}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<RotateCcw className="h-3.5 w-3.5" />}
                  onClick={() => restart(tab.id)}
                               >
                  {t("workspaces.terminal.restart")}
                </Button>
              </>
            ) : onToggleWorkspace && !showWorkspace ? (
              /* 面板打开时由面板自身的关闭按钮收起，这里只保留「重新打开」入口 */
              <WorkspaceToggleButton onToggle={onToggleWorkspace} />
            ) : null}
          </>
        }
      />
      {/* 内边距由 .ui-terminal .xterm 提供：FitAddon 会从可用尺寸里扣除
          .xterm 自身的 padding，放在容器上则不会被扣，终端会被裁掉。 */}
      <div
        ref={containerRef}
        className="ui-terminal min-h-0 flex-1 overflow-hidden"
        onContextMenu={(event) => {
          event.preventDefault();
          openMenu(null, event);
        }}
      />

      {menu && (
        <MenuPanel onClose={closeMenu}
          x={menu.x}
          y={menu.y}
        >
          <MenuItem
            icon={Copy}
            label={t("workspaces.terminal.copySelection")}
            onClick={() => {
              closeMenu();
              copySelection();
            }}
          />
          <MenuItem
            icon={Clipboard}
            label={t("workspaces.terminal.paste")}
            onClick={() => {
              closeMenu();
              void paste();
            }}
          />
          <MenuItem
            icon={Eraser}
            label={t("workspaces.terminal.clear")}
            onClick={() => {
              closeMenu();
              terminalRef.current?.clear();
            }}
          />
          <MenuSeparator />
          <MenuItem
            icon={ZoomIn}
            label={t("workspaces.terminal.menuZoomIn")}
            onClick={() => {
              closeMenu();
              changeFontSize(fontSize + 1);
            }}
          />
          <MenuItem
            icon={ZoomOut}
            label={t("workspaces.terminal.menuZoomOut")}
            onClick={() => {
              closeMenu();
              changeFontSize(fontSize - 1);
            }}
          />
        </MenuPanel>
      )}
    </main>
  );
}

/** 顶栏右侧的工作区文件面板开关：与对话页 ChatArea 顶栏同一套交互 */
function WorkspaceToggleButton({ onToggle }: { onToggle: () => void }) {
  const t = useT();
  return (
    <IconButton
      icon={<PanelRightOpen className="h-4 w-4" />}
      label={t("workspaces.terminal.showWorkspaceFiles")}
      size="icon"
      onClick={onToggle}
    />
  );
}

/**
 * ANSI 十六色与皮肤的代码高亮主题同族：
 * 深色皮肤用 GitHub Dark，浅色皮肤用 GitHub Light。
 * 只在这里按明暗分派，皮肤不需要为终端再声明一套 token。
 */
const ANSI_DARK = {
  black: "#484f58",
  red: "#ff7b72",
  green: "#3fb950",
  yellow: "#d29922",
  blue: "#58a6ff",
  magenta: "#bc8cff",
  cyan: "#39c5cf",
  white: "#b1bac4",
  brightBlack: "#6e7681",
  brightRed: "#ffa198",
  brightGreen: "#56d364",
  brightYellow: "#e3b341",
  brightBlue: "#79c0ff",
  brightMagenta: "#d2a8ff",
  brightCyan: "#56d4dd",
  brightWhite: "#f0f6fc",
} as const;

const ANSI_LIGHT = {
  black: "#24292f",
  red: "#cf222e",
  green: "#116329",
  yellow: "#7d4e00",
  blue: "#0969da",
  magenta: "#8250df",
  cyan: "#1b7c83",
  white: "#6e7781",
  brightBlack: "#57606a",
  brightRed: "#a40e26",
  brightGreen: "#1a7f37",
  brightYellow: "#633c01",
  brightBlue: "#218bff",
  brightMagenta: "#a475f9",
  brightCyan: "#3192aa",
  brightWhite: "#8c959f",
} as const;

/**
 * 终端配色跟随皮肤：
 * - 背景取皮肤的纸面色（浅色皮肤是白 / 暖白，深色皮肤是带皮肤色偏的近黑）；
 * - 前景与光标 / 选区都取皮肤 token，强调色变化时终端指针同步变化；
 * - ANSI 十六色按皮肤明暗换用两套固定调色板。
 *
 * 注意：这里读的是 <html> 上的计算值，必须在 applyTheme 之后读取 ——
 * 创建组件时皮肤已经贴好，换肤时由下面的 effect 重新计算。
 */
function terminalTheme(appearance: "light" | "dark") {
  const dark = appearance === "dark";
  const background = readCssValue(
    "--c-surface",
    dark ? "#0a0a0a" : "#ffffff",
  );

  return {
    background,
    foreground: readCssValue("--c-text", dark ? "#e6edf3" : "#1f2328"),
    cursor: readCssValue("--c-accent", "#2f81f7"),
    cursorAccent: background,
    selectionBackground: readCssValue(
      "--c-selection-bg",
      "rgba(56, 139, 253, 0.25)",
    ),
    ...(dark ? ANSI_DARK : ANSI_LIGHT),
  };
}

function readCssValue(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return value || fallback;
}
