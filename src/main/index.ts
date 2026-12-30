/**
 * Nova — 主进程入口
 *
 * 职责：
 * 1. 创建 BrowserWindow
 * 2. 初始化数据库
 * 3. 注册 IPC 处理器
 * 4. 加载渲染进程页面
 */

import {
  app,
  BrowserWindow,
  Menu,
  dialog,
  protocol,
  shell,
  type MenuItemConstructorOptions,
} from "electron";
import { join } from "path";
import { existsSync } from "fs";
import {
  attachMainWindow,
  denyPendingPermissions,
  hasActiveBackgroundWork,
  initIpcHandlers,
  stopTerminals,
} from "./ipc";
import { initDatabase } from "./db/schema";
import { closeDatabase, getDbContext } from "./db/default-context";
import { getSetting } from "./db/repositories/settings";
import { closeAllWorkspaceWatchers } from "./files/watcher";
import { purgeLegacyWorkflowRuntimes } from "./workflow/artifacts";
import { migrateLegacyAssets } from "./migration/legacy-assets";
import { initUpdater } from "./updater";
import { purgeStaleTempDirs } from "./utils/fs";
import { logLifecycle } from "./utils/lifecycle-log";
import { setMainLocale, t as tMain } from "./i18n";
import { ensureLocaleLoaded, normalizeLocale } from "../shared/i18n";
import { appLifecycle } from "./lifecycle";
import { onActivityChanged } from "./lifecycle/activity";
import { installWindowCloseGuard } from "./lifecycle/unsaved";
import { installQuitHandler } from "./lifecycle/quit";
import { errorMessage } from "../shared/error";
import { push } from "./ipc/push";
import {
  DEFAULT_WINDOW_BACKGROUND,
  LIGHT_WINDOW_BACKGROUND,
} from "../shared/skin-default";
import {
  ATTACHMENT_SCHEME,
  registerAttachmentProtocol,
} from "./attachments/protocol";
import { PREVIEW_SCHEME, registerPreviewProtocol } from "./files/protocol";
import { startViewerServer, stopViewerServer } from "./viewer/server";

/*
 * 自定义协议必须在 app ready 之前声明特权；放在模块顶层是为了保证
 * 无论单实例检查是否通过，注册都发生在 ready 之前。
 */
const PRIVILEGED_SCHEME_PRIVILEGES = {
  standard: true,
  secure: true,
  supportFetchAPI: true,
  corsEnabled: true,
  stream: true,
} as const;

protocol.registerSchemesAsPrivileged([
  {
    scheme: ATTACHMENT_SCHEME,
    privileges: { ...PRIVILEGED_SCHEME_PRIVILEGES },
  },
  {
    scheme: PREVIEW_SCHEME,
    privileges: { ...PRIVILEGED_SCHEME_PRIVILEGES },
  },
]);

/*
 * 老显卡驱动 / 远程桌面环境下 Chromium 偶发黑屏时的降级开关：
 * 支持命令行 --disable-gpu 或环境变量 NOVA_DISABLE_GPU=1，必须在 ready 前调用。
 */
if (
  process.argv.includes("--disable-gpu") ||
  process.env["NOVA_DISABLE_GPU"] === "1"
) {
  app.disableHardwareAcceleration();
}

/** Windows 使用自绘标题栏；macOS 保留 hiddenInset 的原生交通灯 */
const IS_WINDOWS = process.platform === "win32";

let mainWindow: BrowserWindow | null = null;
/** 正在正常关闭的窗口 id（用于区分「用户关窗」与「渲染进程崩溃」） */
const closingWindows = new Set<number>();

/**
 * 主进程全局异常兜底
 *
 * Node 20+ 对未处理 Promise rejection 默认按未捕获异常处理；任何漏网的
 * 异步错误都会直接带走主进程、窗口瞬间消失。这里统一记 lifecycle 日志
 * 并弹可读错误框，至少让用户知道发生了什么、也留下排查现场。
 */
