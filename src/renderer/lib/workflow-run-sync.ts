/**
 * 工作流运行状态的统一刷新入口
 *
 * 各界面只登记自己的 loader（含是否可见 / 是否有活跃运行），由本模块独占
 * 「订阅 + 防抖 + 兜底轮询」：
 *   registerWorkflowRunLoader({ run, isActive, isVisible });
 * - isVisible为 false 的界面（当前隐藏的常驻页面）不查询，避免事件触发多份重复 IPC；
 * - isActive 返回 true 时才开启 10 秒兜底，空闲时完全停掉。
 */

import { ipc } from "./ipc";

type Loader = {
  run: () => void | Promise<void>;
  /** 当前是否有需要兜底的活跃运行（轮询只为兜住漏掉的终态） */
  isActive: () => boolean;
  /** 当前界面是否可见；缺省视为始终可见（如全局侧栏） */
  isVisible?: () => boolean;
};

const loaders = new Set<Loader>();
let subscribed = false;
let debounce: ReturnType<typeof setTimeout> | null = null;
let timer: ReturnType<typeof setInterval> | null = null;

/** 推送是主链路：事件到达后合并 200ms 再统一刷新 */
const EVENT_DEBOUNCE_MS = 200;
/** 兜底周期：只用于兜住漏掉的终态 */
const FALLBACK_INTERVAL_MS = 10_000;

function ensureSubscribed(): void {
  if (subscribed) return;
  subscribed = true;
  ipc.on.workflowRunEvent(() => {
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(() => void refreshAll(), EVENT_DEBOUNCE_MS);
  });
}

async function refreshAll(): Promise<void> {
  const visible = [...loaders].filter(
    (loader) => loader.isVisible?.() !== false,
  );
  await Promise.allSettled(
    visible.map((loader) =>
      Promise.resolve()
        .then(() => loader.run())
        // 各 loader 自己负责把失败呈现给用户；这里只保证其它界面继续刷新
        .catch(() => {}),
    ),
  );
  // loader 更新的是组件状态，等一帧再判断 isActive()，否则读到的是刷新前的快照
  setTimeout(syncFallbackTimer, 0);
}

/** 有活跃运行才轮询；全部结束立即停掉，避免空闲耗电 */
function syncFallbackTimer(): void {
  const needed = [...loaders].some(
    (loader) => loader.isVisible?.() !== false && loader.isActive(),
  );
  if (needed && !timer) {
    timer = setInterval(() => void refreshAll(), FALLBACK_INTERVAL_MS);
    return;
  }
  if (!needed && timer) {
    clearInterval(timer);
    timer = null;
  }
}

/**
 * 立即刷新所有可见的已登记列表。
 * 首屏与手动刷新都走这里：统一在刷新后重新判断是否需要兜底轮询。
 */
export function refreshWorkflowRuns(): Promise<void> {
  return refreshAll();
}

/**
 * 登记一个运行列表刷新器，返回取消登记函数。
 * 调用方登记后仍需触发一次首屏刷新（见 refreshWorkflowRuns）。
 */
export function registerWorkflowRunLoader(loader: Loader): () => void {
  ensureSubscribed();
  loaders.add(loader);
  syncFallbackTimer();
  return () => {
    loaders.delete(loader);
    syncFallbackTimer();
  };
}
