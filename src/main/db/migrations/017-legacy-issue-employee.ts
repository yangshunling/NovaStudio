/**
 * 017-legacy-issue-employee：历史 Issue 的通用助手执行人回填
 *
 * 旧版 automation_tasks 里 employee_id = NULL 表示「通用助手（Agent 全局配置）」，
 * Issues 改造后 NULL 表示「待指派」。已结束 / 执行中的历史 Issue 显然已经有执行人，
 * 若不回填，看板会把它们渲染成「重新指派」占位。
 *
 * - completed / failed / running：NULL 回填为通用助手保留值 general-assistant；
 * - pending：保留 NULL，符合新设计「创建后未指派、等待手动指派」的语义。
 */

import type { Migration } from "./types";

/** 与 shared/types/issue.ts 的 GENERAL_ASSISTANT_EMPLOYEE_ID 保持一致 */
const GENERAL_ASSISTANT_EMPLOYEE_ID = "general-assistant";

export const legacyIssueEmployeeMigration: Migration = {
  version: 17,
  name: "017-legacy-issue-employee",
  up(conn) {
    conn
      .prepare(
        "UPDATE issues SET employee_id = ? WHERE employee_id IS NULL AND status IN ('completed', 'failed', 'running')",
      )
      .run(GENERAL_ASSISTANT_EMPLOYEE_ID);
  },
};