let fatalDialogShown = false;
function reportMainFatal(kind: string, err: unknown): void {
  try {
    const message = errorMessage(err);
    const stack = err instanceof Error && err.stack ? err.stack : "";
    logLifecycle(`主进程${kind}：${message}${stack ? `\n${stack}` : ""}`);
    if (fatalDialogShown) return;
    fatalDialogShown = true;
    const title = tMain("main.uncaughtErrorTitle");
    const detail = tMain("main.uncaughtErrorMessage", { error: message });
    if (!app.isReady()) {
      dialog.showErrorBox(title, detail);
      app.quit();
      return;
    }
    const win = BrowserWindow.getAllWindows().find((item) => !item.isDestroyed());
    const options = {
      type: "error" as const,
      title,
      message: detail,
      detail: stack,
      buttons: [tMain("main.dialog.quit")],
      defaultId: 0,
      noLink: true,
    };
    void (win
      ? dialog.showMessageBox(win, options)
      : dialog.showMessageBox(options)
    )
      .catch(() => {})
      .finally(() => app.quit());
  } catch {
    // 兜底逻辑自身不能再抛
    try {
      app.quit();
    } catch {
      // ignore
    }
  }
}

process.on("uncaughtException", (err) => reportMainFatal("未捕获异常", err));
process.on("unhandledRejection", (reason) =>
  reportMainFatal("未处理 Promise 拒绝", reason),
);
/** Office 查看器的回环静态服务地址；启动时赋值，通过 preload 传给渲染层 */
let viewerBaseUrl = "";

/**
 * 解析 preload 脚本路径。
 *
 * electron-vite 在不同模式下输出扩展名不同：
 * - dev 模式：out/preload/index.mjs（ESM）
 * - build 模式：out/preload/index.cjs（CJS，sandbox 兼容）
 *
 * 此处运行时按实际存在的文件解析，两种模式都能正确加载。
 */
function resolvePreloadPath(): string {
  const dir = join(__dirname, "../preload");
  for (const name of ["index.mjs", "index.cjs", "index.js"]) {
    const p = join(dir, name);
    if (existsSync(p)) return p;
  }
  // 兜底：理论上下一次 build 会重新生成
  return join(dir, "index.cjs");
}

/**
 * 解析窗口 / 任务栏图标路径。
 *
 * extraResources 当前是 `{ from: "resources", to: "resources" }`，打包后
 * 实际文件在 `<resourcesPath>/resources/logo.png`。这里按候选顺序查找，
 * 并保留根路径作为兼容项，避免以后调整打包布局时再次静默失效。
 *
 * 找不到时返回 undefined，让 BrowserWindow 回退到可执行文件内嵌图标；
 * 不能返回不存在的路径：Electron 会得到空 NativeImage，标题栏反而空白。
 */
function resolveWindowIcon(): string | undefined {
  const candidates = app.isPackaged
    ? [
        join(process.resourcesPath, "resources", "logo.png"),
        join(process.resourcesPath, "logo.png"),
      ]
    : [join(__dirname, "../../resources/logo.png")];

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }

  console.warn(
    "[nova] 未找到窗口图标，回退到可执行文件内嵌图标。候选路径：",
    candidates.join(", "),
  );
  return undefined;
}

/**
 * 建窗时的底色：与渲染进程首帧主题保持一致，避免深色皮肤白闪。
 *
 * 渲染层每次换肤都会通过 window:setAppearance 写入 nativeAppearance，
 * 因此这里不再猜「哪个皮肤 id 是深色」；首次启动没有记录时使用共享默认值。
 */
function initialWindowBackground(): string {
  try {
    // 渲染层每次换肤都会写入 nativeAppearance，直接跟随即可
    const appearance = getSetting(getDbContext(), "nativeAppearance");
    if (appearance === "dark") return DEFAULT_WINDOW_BACKGROUND;
    if (appearance === "light") return LIGHT_WINDOW_BACKGROUND;
  } catch {
    // 数据库尚未初始化：走内置默认
  }
  return DEFAULT_WINDOW_BACKGROUND;
}

/**
 * 应用菜单：控制哪些系统级加速键可以生效。
 *
 * Electron 默认菜单带 Reload(Ctrl+R)、Force Reload(Ctrl+Shift+R)、
 * Toggle DevTools、缩放与全屏等加速键。autoHideMenuBar 只把菜单栏藏起来，
 * 加速键依然生效——生产环境按 Ctrl+R 会直接重载渲染进程并绕过未保存守卫。
 * 因此：
 * - Windows / Linux 生产环境移除应用菜单（页面内右键菜单仍由
 *   webContents 的 context-menu 事件提供复制/粘贴）；
 * - macOS 保留最小应用菜单与编辑菜单（Cmd+C/V/Z 等系统快捷键依赖菜单角色）；
 * - 开发模式（加载 dev server）额外保留 View 菜单，便于重载与 DevTools。
 */
