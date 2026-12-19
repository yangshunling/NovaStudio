import assert from "node:assert/strict";
import { test } from "node:test";
import { DICTIONARIES, LOCALES } from "../src/shared/i18n/locales/registry.ts";
import { translate } from "../src/shared/i18n/index.ts";
import type { TranslationKey } from "../src/shared/i18n/index.ts";

/**
 * 全量文案可渲染性校验。
 *
 * key 对齐 / 占位符一致性由 i18n-locales.test.ts 覆盖；这里对全部 key 做
 * 通用检查：非空、注入占位参数后不残留未解析模板。不再维护硬编码的新增 key 列表。
 */

const PLACEHOLDER_RE = /\{\{\s*(\w+)\s*\}\}/g;

function placeholderNames(value: string): string[] {
  return [...value.matchAll(PLACEHOLDER_RE)].map((match) => match[1]);
}

test("所有语言的文案 key 都是字符串", () => {
  for (const locale of LOCALES) {
    const dict = DICTIONARIES[locale];
    for (const [key, value] of Object.entries(dict)) {
      assert.equal(typeof value, "string", `${locale}.${key} must be a string`);
    }
  }
});

test("所有文案按占位参数渲染后不残留未解析模板", () => {
  for (const locale of LOCALES) {
    const dict = DICTIONARIES[locale];
    for (const [key, value] of Object.entries(dict)) {
      // 个别后缀类文案在各语言里允许为空串（例如 countSuffix）
      if (!value.trim()) continue;
      const names = [...new Set(placeholderNames(value))];
      const params = Object.fromEntries(names.map((name) => [name, "X"]));
      const rendered = translate(
        locale,
        key as TranslationKey,
        params,
      );
      assert.ok(rendered.trim().length > 0, `${locale}.${key} rendered empty`);
      assert.equal(
        /\{\{\s*\w+\s*\}\}/.test(rendered),
        false,
        `${locale}.${key} has unresolved placeholder: ${rendered}`,
      );
    }
  }
});
