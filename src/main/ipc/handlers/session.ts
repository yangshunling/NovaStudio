/**
 * 会话相关 IPC：创建 / 列表 / 详情 / 重命名 / 删除 / 绑定项目
 */

import { randomUUID } from "node:crypto";
import { homedir } from "os";
import type { Message, Session } from "../../../shared/types";
import {
  DEFAULT_PERMISSION_MODE,
  HEADLESS_PERMISSION_MODE,
} from "../../../shared/permission";
import type { AgentService } from "../../agents/agent-service";
import { getProvider } from "../../agents/registry";
import { getDbContext } from "../../db/default-context";
import { getAutomationTaskBySessionId } from "../../db/repositories/automation";
import { getDigitalEmployee } from "../../db/repositories/employees";
import { getProject } from "../../db/repositories/projects";
import { createSession, deleteSession, getSession, hasSessionMessages, importSessionMessages, listSessions, saveSessionMessage, setSessionConfigDir, setSessionEmployee, setSessionModel, setSessionPermissionMode, setSessionPinned, setSessionProject, setSessionTitle } from "../../db/repositories/sessions";
import { getSetting } from "../../db/repositories/settings";
import {
  ensureSessionBaseRuntime,
  ensureSessionEmployeeRuntime,
  removeSessionRuntime,
} from "../../sessions/runtime";
import { externalizeImageEvents } from "../../attachments/store";
import {
  formatSessionTranscript,
  transcriptFileName,
} from "../../sessions/transcript";
import { saveTextFile } from "../nativeUi";
import { handle } from "../register";
import { getMainLocale, t } from "../../i18n";

/**
 * 旧会话（补列前）与工作流会话的 permission_mode 为 NULL：
 * 返回前补上当前 Agent 的默认值，界面就不必再单独查一次 Agent 配置。
 */
function withEffectivePermissionMode(session: Session): Session {
  if (session.permissionMode) return session;
  // 自动化任务的会话落库时 permission_mode 为 NULL，运行固定 bypass，
  // 展示必须与行为一致。
  if (session.source === "automation") {
    return { ...session, permissionMode: HEADLESS_PERMISSION_MODE };
  }
  // 旧数据：升级前创建的自动化会话 source 仍是 chat，按任务表反查兜底。
  if (getAutomationTaskBySessionId(getDbContext(), session.id)) {
    return { ...session, permissionMode: HEADLESS_PERMISSION_MODE };
  }
  return {
    ...session,
    permissionMode:
      getProvider(session.agentId)?.defaultPermissionMode?.() ??
      DEFAULT_PERMISSION_MODE,
  };
}

/**
 * 会话模型允许为空（跟随 Agent 默认），但非空值必须是可用的完整模型 ID。
 * 这里只做基础清洗，模型是否存在由 UI 的模型列表与 CLI 自己判断。
 */
function normalizeSessionModel(
  raw: string | null | undefined,
): string | null {
  const value = raw?.trim();
  if (!value) return null;
  if (value.length > 200) throw new Error(t("chat.session.error.invalidModelId"));
  return value;
}

