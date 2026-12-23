/**
 * 简体中文文案聚合入口（源语言）
 * 各功能模块的字典拆分在同一目录下的独立文件，按模块扩展；key 全局唯一。
 */
import { chat } from "./chat.ts";
import { workflows } from "./workflows.ts";
import { workspaces } from "./workspaces.ts";
import { todos } from "./todos.ts";
import { assets } from "./assets.ts";
import { agents } from "./agents.ts";
import { usage } from "./usage.ts";
import { shell } from "./shell.ts";
import { base } from "./base.ts";
import { memory } from "./memory.ts";
import { groups } from "./groups.ts";
import { org } from "./org.ts";

export const zhCN = {
  ...base,
  ...chat,
  ...workflows,
  ...workspaces,
  ...todos,
  ...assets,
  ...agents,
  ...usage,
  ...shell,
  ...memory,
  ...groups,
  ...org,
} as const;

export type TranslationKey = keyof typeof zhCN;
