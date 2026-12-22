/**
 * Shiki 代码高亮 — 单例管理（精简版）
 *
 * 改用 `shiki/core` + 显式语言清单：
 * - `shiki` 全量入口会为每个语言注册表生成动态 chunk（此前构建里有 270+ 个
 *   lang-*.js），只有用到的语言才会被 Webpack/Rollup 打进产物。
 * - 这里只显式引入常用语言 + 皮肤声明的主题，产物里不再出现其余语言的
 *   语法文件，JS 总量和首屏解析成本都显著下降。
 *
 * 对外 API（getHighlighter / highlightCodeSync）保持不变，
 * 调用方无需改动。
 */

import {
  createHighlighterCore,
  createOnigurumaEngine,
  type HighlighterCore,
} from "shiki/core";

// 主题：皮肤注册表里出现过的 codeTheme 对应到打包进产物的一组
import githubDark from "shiki/themes/github-dark.mjs";
import githubLight from "shiki/themes/github-light.mjs";

// 语言：覆盖项目文件 / 知识库预览中常见的文本格式。
// 每个语言包导出的是「该语法依赖的语法列表」，必须整体展开注册；
// 只取数组第一项会漏掉主语法（如 html 只注册了 javascript、cpp 只注册了 regexp）。
import python from "shiki/langs/python.mjs";
import javascript from "shiki/langs/javascript.mjs";
import typescript from "shiki/langs/typescript.mjs";
import tsx from "shiki/langs/tsx.mjs";
import jsx from "shiki/langs/jsx.mjs";
import bash from "shiki/langs/bash.mjs";
import json from "shiki/langs/json.mjs";
import jsonl from "shiki/langs/jsonl.mjs";
import html from "shiki/langs/html.mjs";
import css from "shiki/langs/css.mjs";
import scss from "shiki/langs/scss.mjs";
import sass from "shiki/langs/sass.mjs";
import less from "shiki/langs/less.mjs";
import go from "shiki/langs/go.mjs";
import rust from "shiki/langs/rust.mjs";
import java from "shiki/langs/java.mjs";
import kotlin from "shiki/langs/kotlin.mjs";
import scala from "shiki/langs/scala.mjs";
import groovy from "shiki/langs/groovy.mjs";
import c from "shiki/langs/c.mjs";
import cpp from "shiki/langs/cpp.mjs";
import csharp from "shiki/langs/csharp.mjs";
import swift from "shiki/langs/swift.mjs";
import dart from "shiki/langs/dart.mjs";
import lua from "shiki/langs/lua.mjs";
import ruby from "shiki/langs/ruby.mjs";
import php from "shiki/langs/php.mjs";
import perl from "shiki/langs/perl.mjs";
import r from "shiki/langs/r.mjs";
import julia from "shiki/langs/julia.mjs";
import objectiveC from "shiki/langs/objective-c.mjs";
import powershell from "shiki/langs/powershell.mjs";
import bat from "shiki/langs/bat.mjs";
import fish from "shiki/langs/fish.mjs";
import sql from "shiki/langs/sql.mjs";
import graphql from "shiki/langs/graphql.mjs";
import proto from "shiki/langs/proto.mjs";
import yaml from "shiki/langs/yaml.mjs";
import toml from "shiki/langs/toml.mjs";
import ini from "shiki/langs/ini.mjs";
import csv from "shiki/langs/csv.mjs";
import tsv from "shiki/langs/tsv.mjs";
import markdown from "shiki/langs/markdown.mjs";
import rst from "shiki/langs/rst.mjs";
import asciidoc from "shiki/langs/asciidoc.mjs";
import latex from "shiki/langs/latex.mjs";
import xml from "shiki/langs/xml.mjs";
import diff from "shiki/langs/diff.mjs";
import vue from "shiki/langs/vue.mjs";
import svelte from "shiki/langs/svelte.mjs";
import dockerfile from "shiki/langs/dockerfile.mjs";
import makefile from "shiki/langs/makefile.mjs";
import nginx from "shiki/langs/nginx.mjs";
import http from "shiki/langs/http.mjs";

import type { LanguageRegistration } from "shiki/core";

const THEMES = {
  "github-dark": githubDark,
  "github-light": githubLight,
};