export function registerSessionHandlers(service: AgentService): void {
  /**
   * 预创建空会话。渲染进程在首条消息前调用，拿到 sessionId 后再 agent:send，
   * 这样流式事件从一开始就能按会话路由（多会话并发的关键）。
   *
   * projectId 可为 null：会话不强制绑定项目，未绑定时在默认目录运行。
   */
  handle("session:create", async ({ projectId, agentId, employeeId, permissionMode, model }) => {
    if (!getProvider(agentId)) {
      throw new Error(t("chat.session.error.unknownAgent", { agentId }));
    }
    const project = projectId ? getProject(getDbContext(), projectId) : null;
    if (projectId && !project) throw new Error(t("chat.session.error.projectNotFound"));

    /*
     * 员工只是会话当前的回答者；会话创建时仍记录初始选择，
     * 之后可以通过 session:setEmployee 随时切换。
     */
    let boundEmployeeId: string | null = null;
    if (employeeId) {
      const employee = getDigitalEmployee(getDbContext(), employeeId);
      if (!employee) throw new Error(t("chat.session.error.employeeNotFound"));
      if (!employee.enabled) {
        throw new Error(
          t("chat.session.error.employeeDisabledStart", { name: employee.name }),
        );
      }
      boundEmployeeId = employee.id;
    }

    const cwd = service.resolveCwd(
      project?.cwd,
      getSetting(getDbContext(), "defaultCwd"),
      homedir(),
    );
    /*
     * 会话级权限快照：优先用渲染层传来的选择，否则取 Agent 配置的默认值。
     * 快照之后改 Agent 默认值不会影响已建会话，避免同一条对话中途换档。
     */
    const resolvedPermissionMode =
      permissionMode?.trim() ||
      getProvider(agentId)?.defaultPermissionMode?.() ||
      DEFAULT_PERMISSION_MODE;
    const session = createSession(getDbContext(), 
      agentId,
      project?.id ?? null,
      cwd,
      t("chat.session.defaultTitle"),
      null,
      "chat",
      boundEmployeeId,
      resolvedPermissionMode,
      normalizeSessionModel(model),
    );

    /*
     * 会话一创建就把 base 环境准备好：
     * - 首轮不 @ 员工时可以直接使用；
     * - 之后 @ 员工只是切到另一个 home，projects 始终共享。
     * 准备失败不阻断建会话，首次发送时会重试。
     */
    try {
      const baseHome = await ensureSessionBaseRuntime(session);
      if (baseHome) setSessionConfigDir(getDbContext(), session.id, baseHome);
      return withEffectivePermissionMode(getSession(getDbContext(), session.id) ?? session);
    } catch (err) {
      console.warn("[session] 创建会话运行时失败，将在首次发送时重试：", err);
      return session;
    }
  });

  handle("session:list", () =>
    listSessions(getDbContext()).map(withEffectivePermissionMode),
  );

  /**
   * 未绑定工作区时真正使用的目录。
   * 与 session:create 的回退链保持一致：设置里的 defaultCwd → 用户主目录。
   */
  handle("session:defaultCwd", () =>
    service.resolveCwd(getSetting(getDbContext(), "defaultCwd"), homedir()),
  );

  /** 详情：元数据 + provider 回放的历史；带 limit 时走分页 */
  handle("session:get", async ({ id, limit, before, beforeId }) => {
    const session = limit
      ? await service.getSessionPage(id, {
          limit,
          beforeTimestamp: before,
          beforeMessageId: beforeId,
        })
      : await service.getSessionWithHistory(id);
    return session ? withEffectivePermissionMode(session) : null;
  });

  /** 子代理详情：按会话定位 CLI 侧的 subagents/agent-<id>.jsonl */
  handle("session:subagentTranscript", async ({ sessionId, agentId }) => {
    const session = getSession(getDbContext(), sessionId);
    if (!session?.agentSessionId) return null;
    const provider = getProvider(session.agentId);
    if (!provider?.readSubagentTranscript) return null;
    return provider.readSubagentTranscript(
      session.agentSessionId,
      { cwd: session.cwd, configDir: session.configDir ?? null },
      agentId,
    );
  });

  handle("session:rename", ({ id, title }) => {
    const next = title.trim();
    if (!next) throw new Error(t("chat.session.error.titleEmpty"));
    if (next.length > 120) throw new Error(t("chat.session.error.titleTooLong"));
    setSessionTitle(getDbContext(), id, next);
    return true;
  });

  /**
   * 构造完整会话的 Markdown 转录。
   *
   * 必须走 getSessionWithHistory：列表与分页接口只返回窗口内的消息，
   * 导出 / 引用需要完整的对话、思考与工具调用事件。
   * 导出与 `#` 会话引用共用同一份内容，避免两处格式漂移。
   */
  const buildTranscript = async (
    id: string,
  ): Promise<{ title: string; markdown: string }> => {
    const session = await service.getSessionWithHistory(id);
    if (!session) throw new Error(t("chat.session.error.sessionNotFound"));
    if (!session.messages || session.messages.length === 0) {
      throw new Error(t("chat.session.error.nothingToExport"));
    }

    // 消息级员工归属可能中途变化：按出现过的 id 统一解析名称
    const employeeNames: Record<string, string> = {};
    const employeeIds = new Set<string>();
    if (session.employeeId) employeeIds.add(session.employeeId);
    for (const message of session.messages) {
      if (message.employeeId) employeeIds.add(message.employeeId);
    }
    for (const employeeId of employeeIds) {
      const employee = getDigitalEmployee(getDbContext(), employeeId);
      if (employee) employeeNames[employeeId] = employee.name;
    }

    const provider = getProvider(session.agentId);
    return {
      title: session.title,
      markdown: formatSessionTranscript(session, {
        agentName: provider?.manifest.displayName ?? session.agentId,
        employeeNames,
        locale: getMainLocale(),
      }),
    };
  };

  /** 导出完整会话过程为 Markdown，弹出原生另存为 */
  handle("session:export", async ({ id }) => {
    const { title, markdown } = await buildTranscript(id);
    return saveTextFile(
      markdown,
      transcriptFileName(title, getMainLocale()),
    );
  });

  /**
   * 取会话原始存储文件的绝对路径，供输入框 `#` 引用。
   *
   * 引用只传路径，不把会话内容拼进用户消息：Agent 拿到路径后
   * 自己决定读多少、怎么读，避免一次引用就占满上下文。
   */
  handle("session:filePath", async ({ id }) => {
    const session = getSession(getDbContext(), id);
    if (!session?.agentSessionId) return null;
    const provider = getProvider(session.agentId);
    if (!provider?.sessionFilePath) return null;
    return provider.sessionFilePath(session.agentSessionId, {
      cwd: session.cwd,
      configDir: session.configDir ?? null,
    });
  });

  /** 置顶是浏览偏好，只改 pinned_at，不触碰 updated_at 与 Agent 上下文 */
  handle("session:setPinned", ({ id, pinned }) => {
    if (!getSession(getDbContext(), id)) return false;
    setSessionPinned(getDbContext(), id, pinned);
    return true;
  });

  /**
   * 批量删除会话。
   *
   * 逐个复用单个删除的顺序：中断 → 等待收尾 → 清理 CLI 数据 → 删索引行。
   * 某个会话清理失败（例如 CLI 文件已被占用）时跳过它继续删其余会话，
   * 并把失败 id 返回给渲染层，避免一次失败让整批都停在半路。
   */
  handle("session:deleteMany", async ({ ids }) => {
    // 去重并做上限保护：列表一次最多几百条，异常入参不应拖垮主进程
    const unique = [...new Set(ids)]
      .filter((id): id is string => typeof id === "string" && id.length > 0)
      .slice(0, 500);
    const deleted: string[] = [];
    const failed: string[] = [];

    for (const id of unique) {
      try {
        await service.releaseSession(id);
        deleteSession(getDbContext(), id);
        await removeSessionRuntime(id);
        deleted.push(id);
      } catch (err) {
        console.warn(`[session] 删除会话失败（${id}）：`, err);
        failed.push(id);
      }
    }

    return { deleted, failed };
  });

  /**
   * 切换会话当前使用的数字员工；null 表示不使用员工。
   *
   * 语义是「下一条消息由谁回答」：运行中也可以切，只落库、不物化。
   * 本轮进程在启动时已固定配置目录 / 系统提示词 / MCP / 技能，
   * 改绑定影响不到它；下一轮 agent:send 的 prepareSessionChatRun 会按新员工
   * 重新准备运行时。
   */
  handle("session:setEmployee", async ({ sessionId, employeeId }) => {
    const session = getSession(getDbContext(), sessionId);
    if (!session) return null;
    if (session.source !== "chat") {
      throw new Error(t("chat.session.error.cannotSwitchEmployee"));
    }

    let employee: ReturnType<typeof getDigitalEmployee> = null;
    if (employeeId) {
      employee = getDigitalEmployee(getDbContext(), employeeId);
      if (!employee) throw new Error(t("chat.session.error.employeeNotFound"));
      if (!employee.enabled) {
        throw new Error(
        t("chat.session.error.employeeDisabled", { name: employee.name }),
      );
      }
    }

    // 选择没变：直接返回。运行中重选同一个员工若继续物化，会重写它正在
    // 使用的 skills 链接与 mcp.json，技能调用可能撞上「文件刚好被删」的瞬间。
    if ((session.employeeId ?? null) === (employeeId ?? null)) return session;

    setSessionEmployee(getDbContext(), sessionId, employeeId);

    /*
     * @ / 选中员工时就提前建好它的 home，首条消息不用等物化。
     * 运行中跳过：本轮正在用旧 home，新 home 交给下一轮发送前准备即可，
     * 也避免在进程运行期间改动会话运行时目录。
     * 失败不阻断切换：发送前还会再准备一次。
     */
    if (employee && !service.isRunning(sessionId)) {
      try {
        const { warnings } = await ensureSessionEmployeeRuntime(
          session,
          employee,
        );
        if (warnings.length > 0) {
          console.warn(
            `[session] 员工「${employee.name}」运行时警告：\n${warnings.join("\n")}`,
          );
        }
      } catch (err) {
        console.warn("[session] 创建员工运行时失败，将在发送时重试：", err);
      }
    }

    return getSession(getDbContext(), sessionId);
  });

  /**
   * 改写会话级权限模式；下一轮运行生效，不影响正在跑的进程。
   *
   * 只接受 settings 命名（如 `bypassPermissions`），与 Agent 配置页一致；
   * 终端参数名（`manual`）的映射由 Claude provider 在拼参数时完成。
   */
  handle("session:setPermissionMode", ({ sessionId, permissionMode }) => {
    const session = getSession(getDbContext(), sessionId);
    if (!session) return null;
    if (session.source !== "chat") {
      throw new Error(t("chat.session.error.cannotSetPermissionMode"));
    }
    /*
     * 旧数据的自动化会话 source 仍是 chat，只能通过任务表反查。
     * 它的运行固定 bypass，允许在这里改权限只会让工具栏展示与真实行为不一致。
     */
    if (getAutomationTaskBySessionId(getDbContext(), sessionId)) {
      throw new Error(
        t("chat.session.error.automationCannotSetPermissionMode"),
      );
    }
    const next = permissionMode.trim();
    if (!next) throw new Error(t("chat.session.error.permissionModeEmpty"));
    if (next.length > 40) throw new Error(t("chat.session.error.permissionModeInvalid"));

    setSessionPermissionMode(getDbContext(), sessionId, next);
    const updated = getSession(getDbContext(), sessionId);
    return updated ? withEffectivePermissionMode(updated) : null;
  });

  /**
   * 改写会话级模型；下一轮运行生效，不影响正在跑的进程。
   *
   * null 表示恢复「跟随 Agent 默认模型」。与权限模式一样，工作流会话和
   * 自动化任务会话不允许在这里改：它们的模型应由运行配置固定，避免
   * 界面展示与真实行为不一致。
   */
  handle("session:setModel", ({ sessionId, model }) => {
    const session = getSession(getDbContext(), sessionId);
    if (!session) return null;
    if (session.source !== "chat") {
      throw new Error(t("chat.session.error.cannotSetModel"));
    }
    if (getAutomationTaskBySessionId(getDbContext(), sessionId)) {
      throw new Error(t("chat.session.error.automationCannotSetModel"));
    }

    setSessionModel(getDbContext(), sessionId, normalizeSessionModel(model));
    const updated = getSession(getDbContext(), sessionId);
    return updated ? withEffectivePermissionMode(updated) : null;
  });

  /**
   * 绑定 / 切换 / 解绑会话的项目（工作目录）。
   *
   * 目录变化后旧的 CLI 会话引用不可靠，清空引用开启新上下文；
   * 本地消息记录仍然保留，并在消息流里插入一条 system 分隔提示，
   * 告诉用户「以上为旧对话，不参与当前上下文」。
   */
  handle("session:setProject", async ({ sessionId, projectId }) => {
    const session = getSession(getDbContext(), sessionId);
    if (!session) return null;
    if (session.source !== "chat") {
      throw new Error(t("chat.session.error.cannotSwitchWorkspace"));
    }

    /*
     * 渲染层的 streaming 状态不是权威来源（刷新 / DevTools reload 后会丢）。
     * 运行中切换目录会改写 cwd 与 agentSessionId，而运行收尾又会把旧引用
     * 写回，导致「提示已重置上下文，实际没有」——必须在主进程拦住。
     */
    if (service.isRunning(sessionId)) {
      throw new Error(t("chat.session.error.runningCannotSwitchWorkspace"));
    }

    const project = projectId ? getProject(getDbContext(), projectId) : null;
    if (projectId && !project) throw new Error(t("chat.session.error.projectNotFound"));

    const nextProjectId = project?.id ?? null;
    const changed = (session.projectId ?? null) !== nextProjectId;
    const cwd = service.resolveCwd(
      project?.cwd,
      getSetting(getDbContext(), "defaultCwd"),
      homedir(),
    );
    const hadContext =
      Boolean(session.agentSessionId) || hasSessionMessages(getDbContext(), sessionId);

    /*
     * 旧会话的历史可能只存在于 CLI 侧。清空引用后就无法再回放，
     * 因此在改动 cwd 之前先把 CLI 历史导入本地，保证切换后旧对话仍可查看。
     */
    if (changed && session.agentSessionId && !hasSessionMessages(getDbContext(), sessionId)) {
      try {
        const withHistory = await service.getSessionWithHistory(sessionId);
        if (withHistory?.messages?.length) {
          // 导入前把 CLI 历史里的 base64 图片转成附件 ref
          const persisted = await Promise.all(
            withHistory.messages.map(async (message) => ({
              ...message,
              content: await externalizeImageEvents(sessionId, message.content),
            })),
          );
          importSessionMessages(getDbContext(), sessionId, persisted);
        }
      } catch (err) {
        console.warn("[session] 切换工作区前导入 CLI 历史失败：", err);
      }
    }

    // 只在确实换了目录、且会话已有上下文时才重置引用
    const resetAgentSession = changed && Boolean(session.agentSessionId);

    setSessionProject(getDbContext(), sessionId, nextProjectId, cwd, resetAgentSession);

    // 有旧对话才插入分隔提示；空会话直接换目录，不需要提醒
    let marker: Message | null = null;
    if (changed && hadContext) {
      marker = {
        id: randomUUID(),
        role: "system",
        content: [
          {
            type: "text",
            content: project
              ? t("chat.session.marker.switchedWorkspace", { name: project.name })
              : t("chat.session.marker.unboundWorkspace"),
          },
        ],
        timestamp: Date.now(),
      };
      saveSessionMessage(getDbContext(), sessionId, marker);
    }

    const updated = getSession(getDbContext(), sessionId);
    return updated ? { session: updated, marker } : null;
  });
}
