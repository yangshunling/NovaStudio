/**
 * 文件名 → Shiki 语言 ID
 *
 * 主进程读取工作区文件、渲染层预览知识库文档与代码高亮组件共用同一份映射，
 * 避免两边对同一扩展名给出不同语言，或因漏映射导致预览退回纯文本。
 */

const EXTENSION_LANGUAGES: Record<string, string> = {
  // 脚本 / 编程语言
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "jsx",
  ts: "typescript",
  mts: "typescript",
  cts: "typescript",
  tsx: "tsx",
  vue: "vue",
  svelte: "svelte",
  py: "python",
  rb: "ruby",
  php: "php",
  go: "go",
  rs: "rust",
  java: "java",
  kt: "kotlin",
  kts: "kotlin",
  scala: "scala",
  groovy: "groovy",
  gradle: "groovy",
  c: "c",
  h: "c",
  cc: "cpp",
  cpp: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  hh: "cpp",
  cs: "csharp",
  swift: "swift",
  dart: "dart",
  lua: "lua",
  pl: "perl",
  r: "r",
  jl: "julia",
  m: "objective-c",
  mm: "objective-c",
  // 脚本 / 查询
  sh: "bash",
  bash: "bash",
  zsh: "bash",
  fish: "fish",
  ps1: "powershell",
  bat: "bat",
  cmd: "bat",
  sql: "sql",
  graphql: "graphql",
  gql: "graphql",
  proto: "proto",
  diff: "diff",
  patch: "diff",
  // 标记 / 样式
  xml: "xml",
  svg: "xml",
  html: "html",
  htm: "html",
  xhtml: "html",
  css: "css",
  scss: "scss",
  sass: "sass",
  less: "less",
  md: "markdown",
  markdown: "markdown",
  mdx: "markdown",
  mdown: "markdown",
  rst: "rst",
  adoc: "asciidoc",
  tex: "latex",
  bib: "latex",
  // 配置 / 数据
  json: "json",
  jsonc: "json",
  jsonl: "jsonl",
  ndjson: "jsonl",
  yaml: "yaml",
  yml: "yaml",
  toml: "toml",
  ini: "ini",
  cfg: "ini",
  conf: "ini",
  config: "ini",
  properties: "ini",
  env: "ini",
  csv: "csv",
  tsv: "tsv",
};

/** 按完整文件名识别（无固定扩展名或扩展名冲突的配置文件） */
const FILE_NAME_LANGUAGES: Record<string, string> = {
  dockerfile: "dockerfile",
  containerfile: "dockerfile",
  makefile: "makefile",
  gnumakefile: "makefile",
  "nginx.conf": "nginx",
};

function extensionOf(fileName: string): string {
  const index = fileName.lastIndexOf(".");
  if (index < 0 || index === fileName.length - 1) return "";
  return fileName.slice(index + 1).toLowerCase();
}

/** 取路径最后一段并转小写；兼容 Windows 反斜杠 */
function baseName(fileName: string): string {
  const parts = fileName.replace(/\\/g, "/").split("/");
  return (parts[parts.length - 1] ?? "").toLowerCase();
}

/** 返回文件对应的 Shiki 语言 ID；无法识别时返回 "text" */
export function languageForFile(fileName: string): string {
  const name = baseName(fileName);
  if (!name) return "text";
  const byName = FILE_NAME_LANGUAGES[name];
  if (byName) return byName;
  return EXTENSION_LANGUAGES[extensionOf(name)] ?? "text";
}
