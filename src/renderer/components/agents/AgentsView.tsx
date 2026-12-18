/**
 * Agent 平台 — Agent 本机配置的统一入口
 *
 * 当前只支持 Claude Code：
 * - 显示 Base URL / API Key / 默认模型 / 模型别名 / 默认权限
 * - 修改直接写回 ~/.claude/settings.json，Claude CLI 与 Nova 共用同一份配置
 * - 未安装时只展示安装引导：一键安装 + 实时日志 + 检测入口；
 *   先安装、后配置，未安装时不渲染任何配置项（URL / Key / 模型等）
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AlertCircle, ArrowUpCircle, Bot, CheckCircle2, Copy, Download, Eye, EyeOff, FolderOpen, KeyRound, RefreshCw, RotateCw, Save, ShieldCheck, Sparkles, Terminal } from "lucide-react";
import {
  AGENT_MODEL_ALIASES,
  type AgentInfo,
  type AgentModelAlias,
  type AgentModelEntry,
  type AgentModelOption,
  type AgentSettingsDraft,
  type AgentSettingsView,
} from "@shared/contracts/agent";
import { PERMISSION_MODE_OPTIONS } from "@shared/permission";
import { ipc } from "../../lib/ipc";
import { copyText } from "../../lib/clipboard";
import { useUnsavedGuard } from "../../lib/unsaved-guard";
import { useAgentSettingsStore } from "../../stores/agentSettings";
import { toMessage } from "../../lib/utils";
import { useChatStore } from "../../stores/chat";
import { confirmDialog } from "../../stores/confirm";
import { toast } from "../../stores/toast";
import { useAgentInstall } from "./useAgentInstall";
import type { AgentInstallState } from "./useAgentInstall";
import { useAgentUpgrade } from "./useAgentUpgrade";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { Pill } from "../ui/Pill";
import { Tooltip } from "../ui/Tooltip";
import { Collapsible } from "../ui/Collapsible";
import { OptionChips } from "../ui/OptionChips";
import { CARD_BASE } from "../asset/AssetUi";
import {
  ACCENT_CARD_BASE,
  ACCENT_TONES,
  AccentCardDecor,
  AccentIconTile,
} from "../ui/AccentSurface";
import { Combobox } from "../ui/Combobox";
import { Field, FORM_INPUT_CLASS, inputClass } from "../ui/Field";
import { Select } from "../ui/Select";
import { Page, PageHeader } from "../ui/Page";
import { EmptyState, ErrorState, LoadingState } from "../ui/EmptyState";
import { ListItem, ListPane } from "../ui/ListPane";
import { Spinner } from "../ui/Spinner";
import { useT } from "../../i18n";
import type { TranslationKey } from "@shared/i18n";

const CLAUDE_ID = "claude";
/** 配置页卡片统一表面与内边距 */
const SECTION_CARD_CLASS = `${CARD_BASE} scroll-mt-14`;
/** 头部状态卡的渐变表面（仅顶部卡片使用，其余分区保持静态表面） */
const STATUS_CARD_CLASS = `${ACCENT_CARD_BASE} p-card scroll-mt-14`;
/** 日志区最大高度 */
const LOG_MAX_HEIGHT_CLASS = "max-h-52";
/** 安装引导最小高度 */
const INSTALL_MIN_HEIGHT_CLASS = "min-h-[60vh]";

/** 模型名 / 上下文并排输入：不撑满宽度，避免上下文框把模型名挤没 */
const SPLIT_INPUT_CLASS = inputClass({ width: "auto" });

