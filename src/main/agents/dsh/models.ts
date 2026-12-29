/**
 * DeepSeek Harness 模型与推理档位
 *
 * 模型来源：
 * 1. DeepSeek Harness 桌面客户端 profile（~/.dsh/profiles/desktop/cordis.patch.yml）：
 *    客户端「Models」页保存的 llm-pi-ai providers（含自定义 API 地址与模型目录）
 *    以及默认模型（agent-default-model）。Nova 驱动 dsh 用的是独立的 headless
 *    profile，默认不会带上这些配置——这里读出它们：
 *    - 模型可选列表加入客户端配置的 provider 模型；
 *    - 运行时把 llm-pi-ai providers 原文作为 --patch 叠加层注入 headless；
 *    - 默认模型优先跟随客户端选择的默认模型。
 * 2. headless profile 自身（`dsh headless --dump-config`）：上面没有默认模型时的兜底。
 *
 * 另内置 deepseek-official 路由的官方模型目录（@deepseek-ai/dsh-llm-deepseek 的
 * DEFAULT_MODELS）；模型值统一为 "<provider>/<model>"。
 */

import { readFileSync } from "fs";
import { spawnChild } from "../transport";
import type { AgentModelOption } from "../../../shared/contracts/agent";
import { EFFORT_LEVELS } from "../../../shared/effort";
import { dshDesktopPatchPath } from "./config";

const BIN = "dsh";
const DUMP_TIMEOUT_MS = 20_000;

export interface DshDefaultModel {
  provider: string;
  model: string;
  /** dsh 原生档位 id（off/low/high/max…）；未配置则缺省 */
  reasoningEffort?: string;
}

/** 兜底：dsh-base 的出厂默认（dump-config 失败 / 未配置时使用） */
const FALLBACK_DEFAULT: DshDefaultModel = {
  provider: "deepseek-official",
  model: "deepseek-flash",
};

/**
 * deepseek-official 路由（@deepseek-ai/dsh-llm-deepseek 的 DEFAULT_MODELS）
 * 的官方模型目录；模型值统一为 "<provider>/<model>"。
 * 该适配器为目录模型声明了 off / low / high / max 四档推理力度。
 */
const OFFICIAL_DSH_EFFORTS = ["off", "low", "high", "max"] as const;

const OFFICIAL_MODELS: ReadonlyArray<AgentModelOption> = [
  {
    id: "deepseek-official/deepseek-flash",
    displayName: "DeepSeek-V4.1-Flash",
    reasoningEfforts: dshEffortsToNovaEfforts(OFFICIAL_DSH_EFFORTS),
  },
  {
    id: "deepseek-official/deepseek-v4-pro",
    displayName: "DeepSeek-V4-Pro",
    reasoningEfforts: dshEffortsToNovaEfforts(OFFICIAL_DSH_EFFORTS),
  },
];

/**
 * dsh 档位 id 列表 → Nova 档位（shared/effort）可用子集：
 * 保留映射后落在 dsh 列表里的 Nova 取值（如 dsh 有 high 时 medium/high 都可用）。
 */
function dshEffortsToNovaEfforts(dshEfforts: readonly string[]): string[] {
  return EFFORT_LEVELS.filter((value) => {
    const mapped = mapDshReasoningEffort(value);
    return mapped !== undefined && dshEfforts.includes(mapped);
  });
}

function unquoteYaml(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * 从 profile 文本（--dump-config 输出或 patch 文件）中解析
 * `- id: agent-default-model` 行的 provider / model / reasoningEffort。
 */
export function parseAgentDefaultModelRow(text: string): DshDefaultModel | null {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) =>
    /^- id:\s*agent-default-model\s*$/.test(line),
  );
  if (start < 0) return null;

  const values: Record<string, string> = {};
  let inConfig = false;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^- /.test(line)) break; // 下一个配置项
    if (/^ {2}config:\s*$/.test(line)) {
      inConfig = true;
      continue;
    }
    if (!inConfig) continue;
    const match = /^ {4}([A-Za-z0-9_]+):\s*(.*)$/.exec(line);
    if (!match) continue;
    const value = unquoteYaml(match[2]);
    // !!js 表达式在 dump 里未求值，不能当作字面量回填
    if (value.startsWith("!!")) continue;
    values[match[1]] = value;
  }
  if (!values.provider || !values.model) return null;
  return {
    provider: values.provider,
    model: values.model,
    ...(values.reasoningEffort &&
    /^[A-Za-z][A-Za-z0-9_-]*$/.test(values.reasoningEffort)
      ? { reasoningEffort: values.reasoningEffort }
      : {}),
  };
}

