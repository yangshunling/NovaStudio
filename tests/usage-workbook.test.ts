import assert from "node:assert/strict";
import { test } from "node:test";
import { buildUsageWorkbook } from "../src/renderer/components/usage/usageWorkbook.ts";
import type { UsageBucket } from "../src/shared/usage.ts";
import { weekdayShort } from "../src/shared/time.ts";

/** STORED ZIP 读取器：只服务这个测试，不引入解压依赖 */
function readZip(buffer: ArrayBuffer): Map<string, Uint8Array> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder();

  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  assert.ok(eocd >= 0, "缺少 ZIP 目录结束记录");

  const count = view.getUint16(eocd + 10, true);
  let cursor = view.getUint32(eocd + 16, true);
  const entries = new Map<string, Uint8Array>();

  for (let i = 0; i < count; i += 1) {
    assert.equal(view.getUint32(cursor, true), 0x02014b50, "目录项签名错误");
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(
      bytes.slice(cursor + 46, cursor + 46 + nameLength),
    );

    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const size = view.getUint32(localOffset + 22, true);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    entries.set(name, bytes.slice(dataStart, dataStart + size));

    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

const DAY_A = new Date(2026, 11, 14).getTime();
const DAY_B = new Date(2026, 11, 15).getTime();

const buckets: UsageBucket[] = [
  {
    key: "2026-12-14",
    label: "12/14",
    title: "12 月 14 日 · 周一",
    start: DAY_A,
    end: DAY_A + 24 * 60 * 60 * 1000,
    tokens: { cacheRead: 1200, input: 800, cacheWrite: 300, output: 500, total: 2800 },
    costUsd: 0.1234,
    turns: 4,
    sessions: 2,
    sources: { chat: 2800, workflow: 0, automation: 0, group: 0 },
  },
  {
    key: "2026-12-15",
    label: "12/15",
    title: "12 月 15 日 · 周二",
    start: DAY_B,
    end: DAY_B + 24 * 60 * 60 * 1000,
    tokens: { cacheRead: 0, input: 1500, cacheWrite: 0, output: 900, total: 2400 },
    costUsd: 1.5,
    turns: 3,
    sessions: 1,
    sources: { chat: 0, workflow: 2400, automation: 0, group: 0 },
  },
];

test("生成结构完整的 xlsx 包", () => {
  const buffer = buildUsageWorkbook({
    buckets,
    meta: {
      rangeLabel: "近 7 天",
      filters: "对话 · 张三",
      generatedAt: Date.UTC(2026, 11, 14, 9, 1),
    },
  });
  const entries = readZip(buffer);
  assert.deepEqual(
    [...entries.keys()].sort(),
    [
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/_rels/workbook.xml.rels",
      "xl/styles.xml",
      "xl/workbook.xml",
      "xl/worksheets/sheet1.xml",
    ].sort(),
  );

  const text = (name: string) =>
    new TextDecoder().decode(entries.get(name) ?? new Uint8Array());
  const sheet = text("xl/worksheets/sheet1.xml");
  assert.match(sheet, /Nova 用量统计/);
  assert.match(sheet, /缓存读取/);
  assert.match(sheet, /合计/);
  // 第一列时间、第二列星期
  assert.match(sheet, /<c r="A3"[^>]*><is><t xml:space="preserve">时间<\/t><\/is><\/c>/);
  assert.match(sheet, /<c r="B3"[^>]*><is><t xml:space="preserve">星期<\/t><\/is><\/c>/);
  assert.match(sheet, /<c r="A4"[^>]*><is><t xml:space="preserve">2026-12-14<\/t><\/is><\/c>/);
  assert.match(
    sheet,
    new RegExp(
      `<c r="B4"[^>]*><is><t xml:space="preserve">${weekdayShort(DAY_A, "zh-CN")}</t></is></c>`,
    ),
  );
  assert.match(
    sheet,
    new RegExp(
      `<c r="B5"[^>]*><is><t xml:space="preserve">${weekdayShort(DAY_B, "zh-CN")}</t></is></c>`,
    ),
  );
  assert.match(sheet, /<mergeCell ref="A1:J1"\/>/);
  assert.match(sheet, /<mergeCell ref="A2:J2"\/>/);
  assert.match(sheet, /<pane ySplit="3" topLeftCell="A4"/);
  assert.match(sheet, /<autoFilter ref="A3:J5"\/>/);
  assert.match(sheet, /<dimension ref="A1:J6"\/>/);

  // 合计行：1200 / 2300 / 300 / 1400 / 5200 / 1.6234 / 7
  assert.match(
    sheet,
    /<row r="6" ht="20" customHeight="1">.*?<v>5200<\/v>.*?<v>1\.6234<\/v>.*?<v>7<\/v>/s,
  );
  assert.doesNotMatch(sheet, /NaN|undefined/);

  const styles = text("xl/styles.xml");
  assert.match(styles, /formatCode="&quot;\$&quot;#,##0\.00"/);
  assert.match(styles, /<fgColor rgb="FF0F57B0"\/>/);
});

test("没有数据时仍生成只有表头与合计行的有效文件", () => {
  const buffer = buildUsageWorkbook({
    buckets: [],
    meta: { rangeLabel: "今日", filters: "", generatedAt: 0 },
  });
  const sheet = new TextDecoder().decode(
    readZip(buffer).get("xl/worksheets/sheet1.xml"),
  );
  assert.match(sheet, /<autoFilter ref="A3:J3"\/>/);
  assert.match(sheet, /<row r="4"/);
  assert.doesNotMatch(sheet, /NaN|undefined/);
});

test("小时桶与周桶的时间、星期列拆分正确", () => {
  const hourStart = new Date(2026, 11, 14, 9, 0, 0).getTime();
  const base = {
    tokens: { cacheRead: 0, input: 0, cacheWrite: 0, output: 0, total: 0 },
    costUsd: 0,
    turns: 0,
    sessions: 0,
    sources: { chat: 0, workflow: 0, automation: 0, group: 0 },
  };
  const hourBucket: UsageBucket = {
    ...base,
    key: "2026-12-14T09",
    label: "09:00",
    title: "12 月 14 日 · 周一 09:00–10:00",
    start: hourStart,
    end: hourStart + 60 * 60 * 1000,
  };
  const weekBucket: UsageBucket = {
    ...base,
    key: "w0",
    label: "12/14",
    title: "12/14 – 12/20",
    start: DAY_A,
    end: DAY_A + 7 * 24 * 60 * 60 * 1000,
  };
  const sheet = new TextDecoder().decode(
    readZip(
      buildUsageWorkbook({
        buckets: [hourBucket, weekBucket],
        meta: { rangeLabel: "近 30 天", filters: "", generatedAt: 0 },
      }),
    ).get("xl/worksheets/sheet1.xml"),
  );
  assert.match(
    sheet,
    /<c r="A4"[^>]*><is><t xml:space="preserve">2026-12-14 09:00–10:00<\/t><\/is><\/c>/,
  );
  assert.match(
    sheet,
    new RegExp(
      `<c r="B4"[^>]*><is><t xml:space="preserve">${weekdayShort(hourStart, "zh-CN")}</t></is></c>`,
    ),
  );
  assert.match(
    sheet,
    /<c r="A5"[^>]*><is><t xml:space="preserve">12\/14 – 12\/20<\/t><\/is><\/c>/,
  );
  assert.match(
    sheet,
    /<c r="B5"[^>]*><is><t xml:space="preserve">—<\/t><\/is><\/c>/,
  );
});