function installApplicationMenu(): void {
  // 打包版永远按生产处理：环境变量里残留 ELECTRON_RENDERER_URL 时，
  // 不能把开发菜单 / DevTools 加速键带进正式安装包。
  const isDev =
    !app.isPackaged && Boolean(process.env["ELECTRON_RENDERER_URL"]);
  const devViewItems: MenuItemConstructorOptions[] = isDev
    ? [
        {
          label: "View",
          submenu: [
            { role: "reload" },
            { role: "forceReload" },
            { role: "toggleDevTools" },
            { type: "separator" },
            { role: "togglefullscreen" },
          ],
        },
      ]
    : [];

  if (process.platform === "darwin") {
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        { role: "appMenu" },
        { role: "editMenu" },
        ...devViewItems,
        { role: "windowMenu" },
      ]),
    );
    return;
  }

  if (isDev) {
    Menu.setApplicationMenu(Menu.buildFromTemplate(devViewItems));
  } else {
    Menu.setApplicationMenu(null);
  }
}

/**
 * 渲染层故障兜底
 *
 * 页面加载失败 / preload 加载失败 / 渲染进程崩溃时，窗口不能再静默黑屏：
 * 弹出可读错误并让用户选择重新加载或退出，同时写生命周期日志便于排查。
 */
let recoveryDialogOpen = false;

/** 按运行模式加载渲染页面；失败统一走恢复弹窗 */
function loadRendererPage(win: BrowserWindow): void {
  const fail = (err: unknown) => {
    showRendererRecovery("load", errorMessage(err));
  };
  if (!app.isPackaged && process.env["ELECTRON_RENDERER_URL"]) {
    win.loadURL(process.env["ELECTRON_RENDERER_URL"]).catch(fail);
    // 默认不自动弹 DevTools；需要时用 NOVA_DEVTOOLS=1 启动，
    // 或运行时按 Ctrl+Shift+I 手动打开（仅开发模式的菜单提供该加速键）。
    if (process.env["NOVA_DEVTOOLS"] === "1") {
      win.webContents.openDevTools();
    }
  } else {
    win.loadFile(join(__dirname, "../renderer/index.html")).catch(fail);
  }
}

function showRendererRecovery(
  kind: "load" | "preload" | "crash",
  detail: string,
): void {
  if (appLifecycle.isClosing() || recoveryDialogOpen) return;
  if (
    kind === "crash" &&
    mainWindow &&
    (mainWindow.isDestroyed() || closingWindows.has(mainWindow.id))
  ) {
    return;
  }
  recoveryDialogOpen = true;
  const isCrash = kind === "crash";
  logLifecycle(`渲染层异常（${kind}）：${detail}`);

  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
  if (win && !win.isVisible()) win.show();

  const options = {
    type: "error" as const,
    title: tMain(
      isCrash ? "main.rendererGoneTitle" : "main.renderLoadFailedTitle",
    ),
    message: tMain(
      isCrash ? "main.rendererGoneMessage" : "main.renderLoadFailedMessage",
      isCrash ? { reason: detail } : { error: detail },
    ),
    buttons: [tMain("main.dialog.reload"), tMain("main.dialog.quit")],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  };

  void (async () => {
    let response = 1;
    try {
      response = win
        ? (await dialog.showMessageBox(win, options)).response
        : (await dialog.showMessageBox(options)).response;
    } catch (err) {
      logLifecycle(`显示错误对话框失败：${errorMessage(err)}`);
    }
    recoveryDialogOpen = false;
    if (response !== 0) {
      app.quit();
      return;
    }
    if (!win || win.isDestroyed()) return;
    logLifecycle("重新加载渲染页面");
    /*
     * 崩溃时 denyPendingPermissions() 会把推送窗口解绑；重新加载后必须
     * 重新绑定，否则流式事件 / 授权询问 / 会话标题等推送会永久丢失。
     */
    attachMainWindow(win);
    loadRendererPage(win);
  })();
}