/** 从 `--dump-config` 输出解析 headless profile 的默认模型（缺失回退出厂默认） */
export function parseDumpDefaultModel(output: string): DshDefaultModel {
  return parseAgentDefaultModelRow(output) ?? FALLBACK_DEFAULT;
}

export interface DshPiAiParseResult {
  /** 客户端 profile 里 `- id: llm-pi-ai` 行原文（作为 --patch 叠加层注入 headless） */
  providersBlock: string | null;
  /** providers 里声明的模型（"<provider>/<model>"），带可判定的推理档位能力 */
  models: AgentModelOption[];
  /**
   * 模型 id → 声明的 dsh 档位 id 列表：
   * [] 表示明确不支持推理档位；缺省（不在表里）表示能力未知（目录型 provider）。
   */
  effortsByModel: Record<string, string[]>;
}

interface ParsedModelDraft {
  model: string;
  name?: string;
  /** 显式声明的 dsh 档位 key 列表；false 表示显式声明不支持 */
  declaredEfforts?: string[] | false;
}

/**
 * 解析 profile patch 文本里的 `- id: llm-pi-ai` 配置：
 * 取出该行原文（供叠加注入）并列出 providers 下声明的模型及其推理档位能力。
 *
 * dsh 配置编辑器固定 2 空格缩进：
 *   providers:            ← base
 *     <provider>:         ← base+2
 *       api: ...          ← base+4（手写网关路由带 api；目录型 provider 不带）
 *       models:           ← base+4
 *         - id: <model>   ← base+6
 *           name: <名称>   ← base+8
 *           reasoningEfforts:        ← base+8（映射形式，子键为档位 key）
 *             high: high             ← base+10
 *           reasoningEfforts: false  ← base+8（显式声明不支持）
 *
 * 能力判定与 dsh-llm-pi-ai 一致：
 * - 模型显式声明 reasoningEfforts → 取声明的档位 key；false → 不支持；
 * - 未声明：手写网关路由（带 api 字段）下建模的模型不在内置目录里 → 不支持
 *   （dsh 会直接拒绝任何 reasoningEffort，报 UNSUPPORTED_REASONING_EFFORT）；
 *   目录型 provider（无 api）沿用内置 catalog 能力 → 未知，不约束界面。
 */
