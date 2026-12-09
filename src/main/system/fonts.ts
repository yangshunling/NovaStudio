/**
 * 系统已安装字体枚举
 *
 * 设置页的字体下拉需要列出「这台机器真实装了什么」，而不是内置的固定预设。
 * 各平台分别取一次并**在进程内缓存**：枚举通常要起子进程（PowerShell /
 * system_profiler / fc-list），字体在运行期不会变，没必要每次打开设置都跑。
 *
 * 枚举是可选能力：任何平台失败都返回空数组，渲染层会回退到内置预设，
 * 不影响设置页可用。
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

// system_profiler 在字体很多的机器上可能输出接近 10MB 的 JSON，留足缓冲
const COMMAND_OPTIONS = {
  encoding: "utf8" as const,
  windowsHide: true,
  timeout: 20_000,
  maxBuffer: 32 * 1024 * 1024,
};

/** 读取 stdout 并按行拆成字体名：去空白、去空行、去重 */
function toFamilyList(stdout: string): string[] {
  return dedupeAndSort(
    stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      // 竖排字族（如 @宋体）与界面正排无关，列出来只会干扰选择
      .filter((line) => line && !line.startsWith("@")),
  );
}

/** 去重 + 按本地化顺序排序（保证下拉列表稳定、便于查找） */
export function dedupeAndSort(names: readonly string[]): string[] {
  const seen = new Set<string>();
  for (const name of names) {
    const trimmed = name.trim();
    if (trimmed) seen.add(trimmed);
  }
  return [...seen].sort((a, b) => a.localeCompare(b, "zh-CN"));
}

/**
 * Windows：用 .NET 的 InstalledFontCollection 取字族。
 *
 * 明确要求 PowerShell 以 UTF-8 输出，否则中文 / 日文字体名会按控制台
 * 代码页编码，Node 按 UTF-8 解码后变成乱码。
 */
async function listWindowsFonts(): Promise<string[]> {
  const systemRoot = process.env.SystemRoot ?? "C:\\Windows";
  const shell = `${systemRoot}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`;
  const script = [
    "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
    "Add-Type -AssemblyName System.Drawing",
    "$collection = New-Object System.Drawing.Text.InstalledFontCollection",
    "$collection.Families | ForEach-Object { $_.Name }",
  ].join("; ");

  const { stdout } = await execFileAsync(
    shell,
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
    COMMAND_OPTIONS,
  );
  return toFamilyList(stdout);
}

/**
 * macOS：系统没有字体枚举 CLI，system_profiler 的 JSON 输出最稳妥。
 * 它比较慢（通常 1–3 秒），因此调用方只在首次打开设置时触发。
 */
async function listMacFonts(): Promise<string[]> {
  const { stdout } = await execFileAsync(
    "/usr/sbin/system_profiler",
    ["-json", "SPFontsDataType"],
    COMMAND_OPTIONS,
  );

  const parsed = JSON.parse(stdout) as {
    SPFontsDataType?: Array<{
      typefaces?: Array<{ family?: unknown }>;
    }>;
  };
  const families: string[] = [];
  for (const file of parsed.SPFontsDataType ?? []) {
    for (const face of file.typefaces ?? []) {
      // family 可能是字符串，也可能是 { _name: "..." } 形式
      const family =
        typeof face.family === "string"
          ? face.family
          : (face.family as { _name?: unknown } | undefined)?._name;
      if (typeof family === "string") families.push(family);
    }
  }
  return toFamilyList(families.join("\n"));
}

/** Linux：fontconfig 的 fc-list；一行可能返回多个别名（逗号分隔） */
async function listLinuxFonts(): Promise<string[]> {
  const { stdout } = await execFileAsync("fc-list", ["--format=%{family}\\n"], {
    ...COMMAND_OPTIONS,
    // fc-list 不在时会抛 ENOENT，由上层统一回退
  });
  const families: string[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    for (const family of line.split(",")) families.push(family);
  }
  return toFamilyList(families.join("\n"));
}

async function collectSystemFonts(): Promise<string[]> {
  if (process.platform === "win32") return listWindowsFonts();
  if (process.platform === "darwin") return listMacFonts();
  if (process.platform === "linux") return listLinuxFonts();
  return [];
}

let cache: Promise<string[]> | null = null;

/**
 * 列出系统已安装字体族。
 *
 * 结果在进程内缓存；失败时清空缓存，允许用户重新打开设置时再试一次。
 * 失败返回空数组而不是抛错 —— 字体下拉是可选增强，不应让设置页打不开。
 */
export function listSystemFonts(): Promise<string[]> {
  if (!cache) {
    cache = collectSystemFonts().catch((error) => {
      cache = null;
      console.warn("[fonts] 枚举系统字体失败，回退内置预设", error);
      return [];
    });
  }
  return cache;
}
