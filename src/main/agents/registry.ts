/**
 * Agent provider 注册表
 *
 * 自动收集 agents/<id>/index.ts 导出的 provider —— 与皮肤注册表同一套约定。
 *
 * 新增一个 Agent 只需两步：
 * 1. 新建 src/main/agents/<id>/ 包，其 index.ts 导出 `provider`
 * 2. 需要展示排序就在自己的 manifest.ts 里给 order
 *
 * 本文件、engine、ipc、UI 与共享契约均无需改动。
 *
 * 目录约定（只有 index.ts 是必需的）：
 *   index.ts     导出 provider（唯一入口）
 *   manifest.ts  静态元数据；被 index.ts 引用
 *   parse.ts     该 Agent 的字节/协议解析
 *   sessions.ts  该 Agent 的会话存储读写
 *
 * 展示顺序由 manifest.order 决定，与目录名顺序无关。
 */

import type { AgentProvider } from "./types";
import { t } from "../i18n";

/**
 * Vite 静态收集：每个 provider 目录导出自己的 provider。
 *
 * 必须排除 agent-service：它是服务层目录（也带 index.ts），不是 provider；
 * 被 glob 进来会得到一个 undefined provider，还会与 service → registry 形成循环依赖。
 */
const modules = import.meta.glob<{ provider?: AgentProvider }>(
  ["./*/index.ts", "!./agent-service/index.ts"],
  { eager: true },
);

const PROVIDERS: readonly AgentProvider[] = Object.values(modules)
  .map((m) => m.provider)
  .filter((p): p is AgentProvider => Boolean(p?.manifest));

if (PROVIDERS.length === 0) {
  throw new Error(t("agents.error.noProviderLoaded"));
}

/** 全部 provider，按 manifest.order 升序 */
export function listProviders(): AgentProvider[] {
  return [...PROVIDERS].sort((a, b) => a.manifest.order - b.manifest.order);
}

/** 按 manifest.id 查找 */
export function getProvider(id: string): AgentProvider | undefined {
  return PROVIDERS.find((p) => p.manifest.id === id);
}
