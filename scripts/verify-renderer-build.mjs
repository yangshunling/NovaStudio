/**
 * 渲染层生产产物校验（挂在 build 之后、打包之前）
 *
 * 拦截开发模式看不见、只有安装包才会暴露的致命问题：
 * - chunk 之间静态 import 形成循环依赖（Rollup 无法保证执行顺序，启动即黑屏）；
 * - 核心 react chunk 反向依赖 vendor / 业务 chunk；
 * - index.html / viewer/index.html / 懒加载映射引用的文件缺失。
 *
 * 失败时以非零退出码中止构建，避免坏包进入 release。
 */

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  DEFAULT_SKIN_ID,
  RETIRED_SKIN_IDS,
} from "../src/shared/skin-default.ts";

const ROOT = resolve(import.meta.dirname, "..");
const RENDERER = join(ROOT, "out", "renderer");
const ASSETS = join(RENDERER, "assets");

const errors = [];
const fail = (message) => errors.push(message);

function relative(path) {
  return path.replace(`${ROOT}/`, "").replace(`${ROOT}\\`, "");
}

function assertExists(path, label) {
  if (!existsSync(path)) {
    fail(`${label} 不存在：${relative(path)}`);
    return false;
  }
  return true;
}

/** 提取某个 HTML 里引用的本地 js / css 文件，并校验文件存在 */
function checkHtml(htmlPath) {
  if (!assertExists(htmlPath, "HTML 入口")) return;
  const html = readFileSync(htmlPath, "utf8");
  const dir = dirname(htmlPath);
  const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((match) => match[1])
    .filter((url) => /\.(js|css)$/.test(url) && !/^https?:/i.test(url));
  for (const ref of refs) {
    const target = resolve(dir, ref);
    if (!assertExists(target, `${relative(htmlPath)} 引用的资源`)) {
      fail(`  ↳ 入口 ${relative(htmlPath)} 引用了不存在的 ${ref}`);
    }
  }
}

/**
 * 提取 chunk 的静态依赖（忽略动态 import() 与普通字符串）。
 * 只认 `from"./x.js"` / `from './x.js'` 与裸 `import"./x.js"`。
 */
function staticDepsOf(source) {
  const deps = new Set();
  for (const match of source.matchAll(
    /(?<![.\w])from\s*["']\.\/([^"']+\.js)["']/g,
  )) {
    deps.add(match[1]);
  }
  for (const match of source.matchAll(
    /(?<![.\w])import\s*["']\.\/([^"']+\.js)["']/g,
  )) {
    deps.add(match[1]);
  }
  return [...deps];
}

