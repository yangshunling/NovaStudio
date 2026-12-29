/**
 * Claude Code 聊天运行时
 *
 * 普通会话只使用一个 base home；团队群聊额外为每位成员准备各自 home，
 * 所有 home 共享同一份 CLI 会话 JSONL（projects/）：
 *
 *   <会话运行时根目录>/
 *     projects/                         ← 所有 home 共享的 CLI 会话 JSONL
 *     claude-home/                      ← 普通会话与通用助手使用（base 环境）
 *       projects  -> ../../projects     （junction）
 *       settings.json / .credentials.json
 *       skills / plugins / agents / commands / output-styles -> ~/.claude/*
 *       CLAUDE.md
 *       mcp.json
 *     employees/<employeeId>/claude-home/   ← 团队群聊成员使用
 *       projects  -> ../../projects     （junction）
 *       settings.json / .credentials.json
 *       skills    -> 员工资产 skills
 *       mcp.json
 *
 * 群聊换人时只切换 `CLAUDE_CONFIG_DIR`，对话始终落在同一个 projects 目录里，
 * 因此 `--resume` 能贯穿所有群成员，实现共享上下文。
 *
 * 目录布局与 CLI 参数全部收敛在本文件；宿主只传会话级路径，不感知 Claude 细节。
 */

import { existsSync } from "fs";
import { cp, mkdir } from "fs/promises";
import { join } from "path";
import type { DigitalEmployee, Session } from "../../../shared/types";
import { BASE_CHAT_NAME, GROUP_ASSISTANT_NAME } from "../chat-identity";
import { t } from "../../i18n";
import type { ChatRuntimeInput, ChatRuntimePaths, PreparedChatRun } from "../types";
import { claudeConfigDir, readClaudeMcpServers } from "./config";
import { claudeSupportsOption } from "./features";
import { writeJsonFile } from "../../utils/fs";
import { assertId } from "../../utils/ids";
import { copySessionFileToProjects } from "./sessions";
import { resolveEmployeeKnowledge } from "../../knowledge/runtime";
import { resolveMemorySection } from "../../memory/inject";
import { resolveGroupSection } from "../../groups/context";
import {
  composeEmployeeChatPrompt,
  createDirLink,
  ensureEmployeeRuntimeLayout,
  isLinkTo,
  projectEmployeeAssets,
  removePath,
  syncClaudeBaseFiles,
} from "../../employees/runtime";

/** base 环境需要镜像的全局目录；员工环境不镜像这些，保持隔离 */
const GLOBAL_DIRS = [
  "skills",
  "plugins",
  "agents",
  "commands",
  "output-styles",
] as const;

/** 普通会话与通用助手使用的 base home */
function sessionBaseHome(paths: ChatRuntimePaths): string {
  return join(paths.root, "claude-home");
}

/** 团队群聊成员使用的员工 home */
function sessionEmployeeHome(
  paths: ChatRuntimePaths,
  employeeId: string,
): string {
  assertId(employeeId, t("agents.runtime.employeeLabel"));
  return join(paths.root, "employees", employeeId, "claude-home");
}

/**
 * 确保某个目录是指向目标的链接。
 *
 * projects 是会话共享的命脉，创建失败时必须让发送直接失败，
 * 而不是悄悄退化成各自独立的对话。
 */
async function ensureDirLink(
  target: string,
  path: string,
  warnings: string[],
  label: string,
  fatal = false,
): Promise<void> {
  if (await isLinkTo(path, target)) return;
  await removePath(path);
  if (await createDirLink(target, path)) return;
  if (fatal) throw new Error(t("agents.runtime.linkCreateFailed", { label }));
  warnings.push(
      t("agents.runtime.linkCreateFailedWarning", { label }),
    );
}

/**
 * 创建会话的共享目录，并把旧会话的 JSONL 迁移进来。
 *
 * 老会话的 configDir 可能是 ~/.claude，也可能是旧的员工 runtime；
 * 只迁移一次，目标已存在时不会覆盖新产生的对话。
 */
async function ensureSessionRuntime(
  session: Session,
  projectsDir: string,
): Promise<void> {
  await mkdir(projectsDir, { recursive: true });

  if (session.agentSessionId) {
    const copied = await copySessionFileToProjects(
      session.agentSessionId,
      session.cwd,
      session.configDir ?? null,
      projectsDir,
    );
    if (!copied) {
      console.warn(
        `[session] 未找到旧会话文件，将开启新的 CLI 上下文：${session.id}`,
      );
    }
  }
}

/** base home：等同全局 Claude 环境 */
async function ensureBaseHome(
  paths: ChatRuntimePaths,
): Promise<{ home: string; warnings: string[] }> {
  const home = sessionBaseHome(paths);
  const warnings: string[] = [];

  await mkdir(home, { recursive: true });
  await ensureDirLink(
    paths.projectsDir,
    join(home, "projects"),
    warnings,
    t("agents.runtime.sessionProjects"),
    true,
  );
  await syncClaudeBaseFiles(home, warnings);

  for (const name of GLOBAL_DIRS) {
    const source = join(claudeConfigDir(), name);
    if (!existsSync(source)) continue;
    await ensureDirLink(
      source,
      join(home, name),
      warnings,
      t("agents.runtime.globalDir", { name }),
    );
  }

  const claudeMd = join(claudeConfigDir(), "CLAUDE.md");
  if (existsSync(claudeMd)) {
    await cp(claudeMd, join(home, "CLAUDE.md"), { force: true });
  }

  // 全局 MCP 写入 base home；base 轮次不传 --strict-mcp-config，
  // 项目级 .mcp.json 仍然会正常加载
  await writeJsonFile(join(home, "mcp.json"), {
    mcpServers: readClaudeMcpServers(),
  });

  return { home, warnings };
}