const LANG_MODULES: Array<LanguageRegistration | LanguageRegistration[]> = [
  python, javascript, typescript, tsx, jsx,
  bash, json, jsonl, html, css,
  scss, sass, less, go, rust,
  java, kotlin, scala, groovy, c,
  cpp, csharp, swift, dart, lua,
  ruby, php, perl, r, julia,
  objectiveC, powershell, bat, fish, sql,
  graphql, proto, yaml, toml, ini,
  csv, tsv, markdown, rst, asciidoc,
  latex, xml, diff, vue, svelte,
  dockerfile, makefile, nginx, http,
];

/**
 * 展平语言包并去重：语言模块可能同时导出多个依赖语法（如 vue 带 17 个），
 * 必须全部注册才能解析嵌入式语法；重复 name 只保留一份。
 */
function flattenLangRegistrations(
  modules: readonly (LanguageRegistration | LanguageRegistration[])[],
): LanguageRegistration[] {
  const byName = new Map<string, LanguageRegistration>();
  for (const mod of modules) {
    const list = Array.isArray(mod) ? mod : [mod];
    for (const reg of list) {
      if (!reg || typeof reg.name !== "string" || byName.has(reg.name)) continue;
      byName.set(reg.name, reg);
    }
  }
  return [...byName.values()];
}

const LANGS = flattenLangRegistrations(LANG_MODULES);

let highlighter: HighlighterCore | null = null;
let initPromise: Promise<HighlighterCore> | null = null;

/**
 * 高亮结果缓存（LRU）。
 *
 * CodeBlock 在挂载时同步高亮：切换会话会把整个消息窗口重新挂载，同一段代码
 * 会被反复 tokenize；代码块多的会话里这部分会叠加成明显的切换卡顿。
 * 缓存按「主题 + 语言 + 源码」命中，切回看过的会话 / 反复换肤都不再重算。
 */
const HIGHLIGHT_CACHE_MAX_ENTRIES = 160;
const HIGHLIGHT_CACHE_MAX_CHARS = 2_000_000;
const highlightCache = new Map<string, string>();
let highlightCacheChars = 0;

function readHighlightCache(key: string): string | undefined {
  const hit = highlightCache.get(key);
  if (hit === undefined) return undefined;
  // LRU：命中后移到队尾
  highlightCache.delete(key);
  highlightCache.set(key, hit);
  return hit;
}

function writeHighlightCache(key: string, html: string): void {
  highlightCacheChars += key.length + html.length;
  highlightCache.set(key, html);
  while (
    highlightCache.size > HIGHLIGHT_CACHE_MAX_ENTRIES ||
    highlightCacheChars > HIGHLIGHT_CACHE_MAX_CHARS
  ) {
    const oldestKey = highlightCache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = highlightCache.get(oldestKey);
    highlightCache.delete(oldestKey);
    highlightCacheChars -= oldestKey.length + (oldest?.length ?? 0);
  }
}

/**
 * 单块代码高亮上限。
 *
 * Oniguruma 是同步执行的：超大代码块（例如整文件预览 / 超长工具输出）
 * 一次 tokenize 就能占满主线程数百毫秒甚至更久，且生成的 span DOM 本身
 * 也会让布局/绘制雪崩。超过上限时退化为纯文本显示。
 */
const MAX_HIGHLIGHT_CHARS = 120_000;
const MAX_HIGHLIGHT_LINES = 4_000;

/** 是否值得交给 Shiki 高亮（过大时返回 false，调用方保持纯文本） */
function canHighlight(code: string): boolean {
  if (code.length > MAX_HIGHLIGHT_CHARS) return false;
  if (code.length <= MAX_HIGHLIGHT_LINES) return true;
  let lines = 1;
  let index = -1;
  while ((index = code.indexOf("\n", index + 1)) !== -1) {
    lines += 1;
    if (lines > MAX_HIGHLIGHT_LINES) return false;
  }
  return true;
}

/**
 * 分帧高亮队列。
 *
 * 一条回复结束时，所有代码块的 effect 会在同一次提交里同时触发；若每个
 * 都同步 tokenize，就会形成一次明显的主线程长任务。这里改为按空闲时间
 * 逐块处理（每片约 8ms），既保留高亮结果又把长任务切成小块。
 */
const highlightTasks: Array<() => void> = [];
let drainScheduled = false;
/** 每个空闲片最多连续占用主线程的时间（ms） */
const SLICE_BUDGET_MS = 8;

function drainHighlightTasks(): void {
  drainScheduled = false;
  const start = performance.now();
  while (highlightTasks.length > 0) {
    const task = highlightTasks.shift()!;
    try {
      task();
    } catch {
      // 单个块失败不影响其它块
    }
    if (performance.now() - start >= SLICE_BUDGET_MS) break;
  }
  if (highlightTasks.length > 0) scheduleDrain();
}

