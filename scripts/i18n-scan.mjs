#!/usr/bin/env node
/**
 * 国际化静态文案扫描（阶段 1）
 *
 * 用 TypeScript Compiler API 遍历 src 下所有 .ts/.tsx 的 AST，收集含中文的
 * 字符串字面量、模板字符串、JSX 文本，按类别打标并去重，输出：
 *   - docs/app-i18n/inventory.json  机器可读全量清单
 *   - docs/app-i18n/inventory.md    按模块 / 类别汇总的人读报告
 *
 * 注意：docs/i18n/ 放的是 README 的多语言翻译，与客户端国际化无关，两者不要混放。
 *
 * 用法：
 *   node scripts/i18n-scan.mjs            # 扫描并写文件
 *   node scripts/i18n-scan.mjs --check    # 只做统计不写文件
 */

import { readdirSync, readFileSync, statSync, mkdirSync, writeFileSync } from "node:fs";
import { join, relative, sep, dirname } from "node:path";
import ts from "typescript";

const ROOT = process.cwd();
const SRC = join(ROOT, "src");
const OUT_DIR = join(ROOT, "docs", "app-i18n");
const CHECK_ONLY = process.argv.includes("--check");

const CJK_RE = /[㐀-鿿豈-﫿]/;
/** 中文标点（不含全角数字/字母）：UI 文案通常同时包含 */
const CJK_PUNCT_RE = /[　-〿！-｠]/;

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(full));
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

function hasCjk(text) {
  return CJK_RE.test(text) || CJK_PUNCT_RE.test(text);
}

/** 把模板表达式文本还原成 {{param}} 形式 */
function templateText(node, sf, source) {
  const head = node.head.text;
  let out = head;
  const params = [];
  node.templateSpans.forEach((span, i) => {
    const start = span.expression.getStart(sf);
    const end = span.expression.getEnd();
    const expr = source.slice(start, end).replace(/\s+/g, " ");
    params.push(expr);
    out += `{{p${i}:${expr}}}` + span.literal.text;
  });
  return { text: out, params };
}

function normalizeText(text) {
  return text.replace(/\s+/g, " ").trim();
}

/** 由路径推导模块归属（src/renderer/components/<area>/X.tsx → renderer/<area>） */
function moduleOf(relPath) {
  const parts = relPath.replace(/^src[\\/]/, "").split(/[\\/]/);
  if (parts[0] === "renderer" && parts[1] === "components" && parts.length > 3) {
    return `renderer/${parts[2]}`;
  }
  if (parts[0] === "renderer" && parts[1] === "stores") return "renderer/stores";
  if (parts[0] === "renderer" && parts.length > 1) return `renderer/${parts[1]}`;
  if (parts[0] === "main" && parts.length > 2) return `main/${parts[1]}`;
  if (parts[0] === "shared" && parts[1] === "contracts") return "shared/contracts";
  if (parts[0] === "shared") return "shared";
  if (parts[0] === "preload") return "preload";
  return parts.slice(0, 2).join("/");
}

