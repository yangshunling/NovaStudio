/**
 * 窗口控制 IPC
 *
 * Windows 自绘标题栏的按钮出口。主进程持有 BrowserWindow，渲染层只表达
 * 「最小化 / 最大化 / 关闭」的意图，不直接操作窗口；关闭走 win.close()，
 * 仍会触发主进程已有的未保存改动确认。
 */

import { getMainWindow } from "../push";
import { handle } from "../register";

export function registerWindowHandlers(): void {
  handle("window:minimize", () => {
    const win = getMainWindow();
    if (!win) return false;
    win.minimize();
    return true;
  });

  handle("window:toggleMaximize", () => {
    const win = getMainWindow();
    if (!win) return { maximized: false };
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
    return { maximized: win.isMaximized() };
  });

  handle("window:close", () => {
    const win = getMainWindow();
    if (!win) return false;
    win.close();
    return true;
  });

  handle("window:state", () => {
    const win = getMainWindow();
    return { maximized: win?.isMaximized() ?? false };
  });

  handle("window:editCommand", ({ command }) => {
    const win = getMainWindow();
    if (!win) return false;
    const contents = win.webContents;
    switch (command) {
      case "paste":
        contents.paste();
        break;
      case "copy":
        contents.copy();
        break;
      case "cut":
        contents.cut();
        break;
      case "selectAll":
        contents.selectAll();
        break;
    }
    return true;
  });
}