export function parseDshPiAiProviders(patchText: string): DshPiAiParseResult {
  const lines = patchText.split(/\r?\n/);
  const start = lines.findIndex((line) =>
    /^- id:\s*llm-pi-ai\s*$/.test(line),
  );
  if (start < 0) return { providersBlock: null, models: [], effortsByModel: {} };
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].startsWith("- ")) {
      end = i;
      break;
    }
  }
  const blockLines = lines.slice(start, end);
  const providersBlock = `${blockLines.join("\n").trimEnd()}\n`;

  const models: AgentModelOption[] = [];
  const effortsByModel: Record<string, string[]> = {};
  const providersIndex = blockLines.findIndex((line) =>
    /^\s*providers:\s*$/.test(line),
  );
  if (providersIndex < 0) return { providersBlock, models, effortsByModel };
  const base = blockLines[providersIndex].match(/^\s*/)?.[0].length ?? 0;

  let currentProvider: string | null = null;
  let providerHandDeclared = false;
  let currentModel: ParsedModelDraft | null = null;
  let inModels = false;
  /** 正在收集 reasoningEfforts 映射的缩进（null 表示不在收集） */
  let effortsIndent: number | null = null;

  const pushCurrent = () => {
    const draft = currentModel;
    currentModel = null;
    if (!currentProvider || !draft) return;
    const id = `${currentProvider}/${draft.model}`;
    if (models.some((item) => item.id === id)) return;
    let dshEfforts: string[] | undefined;
    if (Array.isArray(draft.declaredEfforts)) {
      dshEfforts = draft.declaredEfforts;
    } else if (draft.declaredEfforts === false || providerHandDeclared) {
      dshEfforts = [];
    }
    if (dshEfforts !== undefined) effortsByModel[id] = dshEfforts;
    models.push({
      id,
      ...(draft.name && draft.name !== draft.model
        ? { displayName: draft.name }
        : {}),
      ...(dshEfforts !== undefined
        ? { reasoningEfforts: dshEffortsToNovaEfforts(dshEfforts) }
        : {}),
    });
  };

  for (let i = providersIndex + 1; i < blockLines.length; i++) {
    const raw = blockLines[i];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const indent = raw.match(/^\s*/)?.[0].length ?? 0;

    // reasoningEfforts 映射：更深缩进的 `key: ...` 行是档位 key
    if (effortsIndent !== null) {
      if (indent > effortsIndent && currentModel) {
        const keyMatch = /^("?[A-Za-z0-9._-]+"?):(?:\s|$)/.exec(trimmed);
        if (keyMatch) {
          const key = unquoteYaml(keyMatch[1]);
          if (!Array.isArray(currentModel.declaredEfforts)) {
            currentModel.declaredEfforts = [];
          }
          if (!currentModel.declaredEfforts.includes(key)) {
            currentModel.declaredEfforts.push(key);
          }
        }
        continue;
      }
      effortsIndent = null;
    }

    if (indent <= base) break; // 离开 providers 区块

    if (indent === base + 2) {
      const providerMatch = /^([A-Za-z0-9._-]+):\s*$/.exec(trimmed);
      if (providerMatch) {
        pushCurrent();
        currentProvider = unquoteYaml(providerMatch[1]);
        providerHandDeclared = false;
        inModels = false;
      }
      continue;
    }
    if (!currentProvider) continue;

    if (indent === base + 4) {
      if (/^models:\s*$/.test(trimmed)) {
        inModels = true;
      } else {
        inModels = false;
        if (/^api:\s*\S/.test(trimmed)) providerHandDeclared = true;
      }
      continue;
    }
    if (!inModels) continue;

    if (indent === base + 6) {
      const itemMatch = /^- id:\s*(.+)$/.exec(trimmed);
      if (itemMatch) {
        pushCurrent();
        currentModel = { model: unquoteYaml(itemMatch[1]) };
      }
      continue;
    }
    if (indent >= base + 8 && currentModel) {
      if (/^reasoningEfforts:\s*false\s*$/.test(trimmed)) {
        currentModel.declaredEfforts = false;
        continue;
      }
      if (/^reasoningEfforts:\s*$/.test(trimmed)) {
        currentModel.declaredEfforts = [];
        effortsIndent = indent;
        continue;
      }
      const nameMatch = /^name:\s*(.+)$/.exec(trimmed);
      if (nameMatch) currentModel.name = unquoteYaml(nameMatch[1]);
    }
  }
  pushCurrent();
  return { providersBlock, models, effortsByModel };
}

let cachedHeadlessDefault: Promise<DshDefaultModel> | null = null;

function runDumpConfig(): Promise<DshDefaultModel> {
  return new Promise<DshDefaultModel>((resolve, reject) => {
    let output = "";
    let settled = false;
    let timer: NodeJS.Timeout | null = null;
    const finish = (action: () => void) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      action();
    };
    const transport = spawnChild(
      [BIN, "headless", "--dump-config"],
      process.cwd(),
      undefined,
      {
        onData: (chunk) => {
          output += chunk;
        },
        onExit: (code) => {
          finish(() => {
            if (code === 0) resolve(parseDumpDefaultModel(output));
            else reject(new Error(`dsh --dump-config exited with ${code}`));
          });
        },
      },
    );
    timer = setTimeout(() => {
      transport.kill();
      finish(() => reject(new Error("dsh --dump-config timed out")));
    }, DUMP_TIMEOUT_MS);
  });
}

/** headless profile 自身的默认模型（进程内缓存；读取失败回退出厂默认） */
function readDshHeadlessDefaultModel(): Promise<DshDefaultModel> {
  if (!cachedHeadlessDefault) {
    cachedHeadlessDefault = runDumpConfig().catch(() => FALLBACK_DEFAULT);
  }
  return cachedHeadlessDefault;
}

