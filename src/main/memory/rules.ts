/**
 * 记忆写入规则（纯函数）
 *
 * 手动写入与后续自动抽取共用：
 * - 内容规范化 / 长度校验；
 * - 敏感信息过滤（密钥 / 密码等不入库）；
 * - 分类与重要度规整；
 * - 归一化内容哈希（active 唯一索引去重）。
 */

import { createHash } from "crypto";
import {
  MEMORY_CONTENT_MAX_LENGTH,
  MEMORY_KINDS_BY_SCOPE,
  type MemoryScope,
} from "../../shared/memory";
import type { MemoryDraft, MemoryKind } from "../../shared/types";

export type MemoryValidationError =
  | "contentEmpty"
  | "contentTooLong"
  | "sensitive";

export type MemoryDraftResult =
  | { ok: true; draft: MemoryDraft; contentHash: string }
  | { ok: false; reason: MemoryValidationError; max?: number };

/** 常见密钥 / 凭证形态；命中即拒绝写入记忆 */
const SENSITIVE_PATTERNS: readonly RegExp[] = [
  /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})\b/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bBearer\s+[A-Za-z0-9._-]{20,}/i,
  /\b(?:api[_-]?key|access[_-]?token|auth[_-]?token|secret|password|passwd|pwd)\s*[:=：]\s*\S{4,}/i,
  /(?:密码|密钥|令牌|口令)\s*(?:是|为|[:：])\s*\S{4,}/,
];

export function containsSensitiveInfo(content: string): boolean {
  return SENSITIVE_PATTERNS.some((pattern) => pattern.test(content));
}

/** 按 Unicode 码点计数，避免 emoji 等被算成两个字符 */
export function memoryContentLength(content: string): number {
  return Array.from(content).length;
}

export function normalizeMemoryContent(raw: string): string {
  return (raw ?? "").replace(/\r\n/g, "\n").trim();
}

/**
 * 归一化内容哈希：去空白、转小写、去首尾标点后取 SHA-256。
 * 纯宿主规则，不依赖模型。
 */
export function hashMemoryContent(content: string): string {
  const normalized = content
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(
      /^[。.,，;；:：!！?？"'“”‘’、()（）[\]【】]+|[。.,，;；:：!！?？"'“”‘’、()（）[\]【】]+$/g,
      "",
    );
  return createHash("sha256").update(normalized).digest("hex");
}

function normalizeKind(kind: unknown, scope: MemoryScope): MemoryKind {
  const allowed = MEMORY_KINDS_BY_SCOPE[scope.kind];
  if (
    typeof kind === "string" &&
    (allowed as readonly string[]).includes(kind)
  ) {
    return kind as MemoryKind;
  }
  return "other";
}

function normalizeImportance(value: unknown): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return 3;
  return Math.min(5, Math.max(1, Math.round(num)));
}

/** 校验并规整一条记忆草稿；v1 只接受全局作用域 */
export function validateMemoryDraft(
  scope: MemoryScope,
  draft: Partial<MemoryDraft> | null | undefined,
): MemoryDraftResult {
  const content = normalizeMemoryContent(String(draft?.content ?? ""));
  if (!content) return { ok: false, reason: "contentEmpty" };

  const length = memoryContentLength(content);
  if (length > MEMORY_CONTENT_MAX_LENGTH) {
    return {
      ok: false,
      reason: "contentTooLong",
      max: MEMORY_CONTENT_MAX_LENGTH,
    };
  }
  if (containsSensitiveInfo(content)) {
    return { ok: false, reason: "sensitive" };
  }

  const normalized: MemoryDraft = {
    kind: normalizeKind(draft?.kind, scope),
    content,
    importance: normalizeImportance(draft?.importance),
    pinned: Boolean(draft?.pinned),
  };
  return {
    ok: true,
    draft: normalized,
    contentHash: hashMemoryContent(content),
  };
}
