/**
 * 默认 Agent 执行器解析
 *
 * 所有「未单独指定执行器」的场景（数字员工子 Agent 运行、工作流节点、
 * Issues 执行人、员工运行时菜单）统一取这里：
 * - 设置里的 defaultAgent（Agent 配置页「默认 Agent」开关 / 通用设置下拉维护），
 *   仅在它是已注册 provider 时生效；
 * - 未设置或失效时回退 Agent 配置列表第一个（manifest.order 最小）。
 */

import { getDbContext } from "../db/default-context";
import { getSetting } from "../db/repositories/settings";
import { getProvider, listProviders } from "./registry";

export function defaultAgentId(): string {
  const configured = getSetting(getDbContext(), "defaultAgent")?.trim() ?? "";
  if (configured && getProvider(configured)) return configured;
  return listProviders()[0].manifest.id;
}
