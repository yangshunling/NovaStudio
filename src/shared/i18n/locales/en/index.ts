import type { TranslationKey } from "../zh-CN/index.ts";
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

/** English dictionary. Keys are type-checked against zh-CN per module. */
export const en: Record<TranslationKey, string> = {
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
};