export interface DshDesktopProfile {
  /** 客户端 profile 的 llm-pi-ai 行原文；null 表示未配置 providers */
  providersBlock: string | null;
  /** 客户端配置的 provider 模型清单（"<provider>/<model>"） */
  models: AgentModelOption[];
  /** 模型 id → 声明的 dsh 档位 id 列表（[] = 不支持；缺省 = 未知） */
  effortsByModel: Record<string, string[]>;
  /** 客户端选择的默认模型；null 表示未配置 */
  defaultModel: DshDefaultModel | null;
}

/**
 * 读取 DeepSeek Harness 桌面客户端 profile 的配置。
 * 每次现读（文件很小）：在客户端里新增 API 地址 / 模型后无需重启 Nova。
 */
export function readDshDesktopProfile(): DshDesktopProfile {
  try {
    const text = readFileSync(dshDesktopPatchPath(), "utf8");
    const parsed = parseDshPiAiProviders(text);
    return {
      ...parsed,
      defaultModel: parseAgentDefaultModelRow(text),
    };
  } catch {
    // 没有安装过客户端 / 文件不存在：视为未配置
    return { providersBlock: null, models: [], effortsByModel: {}, defaultModel: null };
  }
}

/**
 * 某模型在 dsh 侧声明的推理档位 id 列表（运行时兜底过滤用）：
 * - 官方 deepseek-official 目录模型：off / low / high / max；
 * - 客户端配置的模型：按声明解析（[] = 不支持）；
 * - 未知（目录型 provider 未声明）：undefined，交由 dsh 自行校验。
 */
export function dshModelSupportedEfforts(modelId: string): string[] | undefined {
  if (OFFICIAL_MODELS.some((model) => model.id === modelId)) {
    return [...OFFICIAL_DSH_EFFORTS];
  }
  return readDshDesktopProfile().effortsByModel[modelId];
}

/**
 * 默认模型：优先跟随 DeepSeek Harness 客户端选择的默认模型，
 * 没有则取 headless profile 自身的默认（缓存，失败回退出厂默认）。
 */
export async function readDshDefaultModel(): Promise<DshDefaultModel> {
  const desktop = readDshDesktopProfile().defaultModel;
  if (desktop) return desktop;
  return readDshHeadlessDefaultModel();
}

/**
 * 解析 Nova 侧配置的模型值 → { provider, model }。
 * 值形如 "<provider>/<model>"（模型 id 自身可以含 `/`，按第一个 `/` 切）；
 * 不含 `/` 时按裸模型名处理，provider 沿用默认模型的 provider。
 */
export function parseDshModelString(
  value: string,
  fallbackProvider: string,
): { provider: string; model: string } {
  const index = value.indexOf("/");
  if (index > 0 && index < value.length - 1) {
    return { provider: value.slice(0, index), model: value.slice(index + 1) };
  }
  return { provider: fallbackProvider, model: value };
}

/**
 * Nova 推理档位（shared/effort）→ dsh 档位 id。
 * dsh 的 deepseek 适配器提供 off / low / high / max；中等档位映射到 high
 * （dsh 的默认平衡档），xhigh 映射到 max。未知值不映射（不传）。
 */
export function mapDshReasoningEffort(
  value: string | null | undefined,
): string | undefined {
  switch (value?.trim()) {
    case "off":
      return "off";
    case "low":
      return "low";
    case "medium":
    case "high":
      return "high";
    case "xhigh":
    case "max":
      return "max";
    default:
      return undefined;
  }
}

/**
 * 供界面的模型候选：
 * - deepseek-official 官方目录；
 * - DeepSeek Harness 客户端配置的 provider 模型（如自定义 API 地址下的模型）；
 * - 当前默认模型（若不在以上列表中）。
 */
export async function listDshModelOptions(): Promise<AgentModelOption[]> {
  const defaults = await readDshDefaultModel();
  const desktop = readDshDesktopProfile();
  const options: AgentModelOption[] = [...OFFICIAL_MODELS];
  const seen = new Set(options.map((model) => model.id));
  for (const model of desktop.models) {
    if (seen.has(model.id)) continue;
    seen.add(model.id);
    options.push(model);
  }
  const currentId = `${defaults.provider}/${defaults.model}`;
  if (!seen.has(currentId)) {
    options.unshift({ id: currentId });
  }
  return options;
}