function createWindow(): BrowserWindow {
  // 窗口/任务栏图标：打包后在 extraResources 里，开发时读项目根 resources/
  const iconPath = resolveWindowIcon();

  const preloadPath = resolvePreloadPath();

  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    // 1280 以下渲染层自动把全局侧栏收起为 64px 图标栏（见 Sidebar），
    // 1024 以下工作区面板转覆盖层，会话列表保持完整；允许缩到 800px，
    // 兼顾 1366×768 笔记本分屏 / 窄窗口场景
    minWidth: 800,
    minHeight: 600,
    show: false,
    backgroundColor: initialWindowBackground(),
    icon: iconPath,
    autoHideMenuBar: true,
    /*
     * 窗口外壳：
     * - Windows：hidden 去掉系统标题栏，由渲染层的 WindowTitleBar 自绘
     *   品牌、工作区、会话标题与窗口按钮；窗口阴影 / 圆角 / 缩放边框
     *   仍由系统提供。
     * - macOS：hiddenInset 保留左上角原生交通灯。
     */
    titleBarStyle: IS_WINDOWS ? "hidden" : "hiddenInset",
    webPreferences: {
      preload: preloadPath,
      // 安全：渲染进程不开启 Node.js 集成
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      // 会话在后台也要持续接收流式事件：窗口失焦 / 被遮挡时，
      // Chromium 默认会把定时器节流到 1 次/秒，切回来时会看到文字成块蹦出。
      backgroundThrottling: false,
      /*
       * 把 Office 查看器的回环服务地址带进 preload。渲染层需要在生产环境
       * 拼出 iframe 地址；走 preload 参数而不是 IPC，避免首帧额外异步等待。
       */
      additionalArguments: [`--nova-viewer-base=${viewerBaseUrl}`],
    },
  });

  mainWindow = win;

  /*
   * 最大化状态变化：双击拖拽区、Win+↑、贴边分屏都会触发。
   * 渲染层自绘的最大化按钮图标靠这条推送保持同步。
   */
  win.on("maximize", () => push("window:maximized", { maximized: true }));
  win.on("unmaximize", () => push("window:maximized", { maximized: false }));

  /*
   * 未保存改动的关窗确认：渲染层只登记「哪里没保存」，主进程负责询问与决定。
   * 详见 lifecycle/unsaved.ts 的设计约束。
   */
  installWindowCloseGuard(win);

  /*
   * 不变量：渲染层的 beforeunload **不得**否决关窗。
   *
   * Electron 对 beforeunload 的处理是静默取消关闭（不弹框、不报错），
   * 这正是本缺陷的成因。业务侧已不再依赖 beforeunload；这里作为兜底，
   * 忽略任何第三方/遗留监听，保证窗口永远关得掉。
   */
  win.webContents.on("will-prevent-unload", (event) => {
    logLifecycle("忽略渲染层 beforeunload 拦截（正常不应出现）");
    event.preventDefault();
  });

  /*
   * ready-to-show 是正常显示时机；若页面加载卡住导致事件一直不来，
   * 超时后强制显示窗口并记录日志，避免用户面对“什么都没有”。
   */
  const readyFallback = setTimeout(() => {
    if (!win.isDestroyed() && !win.isVisible()) {
      logLifecycle("ready-to-show 超时（15s），强制显示窗口");
      win.show();
    }
  }, 15_000);
  win.once("ready-to-show", () => {
    clearTimeout(readyFallback);
    win.show();
  });
  win.on("unresponsive", () => logLifecycle("窗口无响应（unresponsive）"));

  /*
   * 原生右键菜单。
   *
   * Electron 默认不弹任何菜单：用户在正文上框选后右键只会看到「什么也没有」，
   * 很容易判定为「这里不能复制」。这里只给最小可用的编辑动作；
   * 空白处（没有选区、也不是输入框）不弹菜单，避免打断阅读。
   */
  win.webContents.on("context-menu", (_event, params) => {
    const hasSelection = params.selectionText.trim().length > 0;
    const items: MenuItemConstructorOptions[] = [];
    if (hasSelection) {
      items.push({ label: tMain("shell.main.contextMenu.copy"), role: "copy" });
    }
    if (params.isEditable) {
      if (hasSelection) {
        items.push({ label: tMain("shell.main.contextMenu.cut"), role: "cut" });
      }
      items.push({ label: tMain("shell.main.contextMenu.paste"), role: "paste" });
    }
    if (hasSelection || params.isEditable) {
      if (items.length > 0) items.push({ type: "separator" });
      items.push({
        label: tMain("shell.main.contextMenu.selectAll"),
        role: "selectAll",
      });
    }
    if (items.length === 0) return;
    Menu.buildFromTemplate(items).popup({ window: win });
  });

  /*
   * 后台节流跟随真实负载：
   * - 有聊天 / 自动化 / 工作流在跑时必须保持全速（否则流式事件会成块到达）；
   * - 空闲时恢复 Chromium 默认节流，避免窗口失焦后仍全速跑定时器与动画。
   *
   * 运行开始 / 结束由 AgentService 与 WorkflowRunner 显式通知，不再轮询：
   * 轮询会让「开始运行」到「恢复全速」之间最多有 2 秒的节流窗口。
   */
  let lastThrottle: boolean | null = null;
  const applyThrottle = (): void => {
    if (win.isDestroyed()) return;
    const allowed = !hasActiveBackgroundWork();
    if (allowed === lastThrottle) return;
    lastThrottle = allowed;
    win.webContents.setBackgroundThrottling(allowed);
  };
  const offActivity = onActivityChanged(applyThrottle);
  applyThrottle();

  /*
   * 渲染进程销毁后它持有的终端 id 也一起丢失，PTY 会变成无人认领的后台进程。
   * 窗口关闭 / 渲染进程崩溃时统一回收，避免 powershell.exe 越积越多。
   */
  win.on("closed", () => {
    clearTimeout(readyFallback);
    closingWindows.delete(win.id);
    // 必须置空：否则退出清理期间再启动应用，second-instance 会拿到
    // 已销毁的窗口并调用 isMinimized()，抛异常后无法再开窗
    if (mainWindow === win) mainWindow = null;
    offActivity();
    stopTerminals();
    denyPendingPermissions();
  });
  win.on("close", () => {
    // 记录正在关闭的窗口；若 close 被未保存守卫拦下，下一拍窗口仍在则撤销标记
    closingWindows.add(win.id);
    setImmediate(() => {
      if (!win.isDestroyed()) closingWindows.delete(win.id);
    });
  });
  /*
   * 渲染层 console.error 等错误输出落盘到 lifecycle.log，方便客户现场排障。
   * Chromium level：0 verbose / 1 info / 2 warning / 3 error。
   */
  win.webContents.on(
    "console-message",
    (_event, level, message, line, sourceId) => {
      if (level >= 3) {
        logLifecycle(
          `渲染层错误：${message.slice(0, 2000)}（${sourceId}:${line}）`,
        );
      }
    },
  );
  /*
   * 页面 / preload 加载失败或渲染进程崩溃：除了清理运行态，还要让用户
   * 看到可读错误并可以重新加载，而不是停留在黑屏窗口或悄悄不显示。
   */
  win.webContents.on(
    "did-fail-load",
    (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      // -3 (ERR_ABORTED) 是正常导航取消（如切换 dev URL / reload）
      if (!isMainFrame || errorCode === -3) return;
      showRendererRecovery(
        "load",
        `${errorDescription} (${errorCode}) ${validatedURL}`,
      );
    },
  );
  win.webContents.on("preload-error", (_event, preloadPath, error) => {
    showRendererRecovery("preload", `${preloadPath}: ${errorMessage(error)}`);
  });
  win.webContents.on("render-process-gone", (_event, details) => {
    stopTerminals();
    denyPendingPermissions();
    if (details.reason !== "clean-exit") {
      showRendererRecovery("crash", details.reason);
    }
  });

  /*
   * 导航守卫：窗口挂了 preload，远程页面一旦在此窗口打开就能拿到全部 IPC。
   * 只允许留在应用自己的页面，外部链接交给系统浏览器。
   */
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (url === win.webContents.getURL()) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
  });

  /*
   * 开发模式加载 dev server，生产模式加载打包文件。
   * 必须同时判断 app.isPackaged：打包版若只认环境变量，用户机器上残留的
   * ELECTRON_RENDERER_URL（调试终端 / 系统变量）会让正式版去加载 dev 地址
   * 甚至任意页面（窗口还挂着 preload），表现为黑屏且存在安全风险。
   */
  loadRendererPage(win);

  return win;
}

