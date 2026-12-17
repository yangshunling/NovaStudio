import assert from "node:assert/strict";
import { test } from "node:test";
import { DICTIONARIES, LOCALES } from "../src/shared/i18n/locales/registry.ts";
import { translate } from "../src/shared/i18n/index.ts";
import type { TranslationKey } from "../src/shared/i18n/index.ts";

/**
 * 近期新增文案 key 的回归校验。
 * 全量 key 对齐 / 占位符一致性由 i18n-locales.test.ts 覆盖，这里聚焦新增 key
 * 在所有语言中存在、非空且插值参数可用。
 */
const NEW_KEYS: ReadonlyArray<{
  key: TranslationKey;
  params: Record<string, string | number>;
}> = [
  {
    key: "workspaces.files.filterTruncated",
    params: { shown: 100, total: 250 },
  },
  { key: "chat.session.showMore", params: { count: 12 } },
  { key: "workflows.runView.loadEarlierMessages", params: {} },
];

test("新增文案 key 在所有语言中存在且非空", () => {
  for (const { key } of NEW_KEYS) {
    for (const locale of LOCALES) {
      const value = DICTIONARIES[locale][key];
      assert.equal(typeof value, "string", `${locale}.${key} must be a string`);
      assert.ok(value.trim().length > 0, `${locale}.${key} must not be empty`);
    }
  }
});

test("新增文案 key 的插值参数在各语言中生效", () => {
  for (const { key, params } of NEW_KEYS) {
    for (const locale of LOCALES) {
      const rendered = translate(locale, key, params);
      assert.ok(rendered.trim().length > 0, `${locale}.${key} rendered empty`);
      assert.equal(
        /\{\{\s*\w+\s*\}\}/.test(rendered),
        false,
        `${locale}.${key} has unresolved placeholder: ${rendered}`,
      );
      for (const [name, value] of Object.entries(params)) {
        assert.ok(
          rendered.includes(String(value)),
          `${locale}.${key} should include ${name}=${value}: ${rendered}`,
        );
      }
    }
  }
});
