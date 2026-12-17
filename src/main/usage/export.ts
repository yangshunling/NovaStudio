/**
 * 用量导出参数校验（与 Electron / 文件系统解耦，便于单测）
 */

export interface UsageExportInput {
  fileName: string;
  data: Uint8Array;
}

export interface ValidatedUsageExport {
  fileName: string;
  data: Uint8Array;
}

export function parseUsageExportInput(
  input: UsageExportInput,
): ValidatedUsageExport {
  if (!input || typeof input.fileName !== "string" || !input.fileName.trim()) {
    throw new Error("导出文件名不能为空");
  }
  if (!(input.data instanceof Uint8Array)) {
    throw new Error("导出数据格式无效");
  }
  return { fileName: input.fileName.trim(), data: input.data };
}