/** 启动主流程：数据库 → 迁移 → 窗口 → IPC → 后台清理/索引 */
async function bootstrap(): Promise<void> {
  // Windows 任务栏分组与通知身份；必须与 package.json 的 build.appId 一致，
  // 否则快捷方式与运行中的窗口会被系统认成两个应用。
  if (process.platform === "win32") {
    app.setAppUserModelId("com.nova.app");
  }

  // 先于窗口安装菜单：默认菜单的 Ctrl+R 会绕过未保存守卫
  installApplicationMenu();

  initDatabase();
  const initialLocale = normalizeLocale(
    getSetting(getDbContext(), "language") ?? undefined,
  );
  // 非源语言词典按需动态加载；失败时退回源语言，不阻塞启动
  await ensureLocaleLoaded(initialLocale).catch(() => {});
  setMainLocale(initialLocale);
  // 会话图片附件协议：渲染层通过 nova-attachment:// 按需读取
  registerAttachmentProtocol();
  // 工作区文件预览协议：图片 / PDF 通过 nova-preview:// 流式读取，
  // 避免大文件 data URL 超过 Chromium 2MB 长度上限后白屏
  registerPreviewProtocol();
  // Office 文档查看器（file-viewer）：页面 / Worker / WASM 需要一个标准 http 源。
  // 自定义协议的 Worker 请求在 Electron 31 会被绕过（见 viewer/server.ts）。
  try {
    viewerBaseUrl = await startViewerServer();
  } catch (err) {
    // 端口被占等情况下不阻塞启动：Office 预览会回落到「系统程序打开」
    console.warn("[viewer] 查看器服务启动失败：", errorMessage(err));
    viewerBaseUrl = "";
  }
  // 上次异常退出可能留下含系统提示词的临时目录（员工 / 知识库内容），先清掉
  purgeStaleTempDirs("novastudio-system-");
  await migrateLegacyAssets();

  // 清理旧版本遗留的 workflow-runs（含凭证副本），再开放 IPC：
  // 单实例下启动瞬间不可能有活跃运行，可以安全地全部删除。
  await purgeLegacyWorkflowRuntimes(app.getPath("userData"));

  // IPC 层持有窗口引用（initIpcHandlers 内部会绑定窗口），
  // 因此必须先把窗口创建出来再注册，顺序不能反。
  const win = createWindow();
  initIpcHandlers(win);

  // 更新器需要推送通道，必须在窗口与 IPC 绑定之后初始化
  initUpdater();

  /*
   * 退出步骤：本文件拥有的资源就地登记；IPC 层创建的资源在 initIpcHandlers
   * 里登记。顺序由 order 决定，关库必须是最后一步。
   */
  appLifecycle.register({
    name: "viewer-server",
    order: 50,
    run: stopViewerServer,
  });
  appLifecycle.register({
    name: "workspace-watchers",
    order: 60,
    run: closeAllWorkspaceWatchers,
  });
  appLifecycle.register({
    name: "database",
    order: 100,
    timeoutMs: 5_000,
    run: closeDatabase,
  });

  appLifecycle.markReady();
}