const SCRIPT_KIND = (file) => (file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

const GENERIC_KEYWORDS = new Set([
  "Error", "String", "Number", "Boolean", "Object", "Array", "JSON", "Math", "Date",
  "Promise", "Map", "Set", "WeakMap", "RegExp", "Intl", "Reflect", "Symbol",
  "console", "log", "warn", "error", "info", "debug", "trace",
]);

/**
 * 根据祖先链给节点分类。
 * 返回 { category, context }。
 */
function classify(node, ancestors, relPath, text) {
  const file = relPath.replace(/^src[\\/]/, "").split(/[\\/]/).join("/");
  const top = ancestors[0];

  // 找最近的函数/组件/变量名
  let context = "";
  for (let i = ancestors.length - 1; i >= 0; i--) {
    const a = ancestors[i];
    if (
      (ts.isFunctionDeclaration(a) || ts.isMethodDeclaration(a)) &&
      a.name &&
      ts.isIdentifier(a.name)
    ) {
      context = a.name.text;
      break;
    }
    if (ts.isArrowFunction(a) || ts.isFunctionExpression(a)) {
      const parent = ancestors[i - 1];
      if (parent) {
        if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) {
          context = parent.name.text;
          break;
        }
        if (ts.isPropertyAssignment(parent) && ts.isIdentifier(parent.name)) {
          context = parent.name.text;
          break;
        }
      }
    }
    if (ts.isVariableDeclaration(a) && ts.isIdentifier(a.name)) {
      context = a.name.text;
      break;
    }
    if (ts.isClassDeclaration(a) && a.name) {
      context = a.name.text;
      break;
    }
  }

  // 内容型资产（提示词 / 内置人设 / 标题生成提示），第一版不翻译
  if (
    /(^|\/)(workflow\/prompts|session-title)\.ts$/.test(file) ||
    (/^main\//.test(file) && /prompt|instruction/i.test(context))
  ) {
    return { category: "content", context };
  }

  // 判断是否在 console / logger 调用参数里
  for (let i = ancestors.length - 1; i >= 2; i--) {
    const call = ancestors[i];
    if (ts.isCallExpression(call) && ts.isPropertyAccessExpression(call.expression)) {
      const obj = call.expression.expression.getText();
      const method = call.expression.name.text;
      if ((obj === "console" || /log/i.test(obj)) && /^(log|warn|error|info|debug|trace)$/.test(method)) {
        return { category: "log", context: `${obj}.${method}` };
      }
    }
  }

  // throw new Error("...") / 错误构造
  for (let i = ancestors.length - 1; i >= 0; i--) {
    const a = ancestors[i];
    if (ts.isNewExpression(a)) {
      const name = a.expression.getText();
      if (name === "Error" || name.endsWith("Error")) {
        return { category: "error", context };
      }
    }
    if (ts.isCallExpression(a)) {
      const name = a.expression.getText();
      if (/(Error|fail|reject|invalid|assert|toast\.error)/i.test(name)) {
        return { category: "error", context };
      }
    }
  }

  // 日志/事件字段名等近似值：带明显开发语义的跳过
  if (ts.isVariableDeclaration(ancestors[ancestors.length - 1] ?? node)) {
    // no-op，交给下方默认分类
  }

  // 主进程内默认按系统消息处理，渲染进程按 UI 文案处理
  if (file.startsWith("main/")) {
    return { category: "system", context };
  }
  if (file.startsWith("shared/")) {
    return { category: "shared", context };
  }
  if (file.startsWith("preload/")) {
    return { category: "system", context };
  }
  return { category: "ui", context };
}

/** 判断节点是否属于「不翻译 / 非文案」结构：import、类型、装饰器等 */
function isNonCopyContext(ancestors) {
  for (const a of ancestors) {
    if (ts.isImportDeclaration(a) || ts.isExportDeclaration(a)) return true;
    if (ts.isTypeReferenceNode(a) || ts.isLiteralTypeNode(a)) return true;
    if (ts.isInterfaceDeclaration(a) || ts.isTypeAliasDeclaration(a)) return true;
    if (ts.isComputedPropertyName(a)) return true;
    if (ts.isModuleDeclaration(a)) return true;
    // 对象属性名 / 成员名（比如 { "中文键": ... } 或 obj["中文"]）不算展示文案
    // 但 JSX 属性值、普通字符串需要保留；属性名通过父节点关系单独判断
  }
  const parent = ancestors[ancestors.length - 1];
  if (parent && ts.isPropertyAssignment(parent) && parent.name === ancestors[ancestors.length]) {
    return true;
  }
  return false;
}

function isPropertyName(node, parent) {
  return (
    parent &&
    (ts.isPropertyAssignment(parent) ||
      ts.isPropertySignature(parent) ||
      ts.isMethodDeclaration(parent) ||
      ts.isMethodSignature(parent) ||
      ts.isEnumMember(parent) ||
      ts.isBindingElement(parent)) &&
    parent.name === node
  );
}

function isImportSpecifier(node, parent) {
  return (
    parent &&
    (ts.isImportSpecifier(parent) ||
      ts.isImportClause(parent) ||
      ts.isExportSpecifier(parent) ||
      ts.isExternalModuleReference(parent))
  );
}

function scanFile(file) {
  const relPath = relative(ROOT, file).split(sep).join("/");
  const source = readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, SCRIPT_KIND(file));
  const entries = [];
  const isRenderer = relPath.startsWith("src/renderer/");

  function visit(node, ancestors) {
    const parent = ancestors[ancestors.length - 1];
    const record = (text, kind, extra = {}) => {
      if (!text || !hasCjk(text)) return;
      if (isNonCopyContext(ancestors) || isPropertyName(node, parent) || isImportSpecifier(node, parent)) return;
      const { category, context } = classify(node, [...ancestors].reverse(), relPath, text);
      const pos = sf.getLineAndCharacterOfPosition(node.getStart(sf));
      entries.push({
        file: relPath,
        line: pos.line + 1,
        col: pos.character + 1,
        kind,
        text: normalizeText(text),
        raw: extra.raw ?? text,
        params: extra.params ?? [],
        category,
        context,
        module: moduleOf(relPath),
      });
    };

    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      record(node.text, ts.isStringLiteral(node) ? "string" : "template");
    } else if (ts.isTemplateExpression(node)) {
      const { text, params } = templateText(node, sf, source);
      record(text, "template", { raw: source.slice(node.getStart(sf), node.getEnd()), params });
    } else if (ts.isJsxText(node)) {
      record(node.getText(sf), "jsx");
    }

    for (const child of node.getChildren(sf)) visit(child, [...ancestors, node]);
  }

  visit(sf, []);
  return { relPath, entries, isRenderer };
}

