import assert from "node:assert/strict";
import { test } from "node:test";
import { buildUpdate } from "../src/main/db/build-update.ts";

const COLUMNS = {
  employeeId: "employee_id",
  status: "status",
  error: "error",
};

test("只更新传入的字段，undefined 跳过", () => {
  const update = buildUpdate(
    { employeeId: "e1", status: undefined, error: null },
    COLUMNS,
  );
  assert.deepEqual(update, {
    set: "employee_id = ?, error = ?",
    values: ["e1", null],
  });
});

test("null 表示写入 NULL，不会被跳过", () => {
  const update = buildUpdate({ error: null }, COLUMNS);
  assert.deepEqual(update, { set: "error = ?", values: [null] });
});

test("没有可更新字段时返回 null", () => {
  assert.equal(buildUpdate({}, COLUMNS), null);
  assert.equal(buildUpdate({ unknown: "x" }, COLUMNS), null);
});
