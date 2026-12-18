/**
 * 005-group-runtime-defaults：统一团队群的运行约束
 *
 * 团队群不选择模型、固定使用最高权限：
 * - model 置空（跟随 Claude 默认，后续由员工自身绑定模型）；
 * - permission_mode 固定为 bypassPermissions。
 * 工作区由新建 / 群设置必选绑定，迁移不再清空 project_id。
 */

import type { Migration } from "./types";

export const groupRuntimeDefaultsMigration: Migration = {
  version: 5,
  name: "005-group-runtime-defaults",
  up(conn) {
    conn.exec(`
      UPDATE sessions
      SET model = NULL,
          permission_mode = 'bypassPermissions'
      WHERE source = 'group';
    `);
  },
};
