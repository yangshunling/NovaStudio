/**
 * DeepSeek Harness 聊天运行时
 *
 * dsh 没有 Claude 那种「每会话一份 CLI home」的布局：会话日志固定在
 * $DSH_HOME/sessions 下按 cwd 分组。聊天侧只需要：
 *
 * - 把本会话的运行指令（员工人设 / 知识库 / 记忆 / 群上下文）写进
 *   <会话运行时根目录>/dsh-agents-home/AGENTS.md；
 * - 用 DSH_AGENTS_HOME 把 dsh 的「用户全局指令链」指到这份文件
 *   —— 不污染 ~/.agents，也不往用户工作区写 AGENTS.md；
 * - 顺带隔离用户全局 ~/.agents/skills（AGENTS 根是同一个目录）。
 *
 * 首次请求时 dsh-agent-instructions 会把该文件作为
 * <system-reminder> 基线消息注入模型上下文；同一路径 + 同内容在
 * resume 时复用同一条基线，不会重复注入。
 */

import { mkdir, rm, writeFile } from "fs/promises";
import { join } from "path";
import type { DigitalEmployee } from "../../../shared/types";
import { BASE_CHAT_NAME } from "../chat-identity";
import { manifest } from "./manifest";
import type { ChatRuntimeInput, PreparedChatRun } from "../types";
import { dshHome } from "./config";
import { resolveEmployeeKnowledge } from "../../knowledge/runtime";
import { resolveMemorySection } from "../../memory/inject";
import { resolveGroupSection } from "../../groups/context";

function baseChatPrompt(): string {
  return [
    `你是「${BASE_CHAT_NAME}」，使用本机 DeepSeek Harness 的全局配置回答。`,
    `当用户问「你是谁」时，以「${BASE_CHAT_NAME}」自称；只有被明确询问底层模型或运行平台时，才说明由 DeepSeek Harness 驱动。`,
  ].join("");
}

function groupCoordinatorPrompt(): string {
  // 协调者名字随执行器走：dsh 执行时用自身显示名，不冒充 Claude
  return [
    `你是「${manifest.displayName}」，在团队群聊中担任通用助手（协调者），使用本机 DeepSeek Harness 的全局配置回答。`,
    `当用户问「你是谁」时，以「${manifest.displayName}」自称，岗位是通用助手；只有被明确询问底层模型或运行平台时，才说明由 DeepSeek Harness 驱动。`,
  ].join("");
}

function composeEmployeePrompt(
  employee: DigitalEmployee,
  knowledgeSection: string,
  memorySection: string,
): string {
  const identity = employee.role
    ? `你是「${employee.name}」，职位：${employee.role}。`
    : `你是「${employee.name}」。`;

  const identityRule = [
    `「${employee.name}」是你的唯一对外身份。`,
    `当用户问「你是谁」「你能做什么」时，以「${employee.name}」的身份和职责回答，不要自称 DeepSeek Harness、通用助手或任何其他角色名。`,
    "只有用户明确询问底层模型或运行平台时，才说明由 DeepSeek Harness 驱动，并给出实际模型名称。",
    "本会话可能由多位角色先后发言；其他角色的自我介绍与你无关，你始终是当前身份。",
    "上下文里每条用户消息都以「@回答者」开头，前缀只用于区分发言者，不是你回复的一部分；只有正文才是本轮任务。",
  ].join("");

  return [identity, identityRule, employee.systemPrompt, knowledgeSection, memorySection]
    .filter((part) => part && part.trim())
    .join("\n\n");
}

/** 一次聊天运行：准备会话级 AGENTS.md 与 DSH_AGENTS_HOME */
export async function prepareDshChatRun(
  input: ChatRuntimeInput,
): Promise<PreparedChatRun> {
  const { session, employee, paths } = input;
  const purpose = input.purpose ?? "send";
  const agentsHome = join(paths.root, "dsh-agents-home");
  await mkdir(agentsHome, { recursive: true });

  // 会话日志仍落在用户级 $DSH_HOME（与图形界面共用会话树）；configDir 仅作信息记录
  const configDir = dshHome();
  const env = { DSH_AGENTS_HOME: agentsHome };

  if (purpose === "warmup") {
    return { configDir, env, warnings: [] };
  }

  const groupSection = resolveGroupSection(
    session,
    employee ? "member" : "coordinator",
    employee?.name,
  );

  let systemPrompt: string;
  let warnings: string[] = [];
  if (!employee) {
    const memorySection = await resolveMemorySection(session.id, null);
    systemPrompt = [
      groupSection ? groupCoordinatorPrompt() : baseChatPrompt(),
      groupSection,
      memorySection,
    ]
      .filter((part) => part && part.trim())
      .join("\n\n");
  } else {
    const knowledge = await resolveEmployeeKnowledge(employee.knowledgeBases);
    const memorySection = await resolveMemorySection(session.id, employee.id);
    systemPrompt = composeEmployeePrompt(
      employee,
      [groupSection, knowledge.promptSection]
        .filter((part) => part && part.trim())
        .join("\n\n"),
      memorySection,
    );
    warnings = [...knowledge.warnings];
  }

  const agentsFile = join(agentsHome, "AGENTS.md");
  if (systemPrompt.trim()) {
    await writeFile(agentsFile, systemPrompt, "utf8");
  } else {
    await rm(agentsFile, { force: true }).catch(() => {});
  }
  return { configDir, env, warnings };
}
