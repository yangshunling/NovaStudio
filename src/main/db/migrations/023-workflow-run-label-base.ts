/**
 * 023-workflow-run-label-base：运行实例标识的基础部分
 *
 * 重跑时实例标识会追加「重跑 HH:mm」后缀；之前靠前端用正则从展示文案里
 * 剥后缀，改文案或加语言就会失效。这里把「追加后缀之前的标识」结构化落库：
 * label 仍是展示用文案，label_base 供重跑时作为基础标识复用。
 */

import type { Migration } from "./types";
import { ensureColumn } from "./helpers";

export const workflowRunLabelBaseMigration: Migration = {
  version: 23,
  name: "023-workflow-run-label-base",
  up(conn) {
    ensureColumn(conn, "workflow_runs", "label_base", "TEXT");
    // 历史数据：已有 label 的运行把当前 label 视为基础标识
    conn.exec(
      "UPDATE workflow_runs SET label_base = label WHERE label_base IS NULL AND label IS NOT NULL",
    );
  },
};
