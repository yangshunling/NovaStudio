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
import { Combobox } from "../ui/Combobox";
import { Field, FORM_INPUT_CLASS, inputClass } from "../ui/Field";
import { Select } from "../ui/Select";
import { Page, PageHeader } from "../ui/Page";
import { EmptyState, ErrorState, LoadingState } from "../ui/EmptyState";
import { ListItem, ListPane } from "../ui/ListPane";
import { Spinner } from "../ui/Spinner";

const CLAUDE_ID = "claude";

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
  { value: "", label: "默认" },
  { value: "200K", label: "200K" },
  { value: "1M", label: "1M" },
];

/** 当前值不在预设内时补进候选项，避免打开下拉时显示为空 */
function contextOptions(current: string) {
  const value = current.trim();
  if (!value || CONTEXT_OPTIONS.some((option) => option.value === value)) {
    return CONTEXT_OPTIONS;
  }
  return [...CONTEXT_OPTIONS, { value, label: value }];
}

/** 右侧配置区的分区锚点 */
const SECTION_NAV = [
  { id: "connection", label: "连接配置" },
  { id: "models", label: "模型配置" },
  { id: "permission", label: "默认权限" },
  { id: "file", label: "配置文件" },
  { id: "upgrade", label: "版本升级" },
] as const;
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
    ? "正在按当前 Base URL 与 API Key 获取模型列表…"
    : modelsUnavailable
      ? modelsUnavailable
      : modelsError
        ? `模型列表获取失败：${modelsError}`
        : "模型列表按当前 Base URL 与 API Key 动态获取；也可直接输入自定义模型名。";

  const permissionOptions = useMemo(() => {
    if (!form) return [...PERMISSION_MODE_OPTIONS];
    return PERMISSION_MODE_OPTIONS.some(
      (option) => option.value === form.permissionMode,
    )
      ? [...PERMISSION_MODE_OPTIONS]
      : [
          {
            value: form.permissionMode,
            label: `${form.permissionMode} (current)`,
            description: "配置文件中的自定义值",
          },
          ...PERMISSION_MODE_OPTIONS,
        ];
  }, [form]);

  const refreshAgents = async () => {
    setDetecting(true);
    try {
      await detectAgents();
      toast.success("已重新检测本机 Agent");
    } catch (err) {
      toast.error(toMessage(err));
    } finally {
      setDetecting(false);
    }
  };

  const handleCopyInstall = async () => {
    if (!selected?.installCommand) return;
    const ok = await copyText(selected.installCommand);
    if (ok) toast.success("安装命令已复制");
    else toast.error("复制失败，请手动选择命令");
  };

  const handleOpenConfig = async () => {
    if (!selected) return;
    if (!selected.configPath && !settings?.settingsPath) {
      toast.error("该 Agent 没有可打开的本机配置目录");
      return;
    }
    setOpening(true);
    try {
      const opened = await ipc.openAgentConfigDir(selected.id);
      if (!opened) toast.error("配置目录不存在或无法打开");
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
        title: "放弃未保存的修改？",
        message: "重新读取本机配置会用磁盘上的配置覆盖当前编辑内容。",
        confirmLabel: "放弃并重新读取",
        cancelLabel: "取消",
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
      toast.success("已重新读取本机配置");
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
      clears.push("默认模型");
    }
    for (const alias of MODEL_ALIASES) {
      if (
        currentSettings.modelAliases[alias.key].name.trim() &&
        !currentForm.modelAliases[alias.key].name.trim()
      ) {
        clears.push(`模型别名 ${alias.label}`);
      }
    }
    return clears;
  }, []);

  const handleSave = useCallback(async () => {
    if (!formRef.current || !settingsRef.current) return;
    const clears = pendingClears();
    if (clears.length > 0) {
      const confirmed = await confirmDialog({
        title: "确认清除已有配置？",
        message: `以下已有配置将被清空：\n${clears
          .map((item) => `· ${item}`)
          .join("\n")}`,
        confirmLabel: "清除并保存",
        cancelLabel: "返回修改",
        tone: "danger",
      });
      if (!confirmed) return;
    }
    const ok = await commit();
    if (ok) toast.success("配置已保存");
  }, [commit, pendingClears]);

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
      title: "放弃未保存的修改？",
      message: "尚未保存的配置修改会丢失。",
      confirmLabel: "放弃修改",
      cancelLabel: "继续编辑",
      tone: "danger",
    });
    if (!confirmed) return;
    setForm(toForm(currentSettings));
    setSaveState("saved");
    lastSaveErrorRef.current = null;
    toast.info("已放弃未保存的修改");
  }, []);

  /*
   * 有未保存修改时即登记：切页 / 关窗会提示，关窗确认框可选择「保存并退出」。
   */
  useUnsavedGuard({
    id: `agent-settings:${CLAUDE_ID}`,
    label: "Agent 配置",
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
        title="Agent 配置"
        hue="blue"
        badge={
          selected && !selected.status.installed ? (
            <span className="ui-type-sub text-error">未安装</span>
          ) : loading ? (
            <span className="ui-type-sub text-text-muted">读取中…</span>
          ) : dirty && saveState === "error" ? (
            <button
              type="button"
              onClick={() => void handleSave()}
              className="ui-type-sub text-error hover:underline"
            >
              保存失败 · 重试
            </button>
          ) : saveState === "saving" ? (
            <span className="ui-type-sub text-text-muted">保存中…</span>
          ) : dirty ? (
            <span className="ui-type-sub text-accent">未保存</span>
          ) : (
            <span className="ui-type-sub text-text-muted">已同步</span>
          )
        }
        icon={<Bot className="h-4 w-4" />}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              className=""
              icon={
                <RefreshCw
                  className={`h-3.5 w-3.5 ${detecting ? "animate-spin" : ""}`}
                />
              }
              onClick={refreshAgents}
              disabled={detecting || install.installing}
            >
              检测 Agent
            </Button>
            {/* 先安装、后配置：未安装时不出现任何配置操作 */}
            {selected?.status.installed && (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  className=""
                  onClick={() => void handleDiscard()}
                  disabled={
                    !dirty || loading || saveState === "saving"
                  }
                >
                  放弃修改
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  className=""
                  icon={<Save className="h-3.5 w-3.5" />}
                  loading={saveState === "saving"}
                  onClick={() => void handleSave()}
                  disabled={!dirty || loading}
                >
                  保存修改
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className=""
                  icon={
                    <RotateCw
                      className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                    />
                  }
                  onClick={handleReload}
                  disabled={
                    loading ||
                    saveState === "saving" ||
                    selected?.id !== CLAUDE_ID
                  }
                >
                  刷新配置
                </Button>
              </>
            )}
          </div>
        }
      />

      <div className="flex min-h-0 flex-1">
          <ListPane title="Agent" hue="blue" count={agents.length}>
            {agents.length === 0 ? (
              <EmptyState
                size="compact"
                icon={<Terminal />}
                title="尚未检测到 Claude Code"
                description="安装后点击「检测 Agent」，这里会显示可配置的 Agent。"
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
                          ? `已安装 · ${agent.status.version}`
                          : "已安装"
                        : "未安装"}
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
                  <LoadingState text="正在读取 Claude 本机配置" className="h-60" />
                ) : loadError ? (
                  <ErrorState
                    title="读取配置失败"
                    message={loadError}
                    description="请先修复 ~/.claude/settings.json 后重试。"
                    retryLabel="重新读取"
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

                    <nav className="ui-glass-strong ui-ring sticky top-0 z-20 flex flex-wrap items-center gap-1 rounded-xl p-1">
                      {SECTION_NAV.map((item) => {
                        const active = activeSection === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => scrollToSection(item.id)}
                            className={`rounded-lg px-3 py-1.5 ui-type-label transition-colors ${
                              active
                                ? "bg-surface text-text "
                                : "text-text-muted hover:text-text"
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </nav>

                    <SectionCard
                      id="agent-connection"
                      title="连接配置"
                      description="写入 Claude 本机 settings.json；Base URL 与 Key 同时供 Claude CLI 与 Nova 使用。"
                      icon={KeyRound}
                    >
                      <div className="space-y-4">
                        <Field
                          label="Base URL"
                          hint="留空使用 Anthropic 官方端点；使用第三方兼容服务时填写其根地址。"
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
                          hint="官方端点写入 ANTHROPIC_API_KEY，自定义端点写入 ANTHROPIC_AUTH_TOKEN；保存时按端点类型自动归位。"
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
                                  ? "已配置 API Key"
                                  : "未配置 API Key"
                              }
                              spellCheck={false}
                              autoComplete="off"
                              className={`${FORM_INPUT_CLASS} pr-12`}
                            />
                            <button
                              type="button"
                              onClick={() => setShowKey((value) => !value)}
                              title={showKey ? "隐藏密钥" : "显示密钥"}
                              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
                            >
                              {showKey ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                        </Field>

                        <Field
                          label="默认模型"
                          hint={`写入 ANTHROPIC_MODEL；${modelListHint}`}
                        >
                          <div className="flex items-center gap-2">
                            <Combobox
                              value={form.defaultModel.name}
                              onChange={(name) => patchDefaultModel({ name })}
                              options={modelNameOptions}
                              onOpen={refreshModelList}
                              placeholder="选择或输入模型名"
                              aria-label="默认模型名称"
                              className="min-w-0 flex-1"
                            />
                            <Select
                              value={form.defaultModel.context}
                              onChange={(context) =>
                                patchDefaultModel({ context })
                              }
                              options={contextOptions(form.defaultModel.context)}
                              aria-label="默认模型上下文"
                              className={`${SPLIT_INPUT_CLASS} w-28 shrink-0`}
                              minMenuWidth={120}
                            />
                          </div>
                        </Field>
                      </div>
                    </SectionCard>

                    <SectionCard
                      id="agent-models"
                      title="模型配置"
                      description="模型名与上下文分列选择；上下文（如 1M）会以 [1M] 形式追加到模型 ID。"
                      icon={Sparkles}
                      action={
                        <span
                          title="按基础模型名去重"
                          className="shrink-0 ui-type-sub tabular-nums text-text-muted"
                        >
                          已配置 {liveModelCount} 个模型
                        </span>
                      }
                    >
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {MODEL_ALIASES.map((alias) => (
                            <Field
                              key={alias.key}
                              label={alias.label}
                              hint={`${alias.hint} · 模型名 / 上下文`}
                            >
                              <div className="flex items-center gap-2">
                                <Combobox
                                  value={form.modelAliases[alias.key].name}
                                  onChange={(name) =>
                                    patchAlias(alias.key, { name })
                                  }
                                  options={modelNameOptions}
                                  onOpen={refreshModelList}
                                  placeholder="模型名"
                                  aria-label={`${alias.label} 模型名称`}
                                  className="min-w-0 flex-1"
                                />
                                <Select
                                  value={form.modelAliases[alias.key].context}
                                  onChange={(context) =>
                                    patchAlias(alias.key, { context })
                                  }
                                  options={contextOptions(
                                    form.modelAliases[alias.key].context,
                                  )}
                                  aria-label={`${alias.label} 上下文`}
                                  className={`${SPLIT_INPUT_CLASS} w-24 shrink-0`}
                                  minMenuWidth={120}
                                />
                              </div>
                            </Field>
                          ))}
                        </div>
                        <p className="ui-type-sub text-text-muted">
                          模型名写入 <code className="font-mono">_MODEL_NAME</code>；
                          上下文会追加到 <code className="font-mono">_MODEL</code>，
                          例如 <code className="font-mono">deepseek-flash[1M]</code>。
                          留空会移除对应配置。
                        </p>
                      </div>
                    </SectionCard>

                    <SectionCard
                      id="agent-permission"
                      title="默认权限"
                      description="写入 settings.json 的 permissions.defaultMode，作为聊天新会话的初始值；已开会话可在输入框工具栏按会话切换，切换不会写回本文件。工作流与自动化是无人值守运行，固定使用 bypassPermissions，不受此设置影响。"
                      icon={ShieldCheck}
                    >
                      <Field
                        label="权限模式"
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
                      title="配置文件"
                      description="Claude Code 与 Nova 共用同一份本机配置；保存后会直接写回该文件。"
                      icon={FolderOpen}
                    >
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-input-bg px-3 py-2.5 ui-type-sub text-text-muted">
                        <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                        <span
                          title={settings.settingsPath}
                          className="min-w-0 flex-1 break-all ui-type-code-sm"
                        >
                          {settings.settingsPath}
                        </span>
                        <button
                          type="button"
                          onClick={handleOpenConfig}
                          disabled={opening}
                          className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 ui-type-note text-accent transition-colors hover:bg-accent-soft disabled:opacity-50"
                        >
                          {opening ? (
                            <Spinner className="h-3.5 w-3.5" />
                          ) : (
                            <FolderOpen className="h-3.5 w-3.5" />
                          )}
                          <span className="text-accent">打开所在目录</span>
                        </button>
                      </div>
                      <p className="mt-2 ui-type-sub text-text-muted">
                        {settings.exists
                          ? "修改会直接写回该文件；Claude CLI 与 Nova 共用同一份配置。"
                          : "配置文件尚未创建，保存后会自动生成。"}
                      </p>
                    </SectionCard>

                    <SectionCard
                      id="agent-upgrade"
                      title="版本升级"
                      description="从 npm 获取最新版本号，优先用 Claude Code 自带的 update 命令升级；未生效时回退到 npm 全局安装。"
                      icon={ArrowUpCircle}
                      action={
                        upgrade.check?.updateAvailable ? (
                          <span className="shrink-0 ui-type-sub text-accent">
                            可升级到 {upgrade.check.latestVersion}
                          </span>
                        ) : undefined
                      }
                    >
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <VersionTile
                            label="当前版本"
                            value={selected.status.version ?? "未知"}
                          />
                          <VersionTile
                            label="最新版本"
                            value={
                              upgrade.checking
                                ? "检查中…"
                                : upgrade.check?.latestVersion ?? "未知"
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
                            className=""
                            icon={
                              <RefreshCw
                                className={`h-3.5 w-3.5 ${
                                  upgrade.checking ? "animate-spin" : ""
                                }`}
                              />
                            }
                            onClick={() => void upgrade.checkUpgrade(true)}
                            disabled={upgrade.checking || upgrade.upgrading}
                          >
                            检查更新
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            className=""
                            loading={upgrade.upgrading}
                            icon={<ArrowUpCircle className="h-3.5 w-3.5" />}
                            onClick={() => void upgrade.runUpgrade()}
                            disabled={upgrade.disabled}
                          >
                            升级到最新版本
                          </Button>
                          <span className="ui-type-sub text-text-muted">
                            升级期间请勿关闭 Nova。
                          </span>
                        </div>

                        {(upgrade.upgrading || upgrade.log) && (
                          <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-border bg-input-bg px-3 py-2 ui-type-code text-text-secondary">
                            {upgrade.log || "正在升级…"}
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
  const hasCustomEndpoint = form.baseUrl.trim() !== "";
  const modelLabel = form.defaultModel.name
    ? `${form.defaultModel.name}${
        form.defaultModel.context ? ` [${form.defaultModel.context}]` : ""
      }`
    : "跟随默认";

  return (
    <section className="relative overflow-hidden rounded-xl border border-border bg-surface-2/40 p-4">
      <div className="relative flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center text-text-muted">
            <Bot className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate ui-type-heading text-text">
                {agent.displayName}
              </h2>
              <span
                className={`ui-type-sub ${
                  agent.status.installed ? "text-success" : "text-error"
                }`}
              >
                {agent.status.installed ? "已安装" : "未安装"}
              </span>
            </div>
            <p className="mt-0.5 truncate ui-type-note text-text-muted">
              {agent.status.version ? `版本 ${agent.status.version} · ` : ""}
              配置与 Claude CLI 共用
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-8 gap-y-3">
          <StatusMetric
            label="端点"
            value={hasCustomEndpoint ? "自定义" : "官方默认"}
          />
          <StatusMetric
            label="API Key"
            value={hasApiKey ? "已配置" : "未配置"}
            tone={hasApiKey ? "success" : "muted"}
          />
          <StatusMetric label="默认模型" value={modelLabel} />
          <StatusMetric label="权限模式" value={form.permissionMode} />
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
      <div
        className={`mt-0.5 max-w-[150px] truncate ui-type-body font-medium ${
          tone === "success"
            ? "text-success"
            : tone === "muted"
              ? "text-text-muted"
              : "text-text"
        }`}
        title={value}
      >
        {value}
      </div>
    </div>
  );
}

function VersionTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-input-bg px-3 py-2.5">
      <div className="ui-type-sub text-text-muted">{label}</div>
      <div
        title={value}
        className="mt-0.5 truncate font-mono text-body font-medium tabular-nums text-text"
      >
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
    <section
      id={id}
      className="scroll-mt-14 rounded-xl border border-border bg-surface-2/40 p-4"
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center text-text-muted">
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 className="ui-type-body font-medium text-text">{title}</h2>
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
  const installed = Boolean(install.installedVersion);
  const busy = install.installing || detecting;

  return (
    <div className="mx-auto flex min-h-[60vh] w-full max-w-2xl flex-col justify-center py-2">
      <section className="relative overflow-hidden rounded-xl border border-border bg-surface-2/40 p-6">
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
                ? `${agent.displayName} 安装完成`
                : `安装 ${agent.displayName}`}
            </h2>
            <span
              className={`ui-type-sub ${
                installed ? "text-accent" : "text-error"
              }`}
            >
              {installed ? "待检测" : "未安装"}
            </span>
          </div>

          <p className="mt-2 max-w-lg ui-type-body text-text-secondary">
            Nova 通过本机 {agent.displayName} 命令行运行。安装并检测通过后，
            才会显示连接、模型与权限等配置。
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <Button
              variant="primary"
              className=""
              loading={install.installing}
              icon={<Download className="h-4 w-4" />}
              onClick={() => void install.runInstall()}
              disabled={install.installing}
            >
              {install.installing
                ? "正在安装…"
                : installed
                  ? "重新安装"
                  : "立即安装"}
            </Button>
            <Button
              variant="ghost"
              className=""
              icon={
                <RefreshCw
                  className={`h-4 w-4 ${detecting ? "animate-spin" : ""}`}
                />
              }
              onClick={() => void onDetect()}
              disabled={busy}
            >
              重新检测
            </Button>
          </div>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <InstallStep
            index={1}
            title="安装命令行"
            description="自动执行 npm 全局安装"
            state={installed ? "done" : "active"}
          />
          <InstallStep
            index={2}
            title="自动检测"
            description="安装完成立即识别版本"
            state={installed ? "done" : install.installing ? "active" : "pending"}
          />
          <InstallStep
            index={3}
            title="配置模型与密钥"
            description="检测通过后才显示配置"
            state={installed ? "active" : "pending"}
          />
        </div>

        {install.error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-error/30 bg-error-bg/40 px-3.5 py-3 text-left">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-error" />
            <div className="min-w-0">
              <p className="ui-type-note font-medium text-error">安装未完成</p>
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
                安装输出
              </span>
              {install.installing && (
                <span className="flex items-center gap-1.5 ui-type-sub text-accent">
                  <Spinner className="h-3 w-3" />
                  进行中
                </span>
              )}
            </div>
            <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-all px-3 py-2.5 ui-type-code text-text-secondary">
              {install.log || "正在准备安装…"}
            </pre>
          </div>
        )}

        {agent.installCommand ? (
          <details className="mt-4 rounded-xl border border-border bg-input-bg/50 px-3.5 py-3 text-left">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 ui-type-note text-text-muted transition-colors hover:text-text [&::-webkit-details-marker]:hidden">
              <Terminal className="h-3.5 w-3.5" />
              或手动执行安装命令
            </summary>
            <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-border bg-surface px-inset py-2">
              <code className="min-w-0 flex-1 truncate ui-type-code text-text">
                {agent.installCommand}
              </code>
              <button
                type="button"
                onClick={onCopy}
                className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 ui-type-note text-accent transition-colors hover:bg-accent-soft"
              >
                <Copy className="h-3.5 w-3.5" />
                复制
              </button>
            </div>
            <p className="mt-2 ui-type-sub text-text-muted">
              在终端执行后点击「重新检测」；若仍检测不到，请重启 Nova
              以刷新 PATH。
            </p>
          </details>
        ) : (
          <p className="mt-4 text-left ui-type-note text-text-muted">
            请参考 {agent.displayName} 的官方文档完成安装。
          </p>
        )}
      </section>

      <p className="mt-3 text-center ui-type-sub text-text-muted">
        安装需要联网。公司网络受限时，可展开「手动执行安装命令」在终端完成。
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
  return (
    <EmptyState
      size="compact"
      icon={<Terminal />}
      title="没有可展示的 Claude Code"
      description="安装 Claude Code 后点击「检测 Agent」。"
    />
  );
}
