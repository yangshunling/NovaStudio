/**
 * Agent 服务 —— 会话与运行的唯一编排入口
 *
 * 把原先集中在一个大文件里的三类逻辑收拢到一处：
 * 1. 运行编排：启动 provider → 转发事件 → 规范化会话引用 → 落库
 * 2. 历史回放：带 LRU 缓存，缓存键与失效判断完全交给 provider
 * 3. 会话侧数据释放：删会话 / 删项目 / 重试任务共用同一套逻辑
 *
 * 本模块不感知 Electron 与 IPC —— 事件通过构造时注入的 emit 送出，
 * 因此可以脱离窗口独立测试。
 */

import { existsSync } from "fs";
import { homedir } from "os";
import type { AgentInfo } from "../../../shared/contracts/agent";
import type { Emit } from "../../../shared/contracts/ipc";
import { listProviders } from "../registry";
import { createAgentServiceContext } from "./context";
import {
  denyAllPending as denyPendingPermissions,
  listPendingPermissions,
  respondPermission as respondToPermission,
} from "./permissions";
import { run as runAgent } from "./run";
import {
  getSessionPage,
  getSessionWithHistory,
  hasRunningSessions,
  isBusy,
  isEmployeeInUse,
  releaseProject,
  releaseSession,
  requestAbort,
  shutdown as shutdownService,
} from "./sessions";
import type { AgentService, AgentServiceOptions } from "./types";

export function createAgentService(
  emit: Emit,
  options: AgentServiceOptions,
): AgentService {
  const context = createAgentServiceContext(emit, options);

  /*
   * 在途的 Agent 检测：并发调用共享同一次探测。
   *
   * 启动阶段开发期 StrictMode 会双调启动 effect，Agent 配置页也可能同时
   * 自动补检；不合并就会同时拉起多组 CLI 版本探测进程，冷启动竞争下容易
   * 互相拖过超时线被误判「未安装」。完成后立刻清空，手动「检测 Agent」
   * 仍会重新探测。
   */
  let listAgentInfosInflight: Promise<AgentInfo[]> | null = null;

  return {
    listAgentInfos(): Promise<AgentInfo[]> {
      if (!listAgentInfosInflight) {
        listAgentInfosInflight = (async (): Promise<AgentInfo[]> => {
          const providers = listProviders();
          const statuses = await Promise.all(
            providers.map((p) => p.detect().catch(() => ({ installed: false }))),
          );
          return providers.map((p, i) => {
            const config = p.configInfo?.() ?? {
              configPath: null,
              configExists: false,
            };
            return {
              ...p.manifest,
              status: statuses[i],
              ...config,
            };
          });
        })().finally(() => {
          listAgentInfosInflight = null;
        });
      }
      return listAgentInfosInflight;
    },

    resolveCwd(...candidates) {
      const raw = candidates.find((c) => c);
      if (raw && existsSync(raw)) return raw;
      // 兜底不能落到 process.cwd()：打包版从快捷方式 / 开始菜单启动时，
      // 当前目录可能是安装目录或 System32，既不可控也可能不可写。
      return homedir();
    },

    async run(params) {
      return runAgent(context, params);
    },

    isRunning(sessionId: string): boolean {
      return isBusy(context, sessionId);
    },

    hasRunningSessions(): boolean {
      return hasRunningSessions(context);
    },

    isEmployeeInUse(employeeId: string): boolean {
      return isEmployeeInUse(context, employeeId);
    },

    abort(sessionId: string): boolean {
      return requestAbort(context, sessionId);
    },

    respondPermission(sessionId, requestId, decision) {
      return respondToPermission(context, sessionId, requestId, decision);
    },

    listPendingPermissions() {
      return listPendingPermissions(context);
    },

    denyAllPending(message, reason): void {
      denyPendingPermissions(context, message, reason);
    },

    async getSessionWithHistory(sessionId: string) {
      return getSessionWithHistory(context, sessionId);
    },

    async getSessionPage(sessionId, input) {
      return getSessionPage(context, sessionId, input);
    },

    async releaseSession(sessionId: string): Promise<void> {
      await releaseSession(context, sessionId);
    },

    async releaseProject(projectId: string): Promise<void> {
      await releaseProject(context, projectId);
    },

    async shutdown(): Promise<void> {
      await shutdownService(context);
    },
  };
}
