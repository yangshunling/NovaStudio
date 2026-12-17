/**
 * 用量明细的 Excel（.xlsx）生成器
 *
 * 只依赖浏览器 / Node 都有的 TextEncoder，不引第三方表格库：
 * - 手写最小 OOXML 包（Content Types / rels / workbook / worksheet / styles）；
 * - ZIP 用 STORED（不压缩）写入，CRC32 自行计算，Excel / WPS 均可直接打开；
 * - 样式集中在 styles.xml：深蓝表头、斑马纹、合计行、数字与金额格式。
 *
 * 返回 ArrayBuffer，调用方负责 Blob 与下载；因此本模块可在 Node 测试中直接运行。
 */

import type { UsageBucket } from "@shared/usage";
import {
  translate,
  type Locale,
  type TranslationKey,
} from "../../../shared/i18n/index.ts";
import { pad2, weekdayShort } from "../../../shared/time.ts";

interface UsageWorkbookMeta {
  /** 例如「近 30 天」 */
  rangeLabel: string;
  /** 当前筛选，例如「对话 · 张三 · Claude」；空串表示全部 */
  filters: string;
  generatedAt: number;
}

interface UsageWorkbookInput {
  buckets: readonly UsageBucket[];
  meta: UsageWorkbookMeta;
  /** 导出语言；默认 zh-CN 以保持既有测试兼容 */
  locale?: Locale;
}

const WORKBOOK_HEADER_KEYS: readonly TranslationKey[] = [
  "usage.table.time",
  "usage.workbook.weekday",
  "usage.series.cacheRead",
  "usage.series.input",
  "usage.series.cacheWrite",
  "usage.series.output",
  "usage.table.total",
  "usage.workbook.costUsd",
  "usage.workbook.turns",
  "usage.workbook.sessions",
];

/** 数据从第 4 行开始：1 标题、2 说明、3 表头 */
const FIRST_DATA_ROW = 4;

// ---------------------------------------------------------------------------
// ZIP（STORED）
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntry {
  name: string;
  data: Uint8Array;
}

function encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function dosStamp(now: Date): { time: number; date: number } {
  const time =
    (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date =
    ((Math.max(1980, now.getFullYear()) - 1980) << 9) |
    ((now.getMonth() + 1) << 5) |
    now.getDate();
  return { time, date };
}

/** 生成 STORED ZIP。Excel 对未压缩条目完全接受，避免为此引入压缩库。 */
function zip(entries: readonly ZipEntry[]): Uint8Array {
  const { time, date } = dosStamp(new Date());
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = encode(entry.name);
    const crc = crc32(entry.data);

    const local = new Uint8Array(30 + name.length + entry.data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 文件名
    lv.setUint16(8, 0, true); // STORED
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, entry.data.length, true);
    lv.setUint32(22, entry.data.length, true);
    lv.setUint16(26, name.length, true);
    lv.setUint16(28, 0, true);
    local.set(name, 30);
    local.set(entry.data, 30 + name.length);
    chunks.push(local);

    const cd = new Uint8Array(46 + name.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true); // made by 2.0 / MS-DOS
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, entry.data.length, true);
    cv.setUint32(24, entry.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cd.set(name, 46);
    central.push(cd);

    offset += local.length;
  }

  const centralStart = offset;
  for (const entry of central) {
    chunks.push(entry);
    offset += entry.length;
  }
  const centralSize = offset - centralStart;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, centralStart, true);
  ev.setUint16(20, 0, true);
  chunks.push(eocd);

  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const chunk of chunks) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  return out;
}

