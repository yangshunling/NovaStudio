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
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  SquareTerminal,
} from "lucide-react";
import "@xterm/xterm/css/xterm.css";
import { useTerminalStore, type TerminalSession } from "../../stores/terminal";
import { ipc } from "../../lib/ipc";
import { newId } from "../../lib/utils";
import { clamp } from "@shared/math";
import { useSkin, useThemeStore } from "../../hooks/useTheme";
import { Button } from "../ui/Button";
import { PageHeader } from "../ui/Page";
import { IconButton } from "../ui/IconButton";

/**
 * 终端默认使用操作系统自带的等宽字体。
 *
 * 不跟随皮肤里的 --c-font-mono：代码块的字号与终端单元格度量不同，
 * 终端需要自己声明字体，才能保证各平台列宽与行高一致。
 */
const SYSTEM_MONO_FONT =
  'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';

/** 字号限制在可读范围，避免用户输入 0 或过大值 */
function clampTerminalFontSize(size: number): number {
  const px = Math.round(size);
  if (!Number.isFinite(px) || px <= 0) return 15;
  return clamp(px, 8, 40);
}

export function TerminalView({
  tab,
  showWorkspace,
  onToggleWorkspace,
}: {
  tab: TerminalSession;
  /**
   * 右侧工作区文件面板是否展开。与对话页一致，由终端顶栏按钮切换；
   * 不传 onToggleWorkspace 时不渲染切换按钮。
   */
  showWorkspace?: boolean;
  onToggleWorkspace?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal | null>(null);
  /** 供字体设置变化时重新适配尺寸 */
  const fitRef = useRef<(() => void) | null>(null);
  const [runtime, setRuntime] = useState<{
    id: string;
    shell: string;
    cwd: string;
  } | null>(null);
  const skin = useSkin();
  const terminalFontSize = useThemeStore((s) => s.terminalFontSize);
  /** PTY 退出后置为退出码，用于在顶栏给出「重新启动」入口 */
  const [exited, setExited] = useState<number | null>(null);
  const restart = useTerminalStore((s) => s.restart);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    setExited(null);
    setRuntime(null);
    const processId = `${tab.id}:${tab.generation}:${newId()}`;
    // 换肤不会重建终端（见下方依赖说明），所以这里取挂载时的皮肤明暗；
    // 之后的皮肤切换由专门的 effect 更新 options.theme。
    const theme = terminalTheme(skin.appearance);
    // 先写容器背景：.xterm-viewport 会继承它，避免首帧出现默认黑边
    container.style.setProperty("--c-terminal-bg", theme.background);
    const term = new Terminal({
      cursorBlink: true,
      convertEol: false,
      // 字号只在创建时取一次；后续修改由下面的 effect 更新 options，
      // 不重建组件（否则会重启 PTY、丢掉正在运行的 claude 会话）。
      fontFamily: SYSTEM_MONO_FONT,
      fontSize: clampTerminalFontSize(terminalFontSize),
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

    let disposed = false;
    const dataSub = ipc.on.terminalData((payload) => {
      if (payload.id === processId) term.write(payload.data);
    });
    const exitSub = ipc.on.terminalExit((payload) => {
      if (payload.id !== processId) return;
      setExited(payload.exitCode);
      term.writeln(
        `\r\n\x1b[90m[process exited with code ${payload.exitCode}]\x1b[0m`,
      );
    });
    const inputSub = term.onData((data) => {
      void ipc.writeTerminal(processId, data);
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
      try {
        const text = await navigator.clipboard.readText();
        if (text) {
          term.paste(text);
          return;
        }
      } catch {
        // 读不到剪贴板时退回到「把按键交给终端程序」
      }
      void ipc.writeTerminal(processId, "\x16");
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
          void navigator.clipboard.writeText(selection);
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
        void ipc.resizeTerminal(processId, term.cols, term.rows);
      } catch {
        // 容器在切换标签时可能暂时无尺寸。
      }
    };
    const observer = new ResizeObserver(() => {
      requestAnimationFrame(fitTerminal);
    });
    observer.observe(container);
    requestAnimationFrame(fitTerminal);
    fitRef.current = fitTerminal;

    void ipc
      .createTerminal(processId, tab.cwd, term.cols, term.rows)
      .then((result) => {
        if (disposed) {
          void ipc.killTerminal(processId);
          return;
        }
        setRuntime(result);
        // createTerminal 是异步的：第一帧的 fit 可能先于 PTY 创建发出，
        // 主进程会因找不到会话而忽略。这里在创建完成后再同步一次尺寸。
        requestAnimationFrame(fitTerminal);
        term.focus();
      })
      .catch((error) => {
        if (disposed) return;
        setExited(-1);
        term.writeln(
          `\x1b[31mFailed to start terminal: ${String(error)}\x1b[0m`,
        );
      });

    return () => {
      disposed = true;
      observer.disconnect();
      dataSub();
      exitSub();
      inputSub.dispose();
      term.dispose();
      terminalRef.current = null;
      fitRef.current = null;
      void ipc.killTerminal(processId);
    };
    // 字体不放进依赖：改字体不应销毁并重建 PTY。
    // generation 变化表示用户点了「重新启动」，需要重开一个 PTY。
  }, [tab.cwd, tab.id, tab.generation]);

  // 字号修改：更新 xterm 选项后重新量字并适配行列
  useEffect(() => {
    const term = terminalRef.current;
    if (!term) return;
    term.options.fontSize = clampTerminalFontSize(terminalFontSize);
    requestAnimationFrame(() => fitRef.current?.());
  }, [terminalFontSize]);

  useEffect(() => {
    const term = terminalRef.current;
    if (!term) return;
    const theme = terminalTheme(skin.appearance);
    term.options.theme = theme;
    // 把终端背景色写到容器变量上：.xterm-viewport 残留 xterm.css 的 #000 背景，
    // 需要用同一变量覆盖，否则字符区四周留白会被涂成黑/灰边。
    containerRef.current?.style.setProperty(
      "--c-terminal-bg",
      theme.background,
    );
  }, [skin.id, skin.appearance]);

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
          exited !== null ? (
            <>
              <span className="ui-type-note text-text-muted">
                {exited === -1 ? "启动失败" : `终端已退出（${exited}）`}
              </span>
              <Button
                variant="ghost"
                size="sm"
                icon={<RotateCcw className="h-3.5 w-3.5" />}
                onClick={() => restart(tab.id)}
              >
                重新启动
              </Button>
            </>
          ) : onToggleWorkspace ? (
            <WorkspaceToggleButton
              showWorkspace={Boolean(showWorkspace)}
              onToggle={onToggleWorkspace}
            />
          ) : undefined
        }
      />
      {/* 内边距由 .ui-terminal .xterm 提供：FitAddon 会从可用尺寸里扣除
          .xterm 自身的 padding，放在容器上则不会被扣，终端会被裁掉。 */}
      <div ref={containerRef} className="ui-terminal min-h-0 flex-1 overflow-hidden" />
    </main>
  );
}

/** 顶栏右侧的工作区文件面板开关：与对话页 ChatArea 顶栏同一套交互 */
function WorkspaceToggleButton({
  showWorkspace,
  onToggle,
}: {
  showWorkspace: boolean;
  onToggle: () => void;
}) {
  return (
    <IconButton
      icon={
        showWorkspace ? (
          <PanelRightClose className="h-4 w-4" />
        ) : (
          <PanelRightOpen className="h-4 w-4" />
        )
      }
      label={showWorkspace ? "隐藏工作区文件" : "显示工作区文件"}
      size="icon"
      aria-pressed={showWorkspace}
      className={showWorkspace ? "text-accent" : ""}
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

