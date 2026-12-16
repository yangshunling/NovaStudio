import test from "node:test";
import assert from "node:assert/strict";
import { DICTIONARIES, LOCALE_META, LOCALES } from "../src/shared/i18n/locales/registry.ts";

const PLACEHOLDER_RE = /\{\{\s*(\w+)\s*\}\}/g;

function placeholders(value: string): string[] {
  return [...value.matchAll(PLACEHOLDER_RE)].map((m) => m[1]).sort();
}

test("every registered locale has a complete dictionary", () => {
  for (const locale of LOCALES) {
    const dict = DICTIONARIES[locale];
    assert.ok(dict, `missing dictionary for ${locale}`);
    for (const [key, value] of Object.entries(dict)) {
      assert.equal(typeof value, "string", `${locale}.${key} must be a string`);
    }
  }
});

test("every locale exposes the same keys as the source language", () => {
  const sourceKeys = Object.keys(DICTIONARIES[LOCALES[0]]).sort();
  for (const locale of LOCALES) {
    assert.deepEqual(
      Object.keys(DICTIONARIES[locale]).sort(),
      sourceKeys,
      `${locale} keys differ from source`,
    );
  }
});

test("every locale keeps interpolation placeholders in sync", () => {
  const source = DICTIONARIES[LOCALES[0]];
  for (const locale of LOCALES) {
    const dict = DICTIONARIES[locale];
    for (const key of Object.keys(source) as Array<keyof typeof source>) {
      const expected = placeholders(source[key]);
      if (expected.length === 0) continue;
      assert.deepEqual(
        placeholders(dict[key]),
        expected,
        `${locale}.${key} placeholder mismatch`,
      );
    }
  }
});

test("every locale label is unique", () => {
  const labels = LOCALE_META.map((item) => item.label);
  assert.equal(new Set(labels).size, labels.length);
});
