/**
 * 操作系统级通知
 *
 * 会话需要人工授权、或一次运行成功收尾时，用原生 Notification 提醒用户。
 * 通知由主进程发出，窗口最小化 / 被其它应用遮挡 / 在后台时依然能到达
 * 系统通知中心；点击通知把 Nova 拉回前台。
 *
 * 约定：
 * - 通知不是业务状态的一部分：系统不支持、用户关闭开关或构造失败时静默降级，
 *   绝不能影响运行收尾。
 * - 正文只放定位所需的信息（会话名 / 工具名 / 工作流名），不搬运完整命令或
 *   模型输出，避免锁屏预览暴露大段内容。
 */

import { app, BrowserWindow, Notification } from "electron";
import { existsSync } from "fs";
import { join } from "path";
import { DEFAULT_SETTINGS } from "../../shared/types";
import { getDbContext } from "../db/default-context";
import { getSetting } from "../db/repositories/settings";
import { t } from "../i18n";

/** 工具说明在通知里的截断长度：够判断是哪次调用即可 */
const DESCRIPTION_LIMIT = 120;

/** 一条待处理的授权通知：requestId 用于避免迟到结果误关新通知 */
interface PermissionNotification {
  requestId: string;
  notification: Notification;
}

/** 同一会话的授权通知只保留最新一条，避免连续工具调用刷屏 */
const permissionNotifications = new Map<string, PermissionNotification>();

/**
 * 应用是否正在前台被用户看着。
 *
 * 前台时不发系统通知：界面内已有对应反馈（授权横幅、消息流、运行详情），
 * 再弹一条系统通知只会重复打断。窗口最小化、被其它应用遮挡或失去焦点时
 * 才需要系统通知把用户拉回来。
 */
function appInForeground(): boolean {
  const window = BrowserWindow.getAllWindows().find(
    (item) => !item.isDestroyed(),
  );
  return Boolean(
    window && window.isVisible() && !window.isMinimized() && window.isFocused(),
  );
}

/** 设置开关：缺省视为开启，旧版本升级后无需额外迁移 */
function notificationsEnabled(): boolean {
  try {
    const raw = getSetting(getDbContext(), "desktopNotifications");
    return raw === null
      ? DEFAULT_SETTINGS.desktopNotifications
      : raw !== "false";
  } catch {
    // 数据库尚未初始化 / 已关闭：使用内置默认值
    return DEFAULT_SETTINGS.desktopNotifications;
  }
}

/**
 * 通知图标与窗口图标保持一致。
 * 找不到时返回 undefined，让系统回退到应用身份图标。
 */
