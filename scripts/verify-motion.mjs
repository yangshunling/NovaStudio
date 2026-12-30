/**
 * 动效守卫 —— 守住「时长 / 缓动只能来自 token」的约定
 *
 * 检查项：
 *   1. 禁止 Tailwind 硬编码时长（duration-200 / duration-300 …）
 *   2. 禁止裸缓动工具类（ease-out / ease-in / ease-in-out），改用 token 类：
 *      ease-enter（入场）/ ease-exit（退场）/ ease-spring（弹性）/ ease-[var(--c-ease-standard)]
 *   3. 禁止 transition-all（过渡属性必须显式列出，避免无意过渡布局属性）
 *   4. CSS 里非循环类 animation 的时长必须来自 --c-motion-* token
 *      （允许名单：运行脉冲、加载转圈这类固定节奏的循环动画）
 *
 * 默认 warn 模式：只打印；加 --strict 后违规退出码为 1，可用于构建 / CI。
 *
 * 用法：npm run verify:motion / node scripts/verify-motion.mjs --strict
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const RENDERER = join(ROOT, "src/renderer");
const STRICT = process.argv.includes("--strict");

const HARDCODED_DURATION_RE = /\bduration-(?:75|100|150|200|300|500|700|1000)(?![\w-])/g;
const RAW_EASE_RE = /(?<![\w-])ease-(?:out|in|in-out)(?![\w-])/g;
const TRANSITION_ALL_RE = /\btransition-all\b/g;
/** Tailwind 循环动画类绕过 Spinner / Skeleton与动效 token，统一禁止 */
const RAW_ANIMATE_RE = /\banimate-(?:spin|pulse|bounce|ping)\b/g;

/** 允许使用字面量时长的循环动画名（不参与交互节奏） */
const ALLOWED_LITERAL_ANIMATIONS = new Set([
  "ui-running-pulse",
  "spinner-rotate",
  "spinner-arc",
]);

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const files = walk(RENDERER);
const violations = [];

for (const file of files) {
  const rel = relative(ROOT, file).replace(/\\/g, "/");
  const isTsx = /\.tsx?$/.test(file);
  const isCss = /\.css$/.test(file);
  if (!isTsx && !isCss) continue;

  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  lines.forEach((line, index) => {
    const at = `${rel}:${index + 1}`;
    if (isTsx) {
      for (const [re, msg] of [
        [HARDCODED_DURATION_RE, "硬编码时长，请改用 var(--c-motion-*) 或 transition 原语"],
        [RAW_EASE_RE, "裸缓动类，请改用 ease-enter / ease-exit / ease-spring 或 var(--c-ease-*)"],
        [TRANSITION_ALL_RE, "禁止 transition-all，请显式列出过渡属性"],
        [RAW_ANIMATE_RE, "禁止 Tailwind 循环动画类，请改用 Spinner / Skeleton 等原语"],
      ]) {
        re.lastIndex = 0;
        if (re.test(line)) violations.push(`${at}  ${msg}`);
      }
    }
    if (isCss) {
      // 只检查规则体里的 animation 声明，跳过 @keyframes 与 reduced-motion 兜底
      const m = line.match(/^\s*animation:\s*([a-zA-Z0-9_-]+)\s+([^;]+);/);
      if (m && m[1] !== "none" && !m[2].includes("var(--c-motion") && !ALLOWED_LITERAL_ANIMATIONS.has(m[1])) {
        violations.push(`${at}  CSS animation 时长未走 token（${m[1]}）`);
      }
    }
  });
}

if (violations.length === 0) {
  console.log("[motion] 全部通过：时长 / 缓动均来自 token");
  process.exit(0);
}

console.log(`[motion] 发现 ${violations.length} 处违规：`);
for (const v of violations) console.log(`  ${v}`);
if (STRICT) process.exit(1);
console.log("\n提示：当前为 warn 模式；加 --strict 可作为构建门禁");