/** 校验 CSS 中 url() 引用的本地资源都存在 */
function checkCssAssets() {
  for (const file of readdirSync(ASSETS).filter((name) => name.endsWith(".css"))) {
    const css = readFileSync(join(ASSETS, file), "utf8")
      // 先剥离内联 data URI：其中的 SVG 文本也可能包含 url(...) 片段
      .replace(/url\(\s*"data:[^"]*"\s*\)/g, "")
      .replace(/url\(\s*'data:[^']*'\s*\)/g, "")
      .replace(/url\(\s*data:[^)]*\)/g, "");
    for (const match of css.matchAll(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/g)) {
      const raw = match[2].trim();
      if (/^(data:|https?:|#|blob:)/i.test(raw)) continue;
      const clean = raw.split(/[?#]/)[0];
      if (
        !existsSync(resolve(ASSETS, clean)) &&
        !existsSync(resolve(RENDERER, clean))
      ) {
        fail(`CSS ${file} 引用了不存在的资源 ${raw}`);
      }
    }
  }
}

/** 校验皮肤清单前置条件，避免运行时顶层 throw 导致黑屏 */
function checkSkins() {
  const manifestPath = join(
    ROOT,
    "src",
    "renderer",
    "skins",
    "manifest.json",
  );
  if (!assertExists(manifestPath, "皮肤清单 manifest.json")) return;
  let skins = [];
  try {
    const parsed = JSON.parse(readFileSync(manifestPath, "utf8"));
    skins = Array.isArray(parsed.skins) ? parsed.skins : [];
  } catch (err) {
    fail(`皮肤清单 manifest.json 解析失败：${err.message}`);
    return;
  }
  const ids = skins.map((skin) => skin.id).filter(Boolean);
  if (ids.length === 0) {
    fail("未找到任何皮肤（运行时注册表会直接抛错导致黑屏）");
    return;
  }
  for (const id of ids) {
    const dir = join(ROOT, "src", "renderer", "skins", id);
    if (!existsSync(join(dir, "index.ts")) || !existsSync(join(dir, "tokens.css"))) {
      fail(`皮肤 ${id} 缺少 index.ts 或 tokens.css`);
    }
  }
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  if (duplicates.length > 0) {
    fail(`皮肤 id 重复：${[...new Set(duplicates)].join(", ")}`);
  }
  const retired = ids.filter((id) => RETIRED_SKIN_IDS.includes(id));
  if (retired.length > 0) {
    fail(`皮肤复用了已退役 id：${retired.join(", ")}`);
  }
  const orders = skins.map((skin) => Number(skin.order));
  if (orders.some((order) => !Number.isFinite(order))) {
    fail("皮肤清单存在非法 order");
  }
  if (!ids.includes(DEFAULT_SKIN_ID)) {
    fail(`默认皮肤 ${DEFAULT_SKIN_ID} 未在皮肤清单中找到`);
  }
}

function main() {
  if (!assertExists(RENDERER, "renderer 构建目录")) {
    reportAndExit();
    return;
  }
  if (!assertExists(ASSETS, "renderer assets 目录")) {
    reportAndExit();
    return;
  }

  // 主进程与 preload 产物必须存在（窗口加载入口依赖）
  if (!existsSync(join(ROOT, "out", "main", "index.js"))) {
    fail("缺少主进程产物 out/main/index.js");
  }
  const preloadDir = join(ROOT, "out", "preload");
  if (
    !["index.mjs", "index.cjs", "index.js"].some((name) =>
      existsSync(join(preloadDir, name)),
    )
  ) {
    fail("缺少 preload 产物 out/preload/index.{mjs,cjs,js}");
  }

  checkSkins();

  checkHtml(join(RENDERER, "index.html"));
  checkHtml(join(RENDERER, "viewer", "index.html"));
  checkCssAssets();

  const indexHtml = readFileSync(join(RENDERER, "index.html"), "utf8");
  if (!/\bid=["']root["']/.test(indexHtml)) {
    fail("index.html 缺少 #root 根节点");
  }
  const leftoverPlaceholders = [
    ...new Set(indexHtml.match(/%(?:NOVA|LIGHT)_[A-Z0-9_]+%/g) ?? []),
  ];
  if (leftoverPlaceholders.length > 0) {
    fail(`index.html 残留未注入的占位符：${leftoverPlaceholders.join(", ")}`);
  }

  const jsFiles = readdirSync(ASSETS).filter((name) => name.endsWith(".js"));
  const jsSet = new Set(jsFiles);
  const deps = new Map();

  for (const file of jsFiles) {
    const source = readFileSync(join(ASSETS, file), "utf8");
    const list = staticDepsOf(source);
    for (const dep of list) {
      if (!jsSet.has(dep)) {
        fail(`chunk ${file} 静态引用了不存在的 ./${dep}`);
      }
    }
    deps.set(file, list.filter((dep) => jsSet.has(dep)));
  }

  // 1) 静态依赖无环（DFS 三色标记）
  const state = new Map();
  const stack = [];
  const reportedCycles = new Set();
  const visit = (node) => {
    state.set(node, 1);
    stack.push(node);
    for (const next of deps.get(node) ?? []) {
      if (state.get(next) === 1) {
        const cycle = [...stack.slice(stack.indexOf(next)), next];
        const key = cycle.join(" -> ");
        if (!reportedCycles.has(key)) {
          reportedCycles.add(key);
          fail(`检测到 chunk 循环依赖：${key}`);
        }
      } else if (!state.get(next)) {
        visit(next);
      }
    }
    stack.pop();
    state.set(node, 2);
  };
  for (const file of jsFiles) {
    if (!state.get(file)) visit(file);
  }

  // 2) react chunk 必须是叶子：只允许依赖 vite-helpers
  const reactChunk = jsFiles.find((file) => /^react-.*\.js$/.test(file));
  if (!reactChunk) {
    fail("未找到 react-*.js chunk（manualChunks 规则可能已失效）");
  } else {
    const bad = (deps.get(reactChunk) ?? []).filter(
      (dep) => !/^vite-helpers-.*\.js$/.test(dep),
    );
    if (bad.length > 0) {
      fail(
        `react chunk 不应依赖其它 chunk（会被拉进反向依赖/循环）：${reactChunk} -> ${bad.join(", ")}`,
      );
    }
  }

  // 3) 入口 __vite__mapDeps 里的懒加载文件必须都存在
  const entryMatch = indexHtml.match(/src="\.\/assets\/(index-[^"]+\.js)"/);
  if (entryMatch) {
    const entry = entryMatch[1];
    const entryPath = join(ASSETS, entry);
    if (assertExists(entryPath, "入口 chunk")) {
      const source = readFileSync(entryPath, "utf8");
      const mapDeps = source.match(/m\.f\|\|\(m\.f=\[([^\]]*)\]\)/);
      if (!mapDeps) {
        fail("入口 chunk 中未找到懒加载映射（Vite 产物格式可能已变化，校验无法生效）");
      } else {
        const lazyFiles = [...mapDeps[1].matchAll(/"\.\/([^"]+)"/g)].map(
          (match) => match[1],
        );
        for (const lazy of lazyFiles) {
          if (!existsSync(join(ASSETS, lazy))) {
            fail(`入口懒加载映射引用了不存在的 ./${lazy}`);
          }
        }
      }
    }
  } else {
    fail("index.html 中未找到入口 chunk 引用");
  }

  reportAndExit();
}

function reportAndExit() {
  if (errors.length > 0) {
    console.error("❌ 渲染层构建校验失败：");
    for (const error of errors) console.error(`  - ${error}`);
    console.error("请修复后再打包，避免产出启动即黑屏的安装包。");
    process.exit(1);
  }
  const count = readdirSync(ASSETS).filter((name) => name.endsWith(".js")).length;
  const size = readdirSync(ASSETS)
    .filter((name) => name.endsWith(".js"))
    .reduce((sum, name) => sum + statSync(join(ASSETS, name)).size, 0);
  console.log(
    `✅ 渲染层构建校验通过：${count} 个 chunk，静态依赖无环，引用资源完整（${(size / 1024 / 1024).toFixed(2)} MB）`,
  );
  process.exit(0);
}

main();