function scheduleDrain(): void {
  if (drainScheduled) return;
  drainScheduled = true;
  if (typeof window !== "undefined" && "requestIdleCallback" in window) {
    window.requestIdleCallback(() => drainHighlightTasks(), { timeout: 200 });
  } else {
    setTimeout(drainHighlightTasks, 0);
  }
}

/** 解析实际使用的语言 / 主题并生成缓存键；高亮器未就绪或解析失败返回 null */
function resolveHighlight(
  code: string,
  lang: string,
  codeTheme: string,
): { key: string; safeLang: string; safeTheme: string } | null {
  if (!highlighter) return null;
  try {
    const loadedLangs = highlighter.getLoadedLanguages();
    const safeLang = loadedLangs.includes(lang) ? lang : "text";
    const loadedThemes = highlighter.getLoadedThemes();
    const safeTheme = loadedThemes.includes(codeTheme)
      ? codeTheme
      : loadedThemes[0];
    return {
      key: `${safeTheme}\u0000${safeLang}\u0000${code}`,
      safeLang,
      safeTheme,
    };
  } catch {
    return null;
  }
}

/** 只查缓存、不执行 tokenize（调度器在入队前判断能否立即回调） */
function peekHighlightCache(
  code: string,
  lang: string,
  codeTheme: string,
): string | undefined {
  if (!canHighlight(code)) return undefined;
  const resolved = resolveHighlight(code, lang, codeTheme);
  if (!resolved) return undefined;
  return readHighlightCache(resolved.key);
}

/**
 * 把高亮任务推入分帧队列，返回取消函数（组件卸载 / 内容变化时调用）。
 *
 * 高亮器尚未就绪时会先等待初始化，再进入队列；超出大小上限时回调 null，
 * 调用方保持纯文本。
 */
export function highlightCodeScheduled(
  code: string,
  lang: string,
  codeTheme: string,
  onResult: (html: string | null) => void,
): () => void {
  let cancelled = false;

  const enqueue = (): void => {
    if (cancelled) return;
    // 已加载时先查 LRU 缓存：命中后直接回调，无需排队（不触发 tokenize）
    const cached = peekHighlightCache(code, lang, codeTheme);
    if (cached !== undefined) {
      onResult(cached);
      return;
    }
    highlightTasks.push(() => {
      if (cancelled) return;
      const html = highlightCodeSync(code, lang, codeTheme);
      if (!cancelled) onResult(html);
    });
    scheduleDrain();
  };

  if (!canHighlight(code)) {
    onResult(null);
    return () => {};
  }
  if (!highlighter) {
    void getHighlighter()
      .then(() => enqueue())
      .catch(() => {
        // 加载失败保持纯文本
      });
  } else {
    enqueue();
  }

  return () => {
    cancelled = true;
  };
}

/** 获取 Shiki 高亮器（单例）。首次调用会异步初始化，后续直接返回缓存 */
function getHighlighter(): Promise<HighlighterCore> {
  if (highlighter) return Promise.resolve(highlighter);
  if (initPromise) return initPromise;

  initPromise = createHighlighterCore({
    themes: [...new Set(Object.values(THEMES))],
    langs: LANGS,
    engine: createOnigurumaEngine(() => import("shiki/wasm")),
  })
    .then((h) => {
      highlighter = h;
      return h;
    })
    .catch((err) => {
      // 初始化失败后清空缓存，下次调用还能重试，避免永久禁用高亮
      initPromise = null;
      throw err;
    });

  return initPromise;
}

/**
 * 同步高亮代码（高亮器已就绪时）。
 * 未就绪时返回 null，调用方需处理 fallback。
 *
 * @param codeTheme 高亮主题名，直接来自当前皮肤的 codeTheme
 */
function highlightCodeSync(
  code: string,
  lang: string,
  codeTheme: string,
): string | null {
  if (!highlighter) return null;
  if (!canHighlight(code)) return null;

  try {
    const resolved = resolveHighlight(code, lang, codeTheme);
    if (!resolved) return null;
    const cached = readHighlightCache(resolved.key);
    if (cached !== undefined) return cached;

    const html = highlighter.codeToHtml(code, {
      lang: resolved.safeLang,
      theme: resolved.safeTheme,
    });
    writeHighlightCache(resolved.key, html);
    return html;
  } catch {
    return null;
  }
}

