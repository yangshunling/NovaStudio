import {
  AGENT_MODEL_ALIASES,
  type AgentModelAlias,
  type AgentModelEntry,
  type AgentSettingsView,
} from "@shared/contracts/agent";
import type { TranslationKey } from "@shared/i18n";
import { inputClass } from "../../ui/Field";
import { CARD_BASE } from "../../asset/AssetUi";
import { ACCENT_CARD_BASE } from "../../ui/AccentSurface";

export const CLAUDE_ID = "claude";
/** 配置页卡片统一表面与内边距 */
export const SECTION_CARD_CLASS = `${CARD_BASE} scroll-mt-14`;
/** 头部状态卡的渐变表面（仅顶部卡片使用，其余分区保持静态表面） */
export const STATUS_CARD_CLASS = `${ACCENT_CARD_BASE} p-card scroll-mt-14`;
/** 日志区最大高度 */
export const LOG_MAX_HEIGHT_CLASS = "max-h-52";
/** 安装引导最小高度 */
export const INSTALL_MIN_HEIGHT_CLASS = "min-h-[60vh]";

/** 模型名 / 上下文并排输入：不撑满宽度，避免上下文框把模型名挤没 */
export const SPLIT_INPUT_CLASS = inputClass({ width: "auto" });

/** 别名来自共享契约：设置读写与 UI 共用同一份槽位列表 */
export const MODEL_ALIASES: ReadonlyArray<{
  key: AgentModelAlias;
  label: string;
  hint: string;
}> = AGENT_MODEL_ALIASES.map((key) => ({
  key,
  label: key.charAt(0).toUpperCase() + key.slice(1),
  hint: `ANTHROPIC_DEFAULT_${key.toUpperCase()}_MODEL`,
}));

/** 上下文后缀候选；当前配置中的特殊值会自动追加 */
const CONTEXT_OPTIONS = [
  { value: "", labelKey: "agents.view.contextDefault" as const },
  { value: "200K", label: "200K" },
  { value: "1M", label: "1M" },
];

/** 当前值不在预设内时补进候选项，避免打开下拉时显示为空 */
export function contextOptions(current: string, defaultLabel: string) {
  const base = CONTEXT_OPTIONS.map((option) => ({
    value: option.value,
    label: "labelKey" in option ? defaultLabel : option.label,
  }));
  const value = current.trim();
  if (!value || base.some((option) => option.value === value)) {
    return base;
  }
  return [...base, { value, label: value }];
}

/** 右侧配置区的分区锚点 */
export const SECTION_NAV: ReadonlyArray<{
  id: "connection" | "models" | "permission" | "file" | "upgrade";
  labelKey: TranslationKey;
}> = [
  { id: "connection", labelKey: "agents.section.connection" },
  { id: "models", labelKey: "agents.section.models" },
  { id: "permission", labelKey: "agents.section.permission" },
  { id: "file", labelKey: "agents.section.file" },
  { id: "upgrade", labelKey: "agents.section.upgrade" },
];
export type SectionId = (typeof SECTION_NAV)[number]["id"];

export interface FormState {
  baseUrl: string;
  apiKey: string;
  defaultModel: AgentModelEntry;
  modelAliases: Record<AgentModelAlias, AgentModelEntry>;
  permissionMode: string;
}

export function toForm(view: AgentSettingsView): FormState {
  return {
    baseUrl: view.baseUrl,
    apiKey: view.apiKey,
    defaultModel: { ...view.defaultModel },
    modelAliases: Object.fromEntries(
      MODEL_ALIASES.map(({ key }) => [key, { ...view.modelAliases[key] }]),
    ) as Record<AgentModelAlias, AgentModelEntry>,
    permissionMode: view.permissionMode,
  };
}

function sameModelEntry(a: AgentModelEntry, b: AgentModelEntry): boolean {
  return a.name === b.name && a.context === b.context;
}

/** 表单是否与已落盘的配置不同 */
export function isSettingsDirty(
  form: FormState,
  settings: AgentSettingsView,
): boolean {
  return (
    form.baseUrl !== settings.baseUrl ||
    form.apiKey !== settings.apiKey ||
    !sameModelEntry(form.defaultModel, settings.defaultModel) ||
    form.permissionMode !== settings.permissionMode ||
    MODEL_ALIASES.some(
      ({ key }) =>
        !sameModelEntry(form.modelAliases[key], settings.modelAliases[key]),
    )
  );
}
