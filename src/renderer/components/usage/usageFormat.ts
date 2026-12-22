/** 用量统计的展示格式：只做字符串，不参与口径计算 */

/** token 数：1,284 / 12.9K / 3.42M */
export function formatTokens(value: number): string {
  const n = Math.max(0, Math.round(value || 0));
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    return (m >= 10 ? m.toFixed(1) : m.toFixed(2)).replace(/\.?0+$/, "") + "M";
  }
  if (n >= 1_000) {
    const k = n / 1_000;
    return (k >= 100 ? Math.round(k).toString() : k.toFixed(1).replace(/\.0$/, "")) + "K";
  }
  return String(n);
}

export function formatInt(value: number, locale = "zh-CN"): string {
  return Math.round(value || 0).toLocaleString(locale);
}

export function formatMoney(value: number): string {
  const n = Math.max(0, value || 0);
  return "$" + (n >= 100 ? n.toFixed(0) : n.toFixed(2));
}

/** 输入 0.734 → 73.4% */
export function formatPct(value: number, digits = 1): string {
  return (value * 100).toFixed(digits) + "%";
}

/**
 * 多实体对比的身份色。
 *
 * 颜色跟实体 id 绑定，不跟名次走：同一员工 / 模型在筛选、排序变化后
 * 颜色保持不变。色值全部走皮肤 token，换肤时保持同样的对比强度。
 */
const USAGE_ENTITY_COLORS = [
  "var(--c-hue-sky)",
  "var(--c-hue-rose)",
  "var(--c-hue-moss)",
  "var(--c-hue-teal)",
  "var(--c-hue-amber)",
  "var(--c-accent)",
] as const;

/** 来源是封闭集合，直接固定颜色，语义比散列更稳定 */
const USAGE_SOURCE_COLORS: Record<string, string> = {
  chat: "var(--c-hue-sky)",
  workflow: "var(--c-hue-teal)",
  automation: "var(--c-hue-moss)",
  group: "var(--c-hue-amber)",
};

export type UsageColorKind = "source" | "employee" | "model" | "project";

/** 稳定散列：FNV-1a，输入相同永远得到同一槽位 */
function usageColorSlot(id: string): number {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % USAGE_ENTITY_COLORS.length;
}

/** 给一组实体分配颜色；同一张卡内避免撞色，撞了就顺延到下一个槽位 */
export function assignUsageColors(
  rows: ReadonlyArray<{ id: string }>,
  kind: UsageColorKind,
): string[] {
  if (kind === "source") {
    return rows.map(
      (row) => USAGE_SOURCE_COLORS[row.id] ?? USAGE_ENTITY_COLORS[0],
    );
  }
  const used = new Set<number>();
  return rows.map((row) => {
    let slot = usageColorSlot(row.id);
    let guard = 0;
    while (used.has(slot) && guard < USAGE_ENTITY_COLORS.length) {
      slot = (slot + 1) % USAGE_ENTITY_COLORS.length;
      guard += 1;
    }
    used.add(slot);
    return USAGE_ENTITY_COLORS[slot];
  });
}
