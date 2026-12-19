import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { cn } from "../src/renderer/lib/cn.ts";

/**
 * cn() 合并规则测试：
 * 自定义字号 / 圆角 / 间距 token 必须被 tailwind-merge 正确识别，
 * 否则「字号类」会被误判成「颜色类」，把文字颜色类覆盖掉。
 */

test("自定义字号与文字颜色分组互不覆盖", () => {
  const result = cn("text-btn-primary-text text-body", "text-meta");
  // text-body 与 text-meta 同属字号组：后者生效；颜色类必须保留
  assert.match(result, /\btext-meta\b/);
  assert.doesNotMatch(result, /\btext-body\b/);
  assert.match(result, /\btext-btn-primary-text\b/);
});

test("rounded-input / rounded-btn 参与圆角冲突合并", () => {
  assert.equal(cn("rounded-btn rounded-input", "rounded-full"), "rounded-full");
  assert.equal(cn("rounded-lg", "rounded-btn"), "rounded-btn");
});

test("自定义尺寸 token 参与高度 / 内边距冲突合并", () => {
  assert.equal(cn("h-control px-card", "h-8 px-3"), "h-8 px-3");
  assert.equal(cn("size-control", "size-4"), "size-4");
});

test("styles/index.css 中新增的自定义字号 / 圆角 / 间距均已登记到 cn()", () => {
  const css = readFileSync("src/renderer/styles/index.css", "utf8");
  const themeBlock = css.match(/@theme inline \{([\s\S]*?)\n\}/)?.[1] ?? "";
  const collect = (prefix: string) =>
    [...themeBlock.matchAll(new RegExp(`--${prefix}-([a-z0-9-]+):`, "g"))].map(
      (m) => m[1],
    );

  for (const size of collect("text")) {
    // 每个字号 token 与颜色类合并时不应吞掉颜色
    const merged = cn(`text-${size}`, "text-error");
    assert.match(merged, new RegExp(`text-${size}`), `text-${size} 未保留`);
    assert.match(merged, /text-error/, `text-${size} 吞掉了 text-error`);
  }
  for (const radius of collect("radius")) {
    // 每个圆角 token 应能被 rounded-full 覆盖
    assert.equal(cn(`rounded-${radius}`, "rounded-full"), "rounded-full");
  }
  for (const spacing of collect("spacing")) {
    // 每个间距 / 尺寸 token 应能被数字刻度覆盖
    assert.equal(cn(`h-${spacing}`, "h-8"), "h-8");
  }
});
