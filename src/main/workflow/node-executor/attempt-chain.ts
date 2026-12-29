import { getProvider } from "../../agents/registry";
import type { PreparedAgentRun } from "../../agents/types";
import { createSession, deleteSession, setSessionConfigDir } from "../../db/repositories/sessions";
import type {
  DigitalEmployee,
  SessionOptions,
  WorkflowNode,
} from "../../../shared/types";
import { resolveEmployeeKnowledge } from "../../knowledge/runtime";
import { resolveMemorySection } from "../../memory/inject";
import { buildSystemPrompt } from "../prompts";
import { errorMessage } from "../../../shared/error";
import { t } from "../../i18n";
import { nodeRunOf } from "./attempt-helpers";
import type { ActiveRun, AttemptChain, NodeExecutorDeps } from "./types";

/**
 * 为一次执行尝试创建会话与员工运行时环境。
 *
 * 只在 attempt 开始时调用一次：人工要求修改复用同一会话与同一套配置，
 * 这样下一轮才能 --resume。员工配置使用运行开始时的快照，运行期间的
 * 编辑不会影响本次执行。
 */
export async function createAttemptChain(
  deps: NodeExecutorDeps,
  active: ActiveRun,
  node: WorkflowNode,
  employee: DigitalEmployee | null,
  attempt: number,
): Promise<AttemptChain> {
  const { ctx } = deps;
  const nodeRun = nodeRunOf(ctx, active, node.id);
  // 节点绑定的数字员工执行器优先（空则取 Agent 配置第一个），与聊天里的口径一致
  const agentId = employee?.agentId?.trim() || deps.resolveAgentId();
  const provider = getProvider(agentId);
  if (!provider) {
    throw new Error(t("workflows.runner.agentNotFound", { agentId }));
  }

  let runtimeConfig: Record<string, string> = {};
  try {
    runtimeConfig = provider.describeRuntimeConfig?.() ?? {};
  } catch (err) {
    runtimeConfig = {
      [t("workflows.runner.configReadFailed")]: errorMessage(err),
    };
  }

  const warnings: string[] = [];
  const capabilities = provider.manifest.capabilities;
  // 通用助手没有员工档案，也就没有可注入的技能 / MCP / 知识库
  const enabledSkills = employee?.skills.filter((skill) => skill.enabled) ?? [];
  const enabledMcp =
    employee?.mcpServers.filter((server) => server.enabled) ?? [];
  if (enabledSkills.length > 0 && !capabilities.skills) {
    warnings.push(
      t("workflows.runner.skillsUnsupported", {
        agentId,
        count: enabledSkills.length,
      }),
    );
  }
  if (enabledMcp.length > 0 && !capabilities.mcp) {
    warnings.push(
      t("workflows.runner.mcpUnsupported", {
        agentId,
        count: enabledMcp.length,
      }),
    );
  }

  // 知识库属于员工能力的一部分：解析成目录清单后写进系统提示词
  const knowledge = employee
    ? await resolveEmployeeKnowledge(employee.knowledgeBases)
    : { bases: [], promptSection: "", warnings: [] };
  warnings.push(...knowledge.warnings);

  const session = createSession(ctx,
    agentId,
    active.workspaceId,
    active.workspacePath,
    t("workflows.runner.sessionTitle", {
      workflow: active.workflow.name,
      node: node.name,
      attempt,
    }),
    null,
    "workflow",
    employee?.id ?? null,
  );
  active.sessions.add(session.id);

  const memorySection = await resolveMemorySection(
    session.id,
    employee?.id ?? null,
  );
  const systemPrompt = buildSystemPrompt(
    employee,
    knowledge.promptSection,
    memorySection,
  );

  const opts: SessionOptions = {};
  if (systemPrompt) opts.systemPrompt = systemPrompt;

  let prepared: PreparedAgentRun;
  try {
    /*
     * provider 按员工快照准备共享配置（Claude 直接同步常驻目录）。
     * 同一员工的并发同步由 employees/runtime 内部按员工串行排队。
     */
    prepared =
      (await provider.prepareRun?.({
        mode: "workflow",
        sessionId: session.id,
        cwd: active.workspacePath,
        ...(employee ? { employee } : {}),
        opts,
      })) ?? {};
  } catch (err) {
    // 准备失败：会话还没有任何消息，直接回收，避免留下隐形空会话。
    // 员工常驻目录是共享资产，不能在这里删除。
    active.sessions.delete(session.id);
    deleteSession(ctx, session.id);
    throw err;
  }

  /*
   * 会话的 CLI 文件定位依赖 config_dir：删除运行 / 历史回放都按它找。
   * 必须在启动进程前落库，否则运行结束后找不到本次的 JSONL。
   */
  setSessionConfigDir(ctx, session.id, prepared.configDir ?? null);

  warnings.push(...(prepared.warnings ?? []));
  for (const message of warnings) {
    deps.emitEvent(active.id, nodeRun.id, "log", {
      level: "warning",
      message,
      attempt,
    });
  }

  return {
    attempt,
    sessionId: session.id,
    prepared,
    warnings,
    agentLabel: t("workflows.runner.agentLabel", {
      name: provider.manifest.displayName,
      id: provider.manifest.id,
    }),
    runtimeConfig,
    systemPrompt,
    knowledge: knowledge.bases.map((base) => ({
      name: base.name,
      path: base.path,
      fileCount: base.fileCount,
    })),
  };
}