function resolveNotificationIcon(): string | undefined {
  const candidates = app.isPackaged
    ? [
        join(process.resourcesPath, "resources", "logo.png"),
        join(process.resourcesPath, "logo.png"),
      ]
    : [join(__dirname, "../../resources/logo.png")];

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

/** 点击通知：恢复并聚焦主窗口 */
function bringAppToFront(): void {
  const window = BrowserWindow.getAllWindows().find((item) => !item.isDestroyed());
  if (!window) return;
  if (window.isMinimized()) window.restore();
  if (!window.isVisible()) window.show();
  window.focus();
}

interface NotificationContent {
  title: string;
  body: string;
}

/**
 * 发出通知；返回可被后续替换 / 关闭的句柄。
 * 调用方不关心失败原因，这里统一兜底。
 *
 * 默认在前台静默跳过；确需覆盖该行为的场景（例如未来「必须提醒」的通知）
 * 可传 allowForeground。
 */
function show(
  content: NotificationContent,
  options: { allowForeground?: boolean } = {},
): Notification | null {
  if (!notificationsEnabled() || !Notification.isSupported()) return null;
  if (!options.allowForeground && appInForeground()) return null;

  try {
    const notification = new Notification({
      title: content.title,
      body: content.body,
      icon: resolveNotificationIcon(),
    });
    notification.on("click", bringAppToFront);
    notification.show();
    return notification;
  } catch (err) {
    console.warn("[notification] 发送系统通知失败：", err);
    return null;
  }
}

/** 折叠空白并截断，避免整段命令 / 文件内容铺满系统通知 */
function summarize(text: string, limit: number): string {
  const value = text.replace(/\s+/g, " ").trim();
  return value.length > limit ? `${value.slice(0, limit)}…` : value;
}

/** 时长：「2 分 3 秒」/「45 秒」；缺少有效值时返回空串 */
function durationLabel(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return "";
  const seconds = Math.max(1, Math.round(durationMs / 1000));
  if (seconds < 60) return t("notify.duration.seconds", { seconds });
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest > 0
    ? t("notify.duration.minutesSeconds", { minutes, seconds: rest })
    : t("notify.duration.minutes", { minutes });
}

/** 工具授权询问：需要用户回到 Nova 选择允许 / 拒绝 */
export function notifyPermissionRequired(input: {
  sessionId: string;
  /** CLI control_request 的 request_id；用于在结果返回时精确关闭本条通知 */
  requestId: string;
  sessionTitle: string;
  toolName: string;
  description: string;
}): void {
  const title = input.sessionTitle
    ? t("notify.permission.titleWithSession", {
        title: summarize(input.sessionTitle, 40),
      })
    : t("notify.permission.title");
  const detail = summarize(input.description, DESCRIPTION_LIMIT);
  const body = detail
    ? t("notify.permission.bodyWithDetail", {
        tool: input.toolName,
        detail,
      })
    : t("notify.permission.body", { tool: input.toolName });

  // 同一会话可能连续请求多个工具：关掉旧通知，只保留最新一条
  const previous = permissionNotifications.get(input.sessionId);
  if (previous) {
    permissionNotifications.delete(input.sessionId);
    try {
      previous.notification.close();
    } catch {
      // 通知可能已被系统关闭
    }
  }

  const notification = show({ title, body });
  if (!notification) return;
  const entry: PermissionNotification = {
    requestId: input.requestId,
    notification,
  };
  permissionNotifications.set(input.sessionId, entry);
  notification.on("close", () => {
    if (permissionNotifications.get(input.sessionId) === entry) {
      permissionNotifications.delete(input.sessionId);
    }
  });
}

/**
 * 授权询问已有结果（回答 / 超时 / 运行结束 / 窗口关闭）时关闭系统通知。
 *
 * requestId 不匹配说明同一会话已经有更新的询问替换了这条通知，
 * 此时不能误关新通知。
 */
export function dismissPermissionNotification(
  sessionId: string,
  requestId: string,
): void {
  const entry = permissionNotifications.get(sessionId);
  if (!entry || entry.requestId !== requestId) return;
  permissionNotifications.delete(sessionId);
  try {
    entry.notification.close();
  } catch {
    // 通知可能已被系统关闭
  }
}

/**
 * 聊天 / 自动化运行成功收尾。
 * 工作流节点不在这里通知：由运行结束事件统一汇报，避免每节点一条。
 */
export function notifyRunSucceeded(input: {
  source: "chat" | "automation";
  title: string;
  durationMs: number;
}): void {
  const name = summarize(
    input.title || t("notify.runSucceeded.untitledSession"),
    40,
  );
  const duration = durationLabel(input.durationMs);
  const isAutomation = input.source === "automation";
  const title = t(
    isAutomation
      ? "notify.runSucceeded.automationTitle"
      : "notify.runSucceeded.chatTitle",
  );
  const subject = t(
    isAutomation
      ? "notify.runSucceeded.subjectAutomation"
      : "notify.runSucceeded.subjectChat",
  );

  show({
    title,
    body: duration
      ? t("notify.runSucceeded.bodyWithDuration", {
          subject,
          name,
          duration,
        })
      : t("notify.runSucceeded.body", { subject, name }),
  });
}

/** 工作流节点产出后等待人工审核 */
export function notifyWorkflowApprovalRequired(input: {
  workflowName: string;
  nodeName: string;
}): void {
  const workflow = summarize(
    input.workflowName || t("notify.untitledWorkflow"),
    40,
  );
  const node = summarize(input.nodeName || t("notify.untitledNode"), 40);
  show({
    title: t("notify.workflow.approvalTitle"),
    body: t("notify.workflow.approvalBody", { workflow, node }),
  });
}

/** 整条工作流运行成功 */
export function notifyWorkflowSucceeded(input: { workflowName: string }): void {
  const workflow = summarize(
    input.workflowName || t("notify.untitledWorkflow"),
    40,
  );
  show({
    title: t("notify.workflow.succeededTitle"),
    body: t("notify.workflow.succeededBody", { workflow }),
  });
}