// ---------------------------------------------------------------------------
// XML
// ---------------------------------------------------------------------------

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function columnName(index: number): string {
  let n = index;
  let name = "";
  do {
    name = String.fromCharCode(65 + (n % 26)) + name;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return name;
}

function textCell(ref: string, style: number, value: string): string {
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(
    value,
  )}</t></is></c>`;
}

function numberCell(ref: string, style: number, value: number): string {
  const n = Number.isFinite(value) ? value : 0;
  return `<c r="${ref}" s="${style}"><v>${n}</v></c>`;
}

function rowXml(
  row: number,
  height: number,
  cells: readonly string[],
): string {
  return `<row r="${row}" ht="${height}" customHeight="1">${cells.join(
    "",
  )}</row>`;
}

function formatStamp(ts: number): string {
  const date = new Date(ts);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(
    date.getDate(),
  )} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/**
 * 导出表格的时间列与星期列。
 *
 * 页面上的桶标题是「日期 · 周X」（小时桶还带时段），Excel 里拆成两列
 * 便于筛选与排序：
 * - 日桶：YYYY-MM-DD ｜ 周X
 * - 小时桶：YYYY-MM-DD HH:00–HH:00 ｜ 周X
 * - 周桶：沿用桶标题的日期区间 ｜ —（区间没有单一星期）
 */
function bucketTimeCells(
  bucket: UsageBucket,
  locale: Locale,
): { time: string; weekday: string } {
  if (bucket.key.startsWith("w")) {
    return { time: bucket.title, weekday: "—" };
  }
  const date = new Date(bucket.start);
  const weekday = weekdayShort(bucket.start, locale);
  const day = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(
    date.getDate(),
  )}`;
  if (!bucket.key.includes("T")) return { time: day, weekday };
  const startHour = pad2(date.getHours());
  const endHour = pad2((date.getHours() + 1) % 24);
  return { time: `${day} ${startHour}:00–${endHour}:00`, weekday };
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

const WORKBOOK = (sheetName: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

const WORKBOOK_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

/**
 * 样式索引（与 cellXfs 顺序一一对应）：
 * 0 默认 / 1 表头 / 2 文本 / 3 整数 / 4 金额 /
 * 5 标题 / 6 说明 / 7 合计文本 / 8 合计整数 / 9 合计金额 /
 * 10 斑马文本 / 11 斑马整数 / 12 斑马金额
 */
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2">
<numFmt numFmtId="164" formatCode="#,##0"/>
<numFmt numFmtId="165" formatCode="&quot;$&quot;#,##0.00"/>
</numFmts>
<fonts count="5">
<font><sz val="11"/><color rgb="FF1F2937"/><name val="Microsoft YaHei UI"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Microsoft YaHei UI"/></font>
<font><b/><sz val="16"/><color rgb="FF0F2A44"/><name val="Microsoft YaHei UI"/></font>
<font><sz val="10"/><color rgb="FF6B7280"/><name val="Microsoft YaHei UI"/></font>
<font><b/><sz val="11"/><color rgb="FF0F2A44"/><name val="Microsoft YaHei UI"/></font>
</fonts>
<fills count="5">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF0F57B0"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF3F6FA"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF7"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FFD9E1EC"/></left><right style="thin"><color rgb="FFD9E1EC"/></right><top style="thin"><color rgb="FFD9E1EC"/></top><bottom style="thin"><color rgb="FFD9E1EC"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="13">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="4" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="164" fontId="4" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf numFmtId="165" fontId="4" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="164" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf numFmtId="165" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** 生成 xlsx 字节。纯函数：同样输入得到同样结构（时间戳只影响元信息与 ZIP 时间）。 */
export function buildUsageWorkbook(input: UsageWorkbookInput): ArrayBuffer {
  const { buckets, meta, locale = "zh-CN" } = input;
  const tr = (key: TranslationKey, params?: Record<string, string | number>) =>
    translate(locale, key, params);
  const sheetName = tr("usage.workbook.sheetName");
  const headers = WORKBOOK_HEADER_KEYS.map((key) => tr(key));
  const totals = buckets.reduce(
    (acc, bucket) => {
      acc.cacheRead += bucket.tokens.cacheRead;
      acc.input += bucket.tokens.input;
      acc.cacheWrite += bucket.tokens.cacheWrite;
      acc.output += bucket.tokens.output;
      acc.total += bucket.tokens.total;
      acc.costUsd += bucket.costUsd;
      acc.turns += bucket.turns;
      return acc;
    },
    {
      cacheRead: 0,
      input: 0,
      cacheWrite: 0,
      output: 0,
      total: 0,
      costUsd: 0,
      turns: 0,
    },
  );

  const headerRow = rowXml(
    3,
    24,
       headers.map((header, index) =>
      textCell(`${columnName(index)}3`, 1, header),
    ),
  );

  const dataRows = buckets.map((bucket, index) => {
    const row = FIRST_DATA_ROW + index;
    const zebra = index % 2 === 1;
    const textStyle = zebra ? 10 : 2;
    const intStyle = zebra ? 11 : 3;
    const moneyStyle = zebra ? 12 : 4;
    const { time, weekday } = bucketTimeCells(bucket, locale);
    return rowXml(row, 18, [
      textCell(`A${row}`, textStyle, time),
      textCell(`B${row}`, textStyle, weekday),
      numberCell(`C${row}`, intStyle, Math.round(bucket.tokens.cacheRead)),
      numberCell(`D${row}`, intStyle, Math.round(bucket.tokens.input)),
      numberCell(`E${row}`, intStyle, Math.round(bucket.tokens.cacheWrite)),
      numberCell(`F${row}`, intStyle, Math.round(bucket.tokens.output)),
      numberCell(`G${row}`, intStyle, Math.round(bucket.tokens.total)),
      numberCell(`H${row}`, moneyStyle, Math.round(bucket.costUsd * 10000) / 10000),
      numberCell(`I${row}`, intStyle, Math.round(bucket.turns)),
      numberCell(`J${row}`, intStyle, Math.round(bucket.sessions)),
    ]);
  });

  const totalRow = FIRST_DATA_ROW + buckets.length;
  const dataEndRow = FIRST_DATA_ROW + buckets.length - 1;
  const totalXml = rowXml(totalRow, 20, [
    textCell(`A${totalRow}`, 7, tr("usage.workbook.total")),
    textCell(`B${totalRow}`, 7, "—"),
    numberCell(`C${totalRow}`, 8, Math.round(totals.cacheRead)),
    numberCell(`D${totalRow}`, 8, Math.round(totals.input)),
    numberCell(`E${totalRow}`, 8, Math.round(totals.cacheWrite)),
    numberCell(`F${totalRow}`, 8, Math.round(totals.output)),
    numberCell(`G${totalRow}`, 8, Math.round(totals.total)),
    numberCell(`H${totalRow}`, 9, Math.round(totals.costUsd * 10000) / 10000),
    numberCell(`I${totalRow}`, 8, Math.round(totals.turns)),
    textCell(`J${totalRow}`, 7, "—"),
  ]);

  const title = rowXml(1, 30, [textCell("A1", 5, tr("usage.workbook.title"))]);
  const metaRow = rowXml(2, 18, [
    textCell(
      "A2",
      6,
      tr("usage.workbook.meta", {
        range: meta.rangeLabel,
        filters: meta.filters || tr("usage.workbook.all"),
        time: formatStamp(meta.generatedAt),
      }),
    ),
  ]);

  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetPr><tabColor rgb="FF0F57B0"/></sheetPr>
<dimension ref="A1:J${totalRow}"/>
<sheetViews><sheetView tabSelected="1" workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="18"/>
<cols>
<col min="1" max="1" width="24" customWidth="1"/>
<col min="2" max="2" width="10" customWidth="1"/>
<col min="3" max="7" width="12" customWidth="1"/>
<col min="8" max="8" width="14" customWidth="1"/>
<col min="9" max="10" width="10" customWidth="1"/>
</cols>
<sheetData>${title}${metaRow}${headerRow}${dataRows.join("")}${totalXml}</sheetData>
<autoFilter ref="A3:J${dataEndRow}"/>
<mergeCells count="2"><mergeCell ref="A1:J1"/><mergeCell ref="A2:J2"/></mergeCells>
</worksheet>`;

  const bytes = zip([
    { name: "[Content_Types].xml", data: encode(CONTENT_TYPES) },
    { name: "_rels/.rels", data: encode(ROOT_RELS) },
    { name: "xl/workbook.xml", data: encode(WORKBOOK(sheetName)) },
    { name: "xl/_rels/workbook.xml.rels", data: encode(WORKBOOK_RELS) },
    { name: "xl/styles.xml", data: encode(STYLES) },
    { name: "xl/worksheets/sheet1.xml", data: encode(sheet) },
  ]);
  /* zip() 返回精确长度的 Uint8Array；转成 ArrayBuffer 方便调用方直接构造 Blob */
  return bytes.buffer as ArrayBuffer;
}
