import type { ToolCallMessagePartProps } from "@assistant-ui/react";
import type { ToolKind, ToolResultImage } from "@shared/types";
import { TOOL_TARGET_KEYS, readStringField } from "@shared/tool-input";
import { formatJson } from "../../../lib/utils";

export function readNovaToolMetadata(
  metadata: ToolCallMessagePartProps["providerMetadata"],
): { kind: ToolKind; target: string; lineStarts?: number[] } | null {
  const nova = metadata?.nova as
    | { kind?: ToolKind; target?: string; lineStarts?: number[] }
    | undefined;
  if (!nova) return null;
  return {
    kind: nova.kind ?? "other",
    target: nova.target ?? "",
    lineStarts: nova.lineStarts,
  };
}

export function readToolTarget(args: unknown): string {
  if (!args || typeof args !== "object") return "";
  return readStringField(
    args as Record<string, unknown>,
    TOOL_TARGET_KEYS,
  );
}

/** tool-call part 的 result.images 里携带的工具输出图片 */
export function readResultImages(images: unknown): ToolResultImage[] | undefined {
  if (!Array.isArray(images)) return undefined;
  const valid = images.filter(
    (image): image is ToolResultImage =>
      !!image &&
      typeof image === "object" &&
      typeof (image as { mediaType?: unknown }).mediaType === "string" &&
      (typeof (image as { data?: unknown }).data === "string" ||
        typeof (image as { ref?: unknown }).ref === "string"),
  );
  return valid.length > 0 ? valid : undefined;
}

export function stringifyToolResult(result: unknown): string {
  if (result == null) return "";
  if (typeof result === "string") return result;
  if (
    typeof result === "object" &&
    "output" in result &&
    typeof (result as { output?: unknown }).output === "string"
  ) {
    return (result as { output: string }).output;
  }
  return formatJson(result);
}
