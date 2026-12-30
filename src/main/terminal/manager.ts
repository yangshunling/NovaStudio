/**
 * 交互式系统终端管理。
 *
 * 每个标签对应一个 node-pty 进程；数据通过 terminal:data 推送给渲染进程，
 * 渲染进程的输入通过 terminal:write 写回 PTY。
 *
 * 本模块不感知 Electron：事件出口由装配层注入（见 shared/contracts/ipc 的
 * Emit），因此可以脱离窗口单测。所有可变状态收在 createTerminalManager 的
 * 闭包里，生命周期由调用方掌握。
 */

import { existsSync, statSync } from "node:fs";
import type * as pty from "node-pty";
import { loadNodePty } from "../native-pty";
import type { TerminalCreateResult } from "../../shared/types";
import type { Emit } from "../../shared/contracts/ipc";
import { clamp } from "../../shared/math";
import { t } from "../i18n";

interface ManagedTerminal {
  pty: pty.IPty;
  cwd: string;
  shell: string;
  /** 该终端待冲刷的输出（按终端分桶，避免已关闭终端的输出串到同 id 新终端） */
  pending: string;
}

export interface TerminalManager {
  create(id: string, cwd?: string, cols?: number, rows?: number): TerminalCreateResult;
  write(id: string, data: string): boolean;
  resize(id: string, cols: number, rows: number): boolean;
  kill(id: string): boolean;
  /** 回收全部终端（窗口关闭 / 渲染进程崩溃 / 应用退出） */
  stopAll(): void;
}

/** 同时存活的终端上限：防止渲染层异常时无限拉起 shell 进程 */
const MAX_TERMINALS = 12;

/**
 * PTY 输出按 16ms 窗口合并。
 *
 * `npm install`、日志刷屏时每个 chunk 一次 IPC 会造成消息风暴；
 * 按终端 id 拼接后一批只发一条，既保持接近实时的观感，又把 IPC 次数
 * 从「每 chunk」降到「每帧」。
 */
const TERMINAL_FLUSH_MS = 16;
/** 单个终端待冲刷输出的上限（字符）：异常刷屏时只保留尾部，避免单次 IPC 撑爆内存 */
const MAX_PENDING_CHARS = 256 * 1024;

export function createTerminalManager(emit: Emit): TerminalManager {
  const terminals = new Map<string, ManagedTerminal>();
  let flushTimer: ReturnType<typeof setTimeout> | null = null;

  function flushTerminal(id: string, terminal: ManagedTerminal): void {
    if (!terminal.pending) return;
    const data = terminal.pending;
    terminal.pending = "";
    emit("terminal:data", { id, data });
  }

  function flushTerminalData(): void {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    for (const [id, terminal] of terminals) {
      if (!terminal.pending) continue;
      const data = terminal.pending;
      terminal.pending = "";
      emit("terminal:data", { id, data });
    }
  }

  function enqueueTerminalData(
    id: string,
    proc: pty.IPty,
    data: string,
  ): void {
    const terminal = terminals.get(id);
    // 旧进程退出 / 被替换后的迟到输出：丢弃，绝不混入同 id 的新终端
    if (!terminal || terminal.pty !== proc) return;
    terminal.pending += data;
    if (terminal.pending.length > MAX_PENDING_CHARS) {
      terminal.pending = terminal.pending.slice(-MAX_PENDING_CHARS);
    }
    if (!flushTimer) {
      flushTimer = setTimeout(flushTerminalData, TERMINAL_FLUSH_MS);
    }
  }

  function create(
    id: string,
    cwd?: string,
    cols = 80,
    rows = 24,
  ): TerminalCreateResult {
    const existing = terminals.get(id);
    if (existing) {
      return { id, cwd: existing.cwd, shell: existing.shell };
    }

    if (terminals.size >= MAX_TERMINALS) {
      throw new Error(
        t("workspaces.terminal.errors.limit", { count: MAX_TERMINALS }),
      );
    }

    // 不再静默回退到用户主目录：目录被移动或删除时必须让用户看到原因，
    // 否则终端会在 ~ 下打开，用户以为终端定位错了工作区。
    if (!cwd) throw new Error(t("workspaces.terminal.errors.cwdMissing"));
    if (!existsSync(cwd) || !statSync(cwd).isDirectory()) {
      throw new Error(t("workspaces.terminal.errors.cwdNotFound", { cwd }));
    }

    const shell = resolveShell();
    const proc = loadNodePty().spawn(shell.file, shell.args, {
      name: "xterm-256color",
      cols: clampDimension(cols, 80),
      rows: clampDimension(rows, 24),
      cwd,
      env: process.env as Record<string, string>,
    });

    terminals.set(id, { pty: proc, cwd, shell: shell.file, pending: "" });

    proc.onData((data) => {
      enqueueTerminalData(id, proc, data);
    });
    proc.onExit(({ exitCode, signal }) => {
      // 已被 kill 或被同 id 新终端替换：旧进程的退出回调不得清理新终端
      const current = terminals.get(id);
      if (!current || current.pty !== proc) return;
      // 先送达该终端最后一批输出，再通知退出，渲染层不会丢掉尾部日志
      flushTerminal(id, current);
      terminals.delete(id);
      emit("terminal:exit", { id, exitCode, signal });
    });

    return { id, cwd, shell: shell.file };
  }

  function write(id: string, data: string): boolean {
    const terminal = terminals.get(id);
    if (!terminal) return false;
    terminal.pty.write(data);
    return true;
  }

  function resize(id: string, cols: number, rows: number): boolean {
    const terminal = terminals.get(id);
    if (!terminal) return false;
    terminal.pty.resize(clampDimension(cols, 80), clampDimension(rows, 24));
    return true;
  }

  function kill(id: string): boolean {
    const terminal = terminals.get(id);
    if (!terminal) return false;
    // 仅冲刷被关闭终端的缓冲，不影响其它终端的输出顺序
    flushTerminal(id, terminal);
    terminals.delete(id);
    try {
      terminal.pty.kill();
    } catch {
      // 进程可能已退出
    }
    return true;
  }

  function stopAll(): void {
    for (const id of [...terminals.keys()]) kill(id);
  }

  return { create, write, resize, kill, stopAll };
}

function resolveShell(): { file: string; args: string[] } {
  if (process.platform === "win32") {
    return { file: "powershell.exe", args: ["-NoLogo"] };
  }
  return { file: process.env.SHELL || "/bin/bash", args: [] };
}

function clampDimension(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return clamp(Math.floor(value), 2, 1000);
}
