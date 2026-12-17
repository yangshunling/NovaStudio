/**
 * 用量统计 IPC
 *
 * 账本写入在 Agent 运行收尾（agent-service）完成，本 handler 只做接线：
 * 聚合查询在 usage/summary，导出参数校验在 usage/export。
 */

import { getDbContext } from "../../db/default-context";
import { saveBinaryFile } from "../nativeUi";
import { handle } from "../register";
import { buildUsageFacets, buildUsageSummary } from "../../usage/summary";
import { parseUsageExportInput } from "../../usage/export";

export function registerUsageHandlers(): void {
  handle("usage:summary", (query) =>
    buildUsageSummary(getDbContext(), query),
  );
  handle("usage:facets", ({ range }) =>
    buildUsageFacets(getDbContext(), range),
  );
  handle("usage:export", ({ fileName, data }) => {
    const validated = parseUsageExportInput({ fileName, data });
    return saveBinaryFile(validated.data, validated.fileName, [
      { name: "Excel", extensions: ["xlsx"] },
    ]);
  });
}
