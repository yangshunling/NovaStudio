import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DAY_MS,
  isSameDay,
  startOfDay,
  startOfWeek,
} from "../src/shared/time.ts";

const local = (
  year: number,
  month: number,
  day: number,
  hours = 0,
  minutes = 0,
  seconds = 0,
  ms = 0,
): number => new Date(year, month - 1, day, hours, minutes, seconds, ms).getTime();

test("startOfWeek 把周三映射到本周一本地 0 点", () => {
  const wednesday = local(2026, 12, 16, 15, 42, 13, 456);
  assert.equal(new Date(wednesday).getDay(), 3);
  assert.equal(startOfWeek(wednesday), local(2026, 12, 14));
  const monday = new Date(startOfWeek(wednesday));
  assert.equal(monday.getDay(), 1);
  assert.equal(monday.getHours(), 0);
  assert.equal(monday.getMinutes(), 0);
  assert.equal(monday.getSeconds(), 0);
  assert.equal(monday.getMilliseconds(), 0);
});

test("startOfWeek 把周日映射到上一个周一", () => {
  const sunday = local(2026, 12, 20, 23, 59, 59, 999);
  assert.equal(new Date(sunday).getDay(), 0);
  assert.equal(startOfWeek(sunday), local(2026, 12, 14));
});

test("startOfWeek 对周一返回当天 0 点（跨月 / 跨年同样正确）", () => {
  const mondayEarly = local(2026, 12, 14, 0, 0, 0, 0);
  const mondayLate = local(2026, 12, 14, 23, 59, 59, 999);
  assert.equal(startOfWeek(mondayEarly), local(2026, 12, 14));
  assert.equal(startOfWeek(mondayLate), local(2026, 12, 14));

  // 2027-01-03 是周日，其本周一落在上一年 2026-12-28
  const sundayNewYear = local(2027, 1, 3, 8, 0, 0, 0);
  assert.equal(new Date(sundayNewYear).getDay(), 0);
  assert.equal(startOfWeek(sundayNewYear), local(2026, 12, 28));
});

test("startOfDay 归零到本地当天 0 点且幂等", () => {
  const ts = local(2026, 12, 16, 18, 30, 45, 321);
  const day = startOfDay(ts);
  assert.equal(day, local(2026, 12, 16));
  assert.equal(startOfDay(day), day);
  assert.equal(new Date(ts).getDate(), new Date(day).getDate());
});

test("isSameDay 只在同一本地日期返回 true", () => {
  assert.equal(
    isSameDay(local(2026, 12, 16, 0, 0, 0, 0), local(2026, 12, 16, 23, 59, 59, 999)),
    true,
  );
  // 跨越本地午夜 1ms 即属于不同日期
  const endOfDay = local(2026, 12, 16, 23, 59, 59, 999);
  assert.equal(isSameDay(endOfDay, endOfDay + 1), false);
  assert.equal(isSameDay(endOfDay, endOfDay - DAY_MS), false);
  assert.equal(isSameDay(local(2026, 12, 16), local(2026, 12, 17)), false);
});