/** 只允许单实例：多实例会互相把对方的运行记录标记为“已中断” */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    // 已经在退出或还没启动完：不要建窗，前者会打断退出，后者会绕过 IPC 初始化
    if (!appLifecycle.isReady()) return;

    const existing = BrowserWindow.getAllWindows()[0];
    const win =
      existing ?? (mainWindow && !mainWindow.isDestroyed() ? mainWindow : null);

    if (!win) {
      // 旧窗口已销毁但进程仍在（退出清理中）：重新开窗，而不是对
      // destroyed 窗口调 isMinimized() 直接抛异常
      logLifecycle("second-instance：没有存活窗口，重新创建");
      const recreated = createWindow();
      attachMainWindow(recreated);
      return;
    }

    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });

  app
    .whenReady()
    .then(bootstrap)
    .catch((err) => {
      const message = errorMessage(err);
      console.error("[nova] 启动失败：", err);
      dialog.showErrorBox(
        tMain("main.startupFailedTitle"),
        message,
      );
      app.quit();
    });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const win = createWindow();
      // 新窗口必须重新绑定推送目标；IPC handler 本身仍然有效
      attachMainWindow(win);
    }
  });

  app.on("window-all-closed", () => {
    // macOS 关窗不退出应用；Windows / Linux 退出走 before-quit 统一清理
    if (process.platform !== "darwin") app.quit();
  });

  // 退出编排全部在 lifecycle/quit：确认未保存 → 按注册顺序清理 → 关库 → 退出
  installQuitHandler();
}