/** 别名来自共享契约：设置读写与 UI 共用同一份槽位列表 */
const MODEL_ALIASES: ReadonlyArray<{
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
function contextOptions(current: string, defaultLabel: string) {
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
const SECTION_NAV: ReadonlyArray<{
  id: "connection" | "models" | "permission" | "file" | "upgrade";
  labelKey: TranslationKey;
}> = [
  { id: "connection", labelKey: "agents.section.connection" },
  { id: "models", labelKey: "agents.section.models" },
  { id: "permission", labelKey: "agents.section.permission" },
  { id: "file", labelKey: "agents.section.file" },
  { id: "upgrade", labelKey: "agents.section.upgrade" },
];
type SectionId = (typeof SECTION_NAV)[number]["id"];

interface FormState {
  baseUrl: string;
  apiKey: string;
  defaultModel: AgentModelEntry;
  modelAliases: Record<AgentModelAlias, AgentModelEntry>;
  permissionMode: string;
}

function toForm(view: AgentSettingsView): FormState {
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
function isSettingsDirty(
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

export function AgentsView() {
  const t = useT();
  const agents = useChatStore((state) => state.agents);
  const detectAgents = useChatStore((state) => state.detectAgents);

  const [selectedId, setSelectedId] = useState<string>("");
  const [settings, setSettings] = useState<AgentSettingsView | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [detecting, setDetecting] = useState(false);
  /** 显式保存状态：idle=有未保存修改，saving=保存中，saved=已同步，error=失败 */
  const [saveState, setSaveState] = useState<
    "idle" | "saving" | "saved" | "error"
  >("saved");
  const [opening, setOpening] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [remoteModels, setRemoteModels] = useState<AgentModelOption[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  /** 接入点没有模型列表接口时的说明：不是错误，允许手动输入模型名 */
  const [modelsUnavailable, setModelsUnavailable] = useState<string | null>(
    null,
  );
  const [modelsError, setModelsError] = useState<string | null>(null);
  /** 只接受最后一次请求的结果，避免旧响应覆盖新列表 */
  const modelRequestRef = useRef(0);
  /** 始终读取最新表单 / 已落盘快照，避免回调闭包过期 */
  const formRef = useRef<FormState | null>(null);
  formRef.current = form;
  const settingsRef = useRef<AgentSettingsView | null>(null);
  settingsRef.current = settings;
  /** 进行中的保存；重复触发（按钮 / 关窗保存）复用同一次落盘 */
  const inFlightRef = useRef<Promise<boolean> | null>(null);
  const lastSaveErrorRef = useRef<string | null>(null);
  /** 模型列表只在接入点（Base URL / Key）真正变化时刷新 */
  const modelOriginRef = useRef<string | null>(null);
  /** 右侧配置区：滚动容器 + 当前分区 */
  const contentRef = useRef<HTMLDivElement>(null);
  const [activeSection, setActiveSection] = useState<SectionId>("connection");
  const scrollToSection = (id: SectionId) => {
    // 系统开启「减少动态效果」时用即时滚动，避免 JS smooth 绕过 CSS 规则
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    document
      .getElementById(`agent-${id}`)
      ?.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
    setActiveSection(id);
  };

  /** 滚动时高亮离顶部最近的分区 */
  const handleContentScroll = () => {
    const container = contentRef.current;
    if (!container) return;
    // 以容器顶部往下约 280px 作为「正在阅读」的分界，避免要等分区顶到
    // 吸顶导航下面才切换高亮
    const threshold =
      container.getBoundingClientRect().top +
      Math.min(280, container.clientHeight * 0.35);
    let current: SectionId = "connection";
    for (const item of SECTION_NAV) {
      const element = document.getElementById(`agent-${item.id}`);
      if (element && element.getBoundingClientRect().top <= threshold) {
        current = item.id;
      }
    }
    setActiveSection(current);
  };

  /** 按当前 Base URL / API Key 重新拉取模型列表 */
  const refreshModelList = useCallback(async () => {
    if (!form) return;
    const requestId = ++modelRequestRef.current;
    setModelsLoading(true);
    setModelsError(null);
    setModelsUnavailable(null);
    try {
      const result = await ipc.listAgentModels({
        agentId: CLAUDE_ID,
        baseUrl: form.baseUrl,
        apiKey: form.apiKey,
      });
      if (requestId !== modelRequestRef.current) return;
      setRemoteModels(result.models);
      setModelsUnavailable(result.unsupported ?? null);
    } catch (err) {
      if (requestId !== modelRequestRef.current) return;
      setRemoteModels([]);
      setModelsUnavailable(null);
      setModelsError(toMessage(err));
    } finally {
      if (requestId === modelRequestRef.current) setModelsLoading(false);
    }
  }, [form?.baseUrl, form?.apiKey]);

  useEffect(() => {
    if (selectedId || agents.length === 0) return;
    const preferred =
      agents.find((agent) => agent.id === CLAUDE_ID) ?? agents[0];
    setSelectedId(preferred.id);
  }, [agents, selectedId]);

  const selected = useMemo(
    () => agents.find((agent) => agent.id === selectedId) ?? agents[0],
    [agents, selectedId],
  );

  /** 版本检查 / 升级 / 实时日志：与配置表单无关，整块交给专用 hook */
  const upgrade = useAgentUpgrade({
    agentId: CLAUDE_ID,
    active: selected?.id === CLAUDE_ID && Boolean(selected.status.installed),
    installed: Boolean(selected?.status.installed),
    version: selected?.status.version,
    refreshAgents: detectAgents,
  });

  /** 未安装时的一键安装；成功后 detectAgents 会把状态切成「已安装」 */
  const install = useAgentInstall({
    agentId: CLAUDE_ID,
    refreshAgents: detectAgents,
  });

  /*
   * 加载 Claude 本机配置。
   *
   * 未安装时跳过：先安装、后配置。此时既没有可编辑的配置，也不该因为
   * 读取 settings.json 而提前创建配置目录。
   */
  useEffect(() => {
    if (selected?.id !== CLAUDE_ID || !selected.status.installed) {
      setSettings(null);
      setForm(null);
      setLoadError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    ipc
      .getAgentSettings(CLAUDE_ID)
      .then((view) => {
        if (cancelled) return;
        setSettings(view);
        setForm(toForm(view));
        setSaveState("saved");
        lastSaveErrorRef.current = null;
        // 写回共享快照：默认模型名、上下文窗口等读者立即跟上
        useAgentSettingsStore.getState().setView(CLAUDE_ID, view);
      })
      .catch((err) => {
        if (cancelled) return;
        setSettings(null);
        setForm(null);
        setLoadError(toMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selected?.id, selected?.status.installed]);

  // 接入点变化（首次加载 / 保存了新的 Base URL 或 Key）时拉一次模型列表。
  // 权限、模型别名等保存不应反复请求模型接口。
  useEffect(() => {
    if (!settings) return;
    const origin = `${settings.baseUrl}\u0000${settings.apiKey}`;
    if (modelOriginRef.current === origin) return;
    modelOriginRef.current = origin;
    void refreshModelList();
    // refreshModelList 依赖实时表单值，origin 只由已落盘配置决定
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings]);

  const dirty = useMemo(
    () => (form && settings ? isSettingsDirty(form, settings) : false),
    [settings, form],
  );

  const liveModelCount = useMemo(() => {
    if (!form) return 0;
    return new Set(
      [
        form.defaultModel.name,
        ...Object.values(form.modelAliases).map((entry) => entry.name),
      ]
        .map((name) => name.trim())
        .filter(Boolean),
    ).size;
  }, [form]);

  const modelNameOptions = useMemo(() => {
    // 远端列表优先；当前配置里已有但远端未返回的模型名也要保留，
    // 否则打开下拉时看不到当前值。
    const options = new Map<string, string>();
    for (const model of remoteModels) {
      options.set(
        model.id,
        model.displayName && model.displayName !== model.id
          ? `${model.displayName} (${model.id})`
          : model.id,
      );
    }
    if (settings) {
      for (const entry of [
        settings.defaultModel,
        ...MODEL_ALIASES.map(({ key }) => settings.modelAliases[key]),
      ]) {
        const name = entry.name.trim();
        if (name && !options.has(name)) options.set(name, name);
      }
    }
    return Array.from(options, ([value, label]) => ({ value, label }));
  }, [remoteModels, settings]);

  const modelListHint = modelsLoading
    ? t("agents.view.modelsLoading")
    : modelsUnavailable
      ? modelsUnavailable
      : modelsError
        ? t("agents.view.modelsError", { error: modelsError })
        : t("agents.view.modelsHint");

  const permissionOptions = useMemo(() => {
    if (!form) return [...PERMISSION_MODE_OPTIONS];
    return PERMISSION_MODE_OPTIONS.some(
      (option) => option.value === form.permissionMode,
    )
      ? [...PERMISSION_MODE_OPTIONS]
      : [
          {
            value: form.permissionMode,
            label: t("agents.view.permissionCustomLabel", {
              mode: form.permissionMode,
            }),
            description: t("agents.view.permissionCustomDesc"),
          },
          ...PERMISSION_MODE_OPTIONS,
        ];
  }, [form, t]);

  const refreshAgents = async () => {
    setDetecting(true);
    try {
      await detectAgents();
      toast.success(t("agents.toast.detected"));
    } catch (err) {
      toast.error(toMessage(err));
    } finally {
      setDetecting(false);
    }
  };

  const handleCopyInstall = async () => {
    if (!selected?.installCommand) return;
    const ok = await copyText(selected.installCommand);
    if (ok) toast.success(t("agents.toast.installCommandCopied"));
    else toast.error(t("agents.toast.copyFailed"));
  };

  const handleOpenConfig = async () => {
    if (!selected) return;
    if (!selected.configPath && !settings?.settingsPath) {
      toast.error(t("agents.toast.noConfigDir"));
      return;
    }
    setOpening(true);
    try {
      const opened = await ipc.openAgentConfigDir(selected.id);
      if (!opened) toast.error(t("agents.toast.configDirFailed"));
    } catch (err) {
      toast.error(toMessage(err));
    } finally {
      setOpening(false);
    }
  };

  const handleReload = async () => {
    if (selected?.id !== CLAUDE_ID) return;
    if (dirty) {
      const confirmed = await confirmDialog({
        title: t("agents.confirm.reloadTitle"),
        message: t("agents.confirm.reloadMessage"),
        confirmLabel: t("agents.confirm.reloadConfirm"),
        cancelLabel: t("common.cancel"),
        tone: "danger",
      });
      if (!confirmed) return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const view = await ipc.getAgentSettings(CLAUDE_ID);
      setSettings(view);
      setForm(toForm(view));
      setSaveState("saved");
      lastSaveErrorRef.current = null;
      useAgentSettingsStore.getState().setView(CLAUDE_ID, view);
      toast.success(t("agents.toast.reloaded"));
    } catch (err) {
      const message = toMessage(err);
      setLoadError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  /**
   * 显式保存：把当前表单写成 Claude 配置。
   *
   * 不再边输入边落盘：API Key 与模型别名直接写 Claude CLI 共享的
   * settings.json，输入中的半截值或误清空会立即影响 CLI 会话。
   * 现在只在用户点击「保存修改」（或退出确认里选保存）时写入。
   */
  const commit = useCallback(async (): Promise<boolean> => {
    const currentForm = formRef.current;
    const currentSettings = settingsRef.current;
    if (!currentForm || !currentSettings) return true;
    if (!isSettingsDirty(currentForm, currentSettings)) {
      setSaveState("saved");
      return true;
    }
    if (inFlightRef.current) return inFlightRef.current;

    setSaveState("saving");

    const draft: AgentSettingsDraft = {
      agentId: CLAUDE_ID,
      baseUrl: currentForm.baseUrl,
      apiKey:
        currentForm.apiKey === currentSettings.apiKey
          ? undefined
          : currentForm.apiKey,
      defaultModel: currentForm.defaultModel,
      modelAliases: currentForm.modelAliases,
      permissionMode: currentForm.permissionMode,
    };

    const run = (async (): Promise<boolean> => {
      try {
        const updated = await ipc.saveAgentSettings(draft);
        settingsRef.current = updated;
        setSettings(updated);
        useAgentSettingsStore.getState().setView(CLAUDE_ID, updated);
        lastSaveErrorRef.current = null;
        setSaveState(
          formRef.current && isSettingsDirty(formRef.current, updated)
            ? "idle"
            : "saved",
        );
        return true;
      } catch (err) {
        const message = toMessage(err);
        setSaveState("error");
        if (lastSaveErrorRef.current !== message) {
          lastSaveErrorRef.current = message;
          toast.error(message);
        }
        return false;
      } finally {
        inFlightRef.current = null;
      }
    })();
    inFlightRef.current = run;
    return run;
  }, []);

  /** 列出本次保存会清空的已有配置（保存前需要用户确认） */
  const pendingClears = useCallback((): string[] => {
    const currentForm = formRef.current;
    const currentSettings = settingsRef.current;
    if (!currentForm || !currentSettings) return [];
    const clears: string[] = [];
    if (
      currentSettings.hasApiKey &&
      currentForm.apiKey !== currentSettings.apiKey &&
      !currentForm.apiKey.trim()
    ) {
      clears.push("API Key");
    }
    if (
      currentSettings.defaultModel.name.trim() &&
      !currentForm.defaultModel.name.trim()
    ) {
      clears.push(t("agents.clear.defaultModel"));
    }
    for (const alias of MODEL_ALIASES) {
      if (
        currentSettings.modelAliases[alias.key].name.trim() &&
        !currentForm.modelAliases[alias.key].name.trim()
      ) {
        clears.push(t("agents.clear.modelAlias", { label: alias.label }));
      }
    }
    return clears;
  }, [t]);

  const handleSave = useCallback(async () => {
    if (!formRef.current || !settingsRef.current) return;
    const clears = pendingClears();
    if (clears.length > 0) {
      const confirmed = await confirmDialog({
        title: t("agents.confirm.clearTitle"),
        message: t("agents.confirm.clearMessage", {
          items: clears.map((item) => `· ${item}`).join("\n"),
        }),
        confirmLabel: t("agents.confirm.clearConfirm"),
        cancelLabel: t("agents.confirm.clearCancel"),
        tone: "danger",
      });
      if (!confirmed) return;
    }
    const ok = await commit();
    if (ok) toast.success(t("agents.toast.saved"));
  }, [commit, pendingClears, t]);

  const handleDiscard = useCallback(async () => {
    const currentForm = formRef.current;
    const currentSettings = settingsRef.current;
    if (
      !currentForm ||
      !currentSettings ||
      !isSettingsDirty(currentForm, currentSettings)
    ) {
      return;
    }
    const confirmed = await confirmDialog({
      title: t("agents.confirm.reloadTitle"),
      message: t("agents.confirm.discardMessage"),
      confirmLabel: t("agents.confirm.discardConfirm"),
      cancelLabel: t("agents.confirm.discardCancel"),
      tone: "danger",
    });
    if (!confirmed) return;
    setForm(toForm(currentSettings));
    setSaveState("saved");
    lastSaveErrorRef.current = null;
    toast.info(t("agents.toast.discarded"));
  }, [t]);

  /*
   * 有未保存修改时即登记：切页 / 关窗会提示，关窗确认框可选择「保存并退出」。
   */
  useUnsavedGuard({
    id: `agent-settings:${CLAUDE_ID}`,
    label: t("agents.unsaved.label"),
    dirty,
    save: commit,
  });

  const patchForm = (patch: Partial<FormState>) =>
    setForm((current) => (current ? { ...current, ...patch } : current));

  const patchDefaultModel = (patch: Partial<AgentModelEntry>) =>
    setForm((current) =>
      current
        ? {
            ...current,
            defaultModel: { ...current.defaultModel, ...patch },
          }
        : current,
    );

  const patchAlias = (key: AgentModelAlias, patch: Partial<AgentModelEntry>) =>
    setForm((current) =>
      current
        ? {
            ...current,
            modelAliases: {
              ...current.modelAliases,
              [key]: { ...current.modelAliases[key], ...patch },
            },
          }
        : current,
    );

  return (
    <Page>
      <PageHeader
        title={t("agents.page.title")}
        badge={
          selected && !selected.status.installed ? (
            <Pill variant="error">{t("agents.status.notInstalled")}</Pill>
          ) : loading ? (
            <Pill variant="neutral">{t("agents.status.loading")}</Pill>
          ) : dirty && saveState === "error" ? (
            <Button
              variant="dangerLink"
              size="xs"
              onClick={() => void handleSave()}
            >
              {t("agents.status.saveFailedRetry")}
            </Button>
          ) : saveState === "saving" ? (
            <Pill variant="neutral">{t("agents.status.saving")}</Pill>
          ) : dirty ? (
            <Pill variant="accent">{t("agents.status.unsaved")}</Pill>
          ) : (
            <Pill variant="neutral">{t("agents.status.synced")}</Pill>
          )
        }
        icon={<Bot className="h-4 w-4" />}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              icon={
                detecting ? (
                  <Spinner className="h-3.5 w-3.5" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )
              }
              onClick={refreshAgents}
              disabled={detecting || install.installing}
            >
              {t("agents.action.detect")}
            </Button>
            {/* 先安装、后配置：未安装时不出现任何配置操作 */}
            {selected?.status.installed && (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleDiscard()}
                  disabled={
                    !dirty || loading || saveState === "saving"
                  }
                >
                  {t("agents.action.discard")}
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Save className="h-3.5 w-3.5" />}
                  loading={saveState === "saving"}
                  onClick={() => void handleSave()}
                  disabled={!dirty || loading}
                >
                  {t("agents.action.save")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={
                    loading ? (
                      <Spinner className="h-3.5 w-3.5" />
                    ) : (
                      <RotateCw className="h-3.5 w-3.5" />
                    )
                  }
                  onClick={handleReload}
                  disabled={
                    loading ||
                    saveState === "saving" ||
                    selected?.id !== CLAUDE_ID
                  }
                >
                  {t("agents.action.refresh")}
                </Button>
              </>
            )}
          </div>
        }
      />

      <div className="flex min-h-0 flex-1">
          <ListPane title="Agent" count={agents.length}>
            {agents.length === 0 ? (
              <EmptyState
                size="compact"
                icon={<Terminal />}
                title={t("agents.empty.title")}
                description={t("agents.empty.desc")}
              />
            ) : (
              agents.map((agent) => (
                <ListItem
                  key={agent.id}
                  active={selected?.id === agent.id}
                  icon={<Bot className="h-4 w-4" />}
                  title={agent.displayName}
                  subtitle={
                    <span
                      className={
                        agent.status.installed
                          ? "text-success"
                          : "text-error"
                      }
                    >
                      {agent.status.installed
                        ? agent.status.version
                          ? t("agents.list.installedWithVersion", {
                              version: agent.status.version,
                            })
                          : t("agents.list.installed")
                        : t("agents.list.notInstalled")}
                    </span>
                  }
                  onClick={() => setSelectedId(agent.id)}
                />
              ))
            )}
          </ListPane>

          <section className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <div
              ref={contentRef}
              onScroll={handleContentScroll}
              className="min-h-0 flex-1 overflow-y-auto"
            >
              <div className="mx-auto max-w-4xl space-y-4 px-section pt-section pb-6">
                {!selected ? (
                  <EmptyAgent />
                ) : !selected.status.installed ? (
                  <AgentInstallView
                    agent={selected}
                    install={install}
                    onDetect={async () => {
                      install.reset();
                      await refreshAgents();
                    }}
                    detecting={detecting}
                    onCopy={handleCopyInstall}
                  />
                ) : loading ? (
                  <LoadingState text={t("agents.loading.settings")} className="h-60" />
                ) : loadError ? (
                  <ErrorState
                    title={t("agents.error.loadTitle")}
                    message={loadError}
                    description={t("agents.error.loadDesc")}
                    retryLabel={t("agents.action.reload")}
                    onRetry={handleReload}
                    className="mx-auto max-w-md py-20"
                  />
                ) : form && settings ? (
                  <>
                    <AgentStatusCard
                      agent={selected}
                      form={form}
                      hasApiKey={settings.hasApiKey}
                    />

                    <nav className="ui-glass-strong ui-ring sticky top-0 z-20 rounded-xl p-1">
                                           <OptionChips
                        mode="single"
                        items={SECTION_NAV.map((item) => ({
                          id: item.id,
                          label: t(item.labelKey),
                        }))}
                        selected={activeSection ?? ""}
                        onSelect={(id) => {
                          const next = SECTION_NAV.find((item) => item.id === id);
                          if (next) scrollToSection(next.id);
                        }}
                      />
                    </nav>

                    <SectionCard
                      id="agent-connection"
                      title={t("agents.connection.title")}
                      description={t("agents.connection.desc")}
                      icon={KeyRound}
                    >
                      <div className="space-y-4">
                        <Field
                          label="Base URL"
                          hint={t("agents.connection.baseUrlHint")}
                        >
                          <input
                            value={form.baseUrl}
                            onChange={(event) =>
                              patchForm({ baseUrl: event.target.value })
                            }
                            placeholder="https://api.anthropic.com"
                            spellCheck={false}
                            className={FORM_INPUT_CLASS}
                          />
                        </Field>

                        <Field
                          label="API Key"
                          hint={t("agents.connection.apiKeyHint")}
                        >
                          <div className="relative">
                            <input
                              type={showKey ? "text" : "password"}
                              value={form.apiKey}
                              onChange={(event) =>
                                patchForm({ apiKey: event.target.value })
                              }
                              placeholder={
                                settings.hasApiKey
                                  ? t("agents.connection.apiKeyConfigured")
                                  : t("agents.connection.apiKeyMissing")
                              }
                              spellCheck={false}
                              autoComplete="off"
                              className={`${FORM_INPUT_CLASS} pr-12`}
                            />
                            <IconButton
                              icon={
                                showKey ? (
                                  <EyeOff className="h-4 w-4" />
                                ) : (
                                  <Eye className="h-4 w-4" />
                                )
                              }
                              label={
                                showKey
                                  ? t("agents.connection.hideKey")
                                  : t("agents.connection.showKey")
                              }
                              size="xs"
                              tone="muted"
                              onClick={() => setShowKey((value) => !value)}
                              className="absolute right-1.5 top-1/2 -translate-y-1/2"
                            />
                          </div>
                        </Field>

                        <Field
                          label={t("agents.connection.defaultModel")}
                          hint={t("agents.connection.defaultModelHint", {
                            hint: modelListHint,
                          })}
                        >
                          <div className="flex items-center gap-2">
                            <Combobox
                              value={form.defaultModel.name}
                              onChange={(name) => patchDefaultModel({ name })}
                              options={modelNameOptions}
                              onOpen={refreshModelList}
                              placeholder={t("agents.connection.modelPlaceholder")}
                              aria-label={t("agents.connection.modelAria")}
                              className="min-w-0 flex-1"
                            />
                            <Select
                              value={form.defaultModel.context}
                              onChange={(context) =>
                                patchDefaultModel({ context })
                              }
                              options={contextOptions(
                                form.defaultModel.context,
                                t("agents.view.contextDefault"),
                              )}
                              aria-label={t("agents.connection.contextAria")}
                              className={`${SPLIT_INPUT_CLASS} w-28 shrink-0`}
                              minMenuWidth={120}
                            />
                          </div>
                        </Field>
                      </div>
                    </SectionCard>

                    <SectionCard
                      id="agent-models"
                      title={t("agents.models.title")}
                      description={t("agents.models.desc")}
                      icon={Sparkles}
                      action={
                        <Tooltip content={t("agents.models.dedupeTitle")}>
                          <span
                            tabIndex={0}
                            aria-label={t("agents.models.dedupeTitle")}
                            className="shrink-0 ui-type-sub tabular-nums text-text-muted"
                          >
                            {t("agents.models.configuredCount", {
                              count: liveModelCount,
                            })}
                          </span>
                        </Tooltip>
                      }
                    >
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {MODEL_ALIASES.map((alias) => (
                            <Field
                              key={alias.key}
                              label={alias.label}
                              hint={t("agents.models.aliasHint", {
                                env: alias.hint,
                              })}
                            >
                              <div className="flex items-center gap-2">
                                <Combobox
                                  value={form.modelAliases[alias.key].name}
                                  onChange={(name) =>
                                    patchAlias(alias.key, { name })
                                  }
                                  options={modelNameOptions}
                                  onOpen={refreshModelList}
                                  placeholder={t("agents.models.aliasPlaceholder")}
                                  aria-label={t("agents.models.aliasAria", {
                                    label: alias.label,
                                  })}
                                  className="min-w-0 flex-1"
                                />
                                <Select
                                  value={form.modelAliases[alias.key].context}
                                  onChange={(context) =>
                                    patchAlias(alias.key, { context })
                                  }
                                  options={contextOptions(
                                    form.modelAliases[alias.key].context,
                                    t("agents.view.contextDefault"),
                                  )}
                                  aria-label={t("agents.models.aliasContextAria", {
                                    label: alias.label,
                                  })}
                                  className={`${SPLIT_INPUT_CLASS} w-24 shrink-0`}
                                  minMenuWidth={120}
                                />
                              </div>
                            </Field>
                          ))}
                        </div>
                        <p className="ui-type-sub text-text-muted">
                          {t("agents.models.note")}
                        </p>
                      </div>
                    </SectionCard>

                    <SectionCard
                      id="agent-permission"
                      title={t("agents.permission.title")}
                      description={t("agents.permission.desc")}
                      icon={ShieldCheck}
                    >
                      <Field
                        label={t("agents.permission.modeLabel")}
                        hint={
                          permissionOptions.find(
                            (option) => option.value === form.permissionMode,
                          )?.description
                        }
                      >
                        <Select
                          value={form.permissionMode}
                          onChange={(value) =>
                            patchForm({ permissionMode: value })
                          }
                          className={FORM_INPUT_CLASS}
                          minMenuWidth={380}
                          options={permissionOptions}
                        />
                      </Field>
                    </SectionCard>

                    <SectionCard
                      id="agent-file"
                      title={t("agents.file.title")}
                      description={t("agents.file.desc")}
                      icon={FolderOpen}
                    >
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-input-bg px-3 py-2.5 ui-type-sub text-text-muted">
                        <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                        <span className="min-w-0 flex-1 break-all ui-type-code-sm">
                          {settings.settingsPath}
                        </span>
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={handleOpenConfig}
                          disabled={opening}
                          className="text-accent"
                          icon={
                            opening ? (
                              <Spinner className="h-3.5 w-3.5" />
                            ) : (
                              <FolderOpen className="h-3.5 w-3.5" />
                            )
                          }
                        >
                          {t("agents.file.openDir")}
                        </Button>
                      </div>
                      <p className="mt-2 ui-type-sub text-text-muted">
                        {settings.exists
                          ? t("agents.file.exists")
                          : t("agents.file.notCreated")}
                      </p>
                    </SectionCard>

                    <SectionCard
                      id="agent-upgrade"
                      title={t("agents.upgrade.title")}
                      description={t("agents.upgrade.desc")}
                      icon={ArrowUpCircle}
                      action={
                        upgrade.check?.updateAvailable ? (
                          <span className="shrink-0 ui-type-sub text-accent">
                            {t("agents.upgrade.available", {
                              version: upgrade.check.latestVersion ?? "",
                            })}
                          </span>
                        ) : undefined
                      }
                    >
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <VersionTile
                            label={t("agents.upgrade.currentVersion")}
                            value={selected.status.version ?? t("common.unknown")}
                          />
                          <VersionTile
                            label={t("agents.upgrade.latestVersion")}
                            value={
                              upgrade.checking
                                ? t("agents.upgrade.checking")
                                : upgrade.check?.latestVersion ?? t("common.unknown")
                            }
                          />
                        </div>

                        <p className="ui-type-sub text-text-muted">
                          {upgrade.statusText}
                        </p>

                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={
                              upgrade.checking ? (
                                <Spinner className="h-3.5 w-3.5" />
                              ) : (
                                <RefreshCw className="h-3.5 w-3.5" />
                              )
                            }
                            onClick={() => void upgrade.checkUpgrade(true)}
                            disabled={upgrade.checking || upgrade.upgrading}
                          >
                            {t("agents.upgrade.check")}
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            loading={upgrade.upgrading}
                            icon={<ArrowUpCircle className="h-3.5 w-3.5" />}
                            onClick={() => void upgrade.runUpgrade()}
                            disabled={upgrade.disabled}
                          >
                            {t("agents.upgrade.upgrade")}
                          </Button>
                          <span className="ui-type-sub text-text-muted">
                            {t("agents.upgrade.dontClose")}
                          </span>
                        </div>

                        {(upgrade.upgrading || upgrade.log) && (
                          <pre className={`${LOG_MAX_HEIGHT_CLASS} overflow-auto whitespace-pre-wrap break-all rounded-lg border border-border bg-input-bg px-3 py-2 ui-type-code text-text-secondary`}>
                            {upgrade.log || t("agents.upgrade.inProgress")}
                          </pre>
                        )}
                      </div>
                    </SectionCard>
                  </>
                ) : null}
              </div>
            </div>

          </section>
        </div>
    </Page>
  );
}

// ============================================================================
// 子组件
// ============================================================================

function AgentStatusCard({
  agent,
  form,
  hasApiKey,
}: {
  agent: AgentInfo;
  form: FormState;
  hasApiKey: boolean;
}) {
  const t = useT();
  const hasCustomEndpoint = form.baseUrl.trim() !== "";
  const modelLabel = form.defaultModel.name
    ? `${form.defaultModel.name}${
        form.defaultModel.context ? ` [${form.defaultModel.context}]` : ""
      }`
    : t("agents.statusCard.followDefault");

  const tone = ACCENT_TONES.accent;
  return (
    <section className={STATUS_CARD_CLASS}>
      <AccentCardDecor tone={tone} icon={Bot} />
      <div className="relative flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <div className="flex min-w-0 items-center gap-3">
          <AccentIconTile
            tone={tone}
            icon={Bot}
            className="h-10 w-10 rounded-xl"
            iconClassName="h-5 w-5"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate ui-type-heading text-text">
                {agent.displayName}
              </h2>
              <Pill variant={agent.status.installed ? "success" : "error"}>
                {agent.status.installed
                  ? t("agents.list.installed")
                  : t("agents.list.notInstalled")}
              </Pill>
            </div>
            <p className="mt-0.5 truncate ui-type-note text-text-muted">
              {agent.status.version
                ? t("agents.statusCard.versionMeta", {
                    version: agent.status.version,
                  })
                : t("agents.statusCard.meta")}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-8 gap-y-3">
          <StatusMetric
            label={t("agents.statusCard.endpoint")}
            value={
              hasCustomEndpoint
                ? t("agents.statusCard.endpointCustom")
                : t("agents.statusCard.endpointOfficial")
            }
          />
          <StatusMetric
            label="API Key"
            value={
              hasApiKey
                ? t("agents.statusCard.configured")
                : t("agents.statusCard.notConfigured")
            }
            tone={hasApiKey ? "success" : "muted"}
          />
          <StatusMetric
            label={t("agents.statusCard.defaultModel")}
            value={modelLabel}
          />
          <StatusMetric
            label={t("agents.statusCard.permissionMode")}
            value={form.permissionMode}
          />
        </div>
      </div>
    </section>
  );
}

function StatusMetric({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string;
  tone?: "default" | "success" | "muted";
}) {
  return (
    <div className="min-w-0">
      <div className="ui-type-sub text-text-muted">{label}</div>
      <Tooltip content={value}>
        <div
          tabIndex={0}
          aria-label={value}
          className={`mt-0.5 min-w-0 truncate ui-type-body font-medium ${
            tone === "success"
              ? "text-success"
              : tone === "muted"
                ? "text-text-muted"
                : "text-text"
          }`}
        >
          {value}
        </div>
      </Tooltip>
    </div>
  );
}

function VersionTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-input-bg px-3 py-2.5">
      <div className="ui-type-sub text-text-muted">{label}</div>
      <div className="mt-0.5 truncate ui-type-code font-medium tabular-nums text-text">
        {value}
      </div>
    </div>
  );
}

function SectionCard({
  id,
  title,
  description,
  icon: Icon,
  action,
  children,
}: {
  id?: string;
  title: string;
  description?: string;
  icon: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className={SECTION_CARD_CLASS}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center text-text-muted">
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 className="ui-type-title text-text">{title}</h2>
            {description && (
              <p className="mt-0.5 ui-type-note text-text-muted">
                {description}
              </p>
            )}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/**
 * 未安装态：安装引导卡片。
 *
 * 原则是「先安装、后配置」—— 这里不出现任何 URL / Key / 模型字段，
 * 安装并检测通过后，页面才切换到完整配置视图。
 */
function AgentInstallView({
  agent,
  install,
  onDetect,
  detecting,
  onCopy,
}: {
  agent: AgentInfo;
  install: AgentInstallState;
  onDetect: () => void | Promise<void>;
  detecting: boolean;
  onCopy: () => void;
}) {
  const t = useT();
  const [manualOpen, setManualOpen] = useState(false);
  const installed = Boolean(install.installedVersion);
  const busy = install.installing || detecting;

  return (
    <div className={`mx-auto flex ${INSTALL_MIN_HEIGHT_CLASS} w-full max-w-2xl flex-col justify-center py-2`}>
      <section className={`overflow-hidden ${SECTION_CARD_CLASS}`}>
        <div className="flex flex-col items-center text-center">
          <span className="relative grid h-12 w-12 place-items-center text-text-muted">
            <Bot className="h-6 w-6" />
            <span className="absolute -bottom-1.5 -right-1.5 grid h-7 w-7 place-items-center rounded-full border border-border bg-surface ">
              {installed ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-success" />
              ) : (
                <Download className="h-3.5 w-3.5 text-accent" />
              )}
            </span>
          </span>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <h2 className="ui-type-heading text-text">
              {installed
                ? t("agents.install.doneTitle", { name: agent.displayName })
                : t("agents.install.title", { name: agent.displayName })}
            </h2>
            <Pill variant={installed ? "accent" : "error"}>
              {installed
                ? t("agents.install.pendingDetect")
                : t("agents.install.notInstalled")}
            </Pill>
          </div>

          <p className="mt-2 max-w-lg ui-type-body text-text-secondary">
            {t("agents.install.desc", { name: agent.displayName })}
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <Button
              variant="primary"
              loading={install.installing}
              icon={<Download className="h-4 w-4" />}
              onClick={() => void install.runInstall()}
              disabled={install.installing}
            >
              {install.installing
                ? t("agents.install.installing")
                : installed
                  ? t("agents.install.reinstall")
                  : t("agents.install.installNow")}
            </Button>
            <Button
              variant="ghost"
              icon={
                detecting ? (
                  <Spinner className="h-4 w-4" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )
              }
              onClick={() => void onDetect()}
              disabled={busy}
            >
              {t("agents.install.redetect")}
            </Button>
          </div>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <InstallStep
            index={1}
            title={t("agents.install.step1.title")}
            description={t("agents.install.step1.desc")}
            state={installed ? "done" : "active"}
          />
          <InstallStep
            index={2}
            title={t("agents.install.step2.title")}
            description={t("agents.install.step2.desc")}
            state={installed ? "done" : install.installing ? "active" : "pending"}
          />
          <InstallStep
            index={3}
            title={t("agents.install.step3.title")}
            description={t("agents.install.step3.desc")}
            state={installed ? "active" : "pending"}
          />
        </div>

        {install.error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-error/30 bg-error-bg px-3.5 py-3 text-left">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-error" />
            <div className="min-w-0">
              <p className="ui-type-note font-medium text-error">
                {t("agents.install.notCompleted")}
              </p>
              <p className="mt-0.5 ui-type-sub text-text-secondary">
                {install.error}
              </p>
            </div>
          </div>
        )}

        {(install.installing || install.log) && (
          <div className="mt-4 overflow-hidden rounded-xl border border-border bg-input-bg text-left">
            <div className="flex items-center justify-between border-b border-border px-3 py-2">
              <span className="ui-type-sub font-medium text-text-muted">
                {t("agents.install.output")}
              </span>
              {install.installing && (
                <span className="flex items-center gap-1.5 ui-type-sub text-accent">
                  <Spinner className="h-3 w-3" />
                  {t("agents.install.inProgress")}
                </span>
              )}
            </div>
            <pre className={`${LOG_MAX_HEIGHT_CLASS} overflow-auto whitespace-pre-wrap break-all px-3 py-2.5 ui-type-code text-text-secondary`}>
              {install.log || t("agents.install.preparing")}
            </pre>
          </div>
        )}

        {agent.installCommand ? (
          <div className="mt-4 rounded-xl border border-border bg-input-bg/50 px-3.5 py-3 text-left">
            <button
              type="button"
              aria-expanded={manualOpen}
              onClick={() => setManualOpen((value) => !value)}
              className="flex w-full items-center gap-1.5 ui-type-note text-text-muted transition-colors hover:text-text"
            >
              <Terminal className="h-3.5 w-3.5" />
              {t("agents.install.manualToggle")}
            </button>
            <Collapsible open={manualOpen}>
              <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-border bg-surface px-inset py-2">
                <code className="min-w-0 flex-1 truncate ui-type-code text-text">
                  {agent.installCommand}
                </code>
                <Button
                  variant="ghost"
                  size="xs"
                  icon={<Copy className="h-3.5 w-3.5" />}
                  onClick={onCopy}
                >
                  {t("agents.install.copy")}
                </Button>
              </div>
              <p className="mt-2 ui-type-sub text-text-muted">
                {t("agents.install.manualHint")}
              </p>
            </Collapsible>
          </div>
        ) : (
          <p className="mt-4 text-left ui-type-note text-text-muted">
            {t("agents.install.docsHint", { name: agent.displayName })}
          </p>
        )}
      </section>

      <p className="mt-3 text-center ui-type-sub text-text-muted">
        {t("agents.install.networkHint")}
      </p>
    </div>
  );
}

function InstallStep({
  index,
  title,
  description,
  state,
}: {
  index: number;
  title: string;
  description: string;
  state: "active" | "done" | "pending";
}) {
  return (
    <div
      className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
        state === "active"
          ? "border-accent/40 bg-accent-soft/20"
          : "border-border bg-input-bg/50"
      }`}
    >
      <span
        className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border ui-type-sub font-medium ${
          state === "done"
            ? "border-success/30 text-success"
            : state === "active"
              ? "border-accent/40 text-accent"
              : "border-border text-text-muted"
        }`}
      >
        {state === "done" ? (
          <CheckCircle2 className="h-3.5 w-3.5" />
        ) : (
          index
        )}
      </span>
      <div className="min-w-0">
        <div className="ui-type-note font-medium text-text">{title}</div>
        <div className="mt-0.5 ui-type-sub text-text-muted">
          {description}
        </div>
      </div>
    </div>
  );
}

function EmptyAgent() {
  const t = useT();
  return (
    <EmptyState
      size="compact"
      icon={<Terminal />}
      title={t("agents.emptyAgent.title")}
      description={t("agents.emptyAgent.desc")}
    />
  );
}
