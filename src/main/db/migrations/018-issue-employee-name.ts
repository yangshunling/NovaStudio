/**
 * 018-issue-employee-name：Issue 增加执行人姓名快照
 *
 * 数字员工可能被删除或改名，而 Issue 只存 employee_id 时，卡片与详情需要
 * 实时查员工表才能展示执行人，员工删除后历史记录就丢失执行人信息。
 * 这里补一列最小姓名快照，与 workflow_runs.employee_name 的做法保持一致：
 * - 快照只用于展示兜底，不参与调度与身份判断；
 * - 通用助手使用保留值渲染（多语言文案），不写快照；
 * - 历史数据按当前员工表回填，员工已删除的无法恢复，保持 NULL。
 */

import type { Migration } from "./types";
import { ensureColumn } from "./helpers";

/** 与 shared/types/issue.ts 的 GENERAL_ASSISTANT_EMPLOYEE_ID 保持一致 */
const GENERAL_ASSISTANT_EMPLOYEE_ID = "general-assistant";

export const issueEmployeeNameMigration: Migration = {
  version: 18,
  name: "018-issue-employee-name",
  up(conn) {
    ensureColumn(conn, "issues", "employee_name", "TEXT");
    conn
      .prepare(
        `UPDATE issues
         SET employee_name = (
           SELECT name FROM digital_employees WHERE id = issues.employee_id
         )
         WHERE employee_name IS NULL
           AND employee_id IS NOT NULL
           AND employee_id <> ?`,
      )
      .run(GENERAL_ASSISTANT_EMPLOYEE_ID);
  },
};