function main() {
  const files = walk(SRC).sort();
  const all = [];
  const perFile = [];
  for (const file of files) {
    // 字典文件本身就是译文，不参与扫描
    const rel = relative(ROOT, file).split(sep).join("/");
    if (/^src\/(shared|main|renderer)\/i18n[\/]/.test(rel)) continue;
    const { entries } = scanFile(file);
    perFile.push({ file: relative(ROOT, file).split(sep).join("/"), count: entries.length });
    all.push(...entries);
  }

  // 稳定 id：文件相对路径 + 行列
  for (const e of all) {
    e.id = `${e.file}:${e.line}:${e.col}`;
  }

  // 去重统计（按原文）
  const dedup = new Map();
  for (const e of all) {
    if (e.category === "log" || e.category === "comment") continue;
    if (!dedup.has(e.text)) dedup.set(e.text, { text: e.text, count: 0, categories: new Set(), files: new Set() });
    const d = dedup.get(e.text);
    d.count++;
    d.categories.add(e.category);
    d.files.add(e.file);
  }

  const byCategory = {};
  const byModule = {};
  const byModuleCategory = {};
  for (const e of all) {
    byCategory[e.category] = (byCategory[e.category] ?? 0) + 1;
    byModule[e.module] = (byModule[e.module] ?? 0) + 1;
    const k = `${e.module}::${e.category}`;
    byModuleCategory[k] = (byModuleCategory[k] ?? 0) + 1;
  }

  // 排除 log 后的去重条目
  const uniqueCopy = [...dedup.values()]
    .filter(
      (d) =>
        d.categories.size > 0 &&
        ![..."log", "content"].includes([...d.categories][0]) &&
        !(d.categories.size === 1 && (d.categories.has("log") || d.categories.has("content"))),
    )
    .map((d) => ({
      text: d.text,
      count: d.count,
      categories: [...d.categories].sort(),
      files: [...d.files].sort(),
    }))
    .sort((a, b) => b.count - a.count);

  const summary = {
    scannedAt: new Date().toISOString(),
    fileCount: files.length,
    entries: all.length,
    uniqueTexts: uniqueCopy.length,
    byCategory,
    byModule: Object.fromEntries(Object.entries(byModule).sort((a, b) => b[1] - a[1])),
    byModuleCategory: Object.fromEntries(Object.entries(byModuleCategory).sort((a, b) => b[1] - a[1])),
  };

  console.log("=== i18n scan summary ===");
  console.log("files:", files.length, "| string nodes:", all.length, "| unique texts:", uniqueCopy.length);
  console.log("by category:", byCategory);
  console.log("top modules:", Object.entries(byModule).sort((a, b) => b[1] - a[1]).slice(0, 12));

  if (CHECK_ONLY) return;

  mkdirSync(OUT_DIR, { recursive: true });
  const inventory = {
    summary,
    entries: all,
    unique: uniqueCopy,
    files: perFile.filter((f) => f.count > 0).sort((a, b) => b.count - a.count),
  };
  writeFileSync(join(OUT_DIR, "inventory.json"), JSON.stringify(inventory, null, 2) + "\n", "utf8");

  // 人读版报告
  const lines = [];
  lines.push("# 国际化静态文案清单");
  lines.push("");
  lines.push(`> 由 \`scripts/i18n-scan.mjs\` 自动生成，共扫描 ${files.length} 个源文件。`);
  lines.push("");
  lines.push("## 概览");
  lines.push("");
  lines.push("| 指标 | 数值 |");
  lines.push("|---|---|");
  lines.push(`| 扫描文件数 | ${files.length} |`);
  lines.push(`| 含中文文案节点数 | ${all.length} |`);
  lines.push(`| 去重后文案条数（不含纯日志） | ${uniqueCopy.length} |`);
  lines.push("");
  lines.push("### 按类别");
  lines.push("");
  lines.push("| 类别 | 条目数 | 处理策略 |");
  lines.push("|---|---|---|");
  const policy = {
    ui: "翻译，进 UI 字典",
    system: "翻译，进主进程/系统字典",
    shared: "翻译，进共享字典",
    error: "翻译，错误码 + 参数",
    content: "不翻译（提示词 / 内置内容资产）",
    log: "跳过（开发日志）",
    test: "跳过（测试）",
  };
  for (const [k, v] of Object.entries(byCategory).sort((a, b) => b[1] - a[1])) {
    lines.push(`| ${k} | ${v} | ${policy[k] ?? "待确认"} |`);
  }
  lines.push("");
  lines.push("### 按模块 × 类别");
  lines.push("");
  lines.push("| 模块 | 类别 | 条目数 |");
  lines.push("|---|---|---|");
  for (const [k, v] of Object.entries(byModuleCategory).sort((a, b) => b[1] - a[1])) {
    const [mod, cat] = k.split("::");
    lines.push(`| ${mod} | ${cat} | ${v} |`);
  }
  lines.push("");
  lines.push("### 文件排行（前 50）");
  lines.push("");
  lines.push("| 文件 | 条目数 |");
  lines.push("|---|---|");
  for (const f of inventory.files.slice(0, 50)) {
    lines.push(`| \`${f.file}\` | ${f.count} |`);
  }
  lines.push("");
  lines.push("### 高频重复文案（前 100）");
  lines.push("");
  lines.push("| 文案 | 次数 | 类别 |");
  lines.push("|---|---|---|");
  for (const u of uniqueCopy.slice(0, 100)) {
    const text = u.text.replace(/\|/g, "\\|");
    lines.push(`| ${text} | ${u.count} | ${u.categories.join(", ")} |`);
  }
  lines.push("");
  writeFileSync(join(OUT_DIR, "inventory.md"), lines.join("\n"), "utf8");
  console.log("written:", join("docs", "app-i18n", "inventory.json"));
  console.log("written:", join("docs", "app-i18n", "inventory.md"));
}

main();
