/**
 * 022-employee-runtime：数字员工运行时定义
 *
 * 数字员工（子 Agent）的执行器 / 模型 / 推理档位挂在员工档案上：
 * - agent_id：执行器 id（NULL = 跟随默认，取 Agent 配置列表第一个）；
 * - model：模型覆盖（NULL = 跟随 Agent 默认模型）；
 * - reasoning_effort：推理档位（NULL = 不指定）。
 *
 * 团队上的 agent_id 保留不变：它配置的是主 Agent（协调者）的执行器。
 */

import type { Migration } from "./types";
import { ensureColumn } from "./helpers";

export const employeeRuntimeMigration: Migration = {
  version: 22,
  name: "022-employee-runtime",
  up(conn) {
    ensureColumn(conn, "digital_employees", "agent_id", "TEXT");
    ensureColumn(conn, "digital_employees", "model", "TEXT");
    ensureColumn(conn, "digital_employees", "reasoning_effort", "TEXT");
  },
};