/** 员工 home：只叠加员工技能 / MCP，保持隔离 */
async function ensureEmployeeHome(
  employee: DigitalEmployee,
  paths: ChatRuntimePaths,
): Promise<{ home: string; warnings: string[] }> {
  const home = sessionEmployeeHome(paths, employee.id);
  const warnings: string[] = [];

  // 顺手清掉旧版留下的 employee/<id> 资产目录（幂等）
  await ensureEmployeeRuntimeLayout(employee.id);

  await mkdir(home, { recursive: true });
  await ensureDirLink(
    paths.projectsDir,
    join(home, "projects"),
    warnings,
    t("agents.runtime.sessionProjects"),
    true,
  );
  await syncClaudeBaseFiles(home, warnings);

  /*
   * 技能与 MCP 直接按数据库里的定义投影到本会话的 home。
   * 不再经过共享的「员工资产目录」：每个会话有自己的技能链接与 mcp.json，
   * 互相之间不共享可变文件。
   */
  const projection = await projectEmployeeAssets(employee, {
    home,
    mcpConfigPath: join(home, "mcp.json"),
  });
  warnings.push(...projection.warnings);

  return { home, warnings };
}

/**
 * 通用助手的系统提示词（普通会话）。
 *
 * 团队群聊里默认回答者以成员身份在场：名称 Claude，岗位通用助手，
 * 使用下方 GROUP_COORDINATOR_PROMPT；多成员协作约定由 `resolveGroupSection` 追加。
 */
const BASE_CHAT_PROMPT = [
  `你是「${BASE_CHAT_NAME}」，使用本机 Claude Code 的全局配置回答。`,
  `当用户问「你是谁」时，以「${BASE_CHAT_NAME}」自称；只有被明确询问底层模型或运行平台时，才说明由 Claude Code 驱动。`,
].join("");

/** 团队群聊协调者的系统提示词 */
const GROUP_COORDINATOR_PROMPT = [
  `你是「${GROUP_ASSISTANT_NAME}」，在团队群聊中担任通用助手（协调者），使用本机 Claude Code 的全局配置回答。`,
  `当用户问「你是谁」时，以「${GROUP_ASSISTANT_NAME}」自称，岗位是通用助手；只有被明确询问底层模型或运行平台时，才说明由 Claude Code 驱动。`,
].join("");

/** 一次聊天运行：准备会话 home 与 CLI 参数 */
export async function prepareClaudeChatRun(
  input: ChatRuntimeInput,
): Promise<PreparedChatRun> {
  const { session, employee, paths } = input;
  const purpose = input.purpose ?? "send";

  /*
   * `--system-prompt-snapshot off`（群聊换人时重新渲染系统提示词，不复用首轮快照）
   * 是较新 CLI 才有的开关：旧版会报 unknown option 直接退出。先探测再决定是否传；
   * 不支持时省掉该开关，换人后提示词快照可能沿用首轮——可接受的降级。
   */
  const snapshotArgs = (await claudeSupportsOption([
    "--system-prompt-snapshot",
    "off",
  ]))
    ? ["--system-prompt-snapshot", "off"]
    : [];

  await ensureSessionRuntime(session, paths.projectsDir);
  // 群聊：当前成员名单与协作约定（非群会话为空串）；
  // 通用助手用协调者规则，数字员工用成员规则
  const groupSection =
    purpose === "warmup"
      ? ""
      : resolveGroupSection(
          session,
          employee ? "member" : "coordinator",
          employee?.name,
        );

  if (!employee) {
    const { home, warnings } = await ensureBaseHome(paths);
    const memorySection =
      purpose === "warmup"
        ? ""
        : await resolveMemorySection(session.id, null);
    return {
      configDir: home,
      env: { CLAUDE_CONFIG_DIR: home },
      extraArgs: [
        "--mcp-config",
        join(home, "mcp.json"),
        ...snapshotArgs,
      ],
      systemPrompt: [
        groupSection ? GROUP_COORDINATOR_PROMPT : BASE_CHAT_PROMPT,
        groupSection,
        memorySection,
      ]
        .filter((part) => part && part.trim())
        .join("\n\n"),
      warnings,
    };
  }

  // 员工 home 仅团队群聊使用；每次发送都完整准备（知识库 + 记忆 + 群上下文）
  const { home, warnings } = await ensureEmployeeHome(employee, paths);
  const knowledge = await resolveEmployeeKnowledge(employee.knowledgeBases);
  const memorySection = await resolveMemorySection(session.id, employee.id);
  return {
    configDir: home,
    env: { CLAUDE_CONFIG_DIR: home },
    extraArgs: [
      "--mcp-config",
      join(home, "mcp.json"),
      "--strict-mcp-config",
      ...snapshotArgs,
    ],
    systemPrompt: composeEmployeeChatPrompt(
      employee,
      [groupSection, knowledge.promptSection]
        .filter((part) => part && part.trim())
        .join("\n\n"),
      memorySection,
    ),
    warnings: [...warnings, ...knowledge.warnings],
  };
}
