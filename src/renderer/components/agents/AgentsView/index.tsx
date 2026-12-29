/**
 * Agent 平台 — Agent 本机配置的统一入口
 *
 * Claude Code 支持完整配置表单：
 * - 显示 Base URL / API Key / 默认模型 / 默认推理档位 / 默认权限
 * - 修改直接写回 ~/.claude/settings.json，CLI 与 Nova 共用同一份配置
 * - 未安装时只展示安装引导：一键安装 + 实时日志 + 检测入口；
 *   先安装、后配置，未安装时不渲染任何配置项（URL / Key / 模型等）
 *
 * 其余 Agent（如 DeepSeek Harness）的本机配置由它自身管理，
 * 已安装时以只读信息页（AgentReadonlyPane）展示配置位置与运行摘要。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AgentModelEntry,
  AgentSettingsDraft,
  AgentSettingsView,
} from "@shared/contracts/agent";
import { getPermissionModeOptions } from "@shared/permission";
import { ipc } from "../../../lib/ipc";
import { copyText } from "../../../lib/clipboard";
import { useUnsavedGuard } from "../../../lib/unsaved-guard";
import { useAgentSettingsStore } from "../../../stores/agentSettings";
import { useAppSettingsStore } from "../../../hooks/useAppSettings";
import { toMessage } from "../../../lib/utils";
import { useChatStore } from "../../../stores/chat";
import { confirmDialog } from "../../../stores/confirm";
import { toast } from "../../../stores/toast";
import { useAgentInstall } from "../useAgentInstall";
import { useAgentUpgrade } from "../useAgentUpgrade";
import { OptionChips } from "../../ui/OptionChips";
import { Page } from "../../ui/Page";
import { ErrorState, LoadingState } from "../../ui/EmptyState";
import { useT } from "../../../i18n";
import { AgentsPageHeader } from "./AgentsPageHeader";
import { AgentListPane } from "./AgentListPane";
import { AgentStatusCard } from "./AgentStatusCard";
import { AgentInstallView } from "./AgentInstallView";
import { AgentReadonlyPane } from "./AgentReadonlyPane";
import { EmptyAgent } from "./EmptyAgent";
import { SettingsSections } from "./SettingsSections";
import { useModelCatalog } from "./useModelCatalog";
import { useSectionScroll } from "./useSectionScroll";
import {
  CLAUDE_ID,
  SECTION_NAV,
  isSettingsDirty,
  toForm,
} from "./form";
import type { FormState } from "./form";

export function AgentsView() {
  const locale = useAppSettingsStore((s) => s.language);
  const t = useT();
  const agents = useChatStore((state) => state.agents);
  const detectAgents = useChatStore((state) => state.detectAgents);
  const selectedAgentId = useChatStore((state) => state.selectedAgentId);
  const selectAgent = useChatStore((state) => state.selectAgent);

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
  const [showKey, setShowKey] = useState(false);
  const [opening, setOpening] = useState(false);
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
  const {
    contentRef,
    activeSection,
    scrollToSection,
    handleContentScroll,
  } = useSectionScroll();

  const { refreshModelList, modelNameOptions, modelListHint } =
    useModelCatalog(form, settings);

  useEffect(() => {
    if (selectedId || agents.length === 0) return;
    const preferred =
      agents.find((agent) => agent.id === CLAUDE_ID) ?? agents[0];
    setSelectedId(preferred.id);
  }, [agents, selectedId]);

  /*
   * 打开 Agent 配置页时兜底补检一次：启动检测还没出结果、或上次检测恰逢
   * CLI 冷启动慢被误判「未安装」时，自动重新检测（主进程会合并并发探测），
   * 不需要用户手动点「检测 Agent」。
   */
  const autoDetectRef = useRef(false);
  useEffect(() => {
    if (autoDetectRef.current) return;
    if (agents.length > 0 && agents.some((agent) => agent.status.installed)) {
      return;
    }
    autoDetectRef.current = true;
    setDetecting(true);
    detectAgents()
      .catch(() => {
        // 检测失败时仍展示未安装引导与手动检测入口
      })
      .finally(() => setDetecting(false));
  }, [agents, detectAgents]);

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
        if (!view) {
          throw new Error(
            t("agents.error.unsupportedEditSettings", { agentId: CLAUDE_ID }),
          );
        }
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
  // 权限、默认模型等保存不应反复请求模型接口。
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

  const permissionOptions = useMemo(() => {
    const base = getPermissionModeOptions(locale);
    if (!form) return [...base];
    return base.some((option) => option.value === form.permissionMode)
      ? [...base]
      : [
          {
            value: form.permissionMode,
            label: t("agents.view.permissionCustomLabel", {
              mode: form.permissionMode,
            }),
            description: t("agents.view.permissionCustomDesc"),
          },
          ...base,
        ];
  }, [form, t, locale]);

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

  /**
   * 「默认 Agent」开关：
   * - 打开：把选中的 Agent 设为默认执行器（写 defaultAgent）；
   * - 关闭：清空默认，回退「Agent 配置列表第一个已安装的 Agent」。
   * 同一份设置驱动：数字员工（子 Agent）未指定执行器时的执行器、工作流节点
   * 默认执行器、Issues 执行人兜底，以及聊天新会话的初始选中项。
   */
  const handleToggleDefault = useCallback(
    async (checked: boolean) => {
      if (!selected) return;
      if (checked) {
        selectAgent(selected.id);
        return;
      }
      try {
        await ipc.setSettings({ defaultAgent: "" });
        const fallback =
          agents.find((agent) => agent.status.installed)?.id ?? "";
        useChatStore.setState({ selectedAgentId: fallback });
      } catch (err) {
        toast.error(toMessage(err));
      }
    },
    [agents, selectAgent, selected],
  );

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
      if (!view) {
        throw new Error(
          t("agents.error.unsupportedEditSettings", { agentId: CLAUDE_ID }),
        );
      }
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
   * 不再边输入边落盘：API Key 与默认模型直接写 Claude CLI 共享的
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
      effortLevel: currentForm.effortLevel,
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
    if (
      currentSettings.effortLevel.trim() &&
      !currentForm.effortLevel.trim()
    ) {
      clears.push(t("agents.clear.effortLevel"));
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

  const isDefaultAgent =
    Boolean(selected) && selected?.id === selectedAgentId;
  const defaultAgentName = agents.find(
    (agent) => agent.id === selectedAgentId,
  )?.displayName;

  return (
    <Page>
      <AgentsPageHeader
        selected={selected}
        loading={loading}
        dirty={dirty}
        saveState={saveState}
        detecting={detecting}
        installing={install.installing}
        defaultAgentName={defaultAgentName}
        onDetect={refreshAgents}
        onDiscard={handleDiscard}
        onSave={handleSave}
        onReload={handleReload}
      />

      <div className="flex min-h-0 flex-1">
        <AgentListPane
          agents={agents}
          selected={selected}
          defaultAgentId={selectedAgentId}
          onSelect={setSelectedId}
        />

        <section className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div
            ref={contentRef}
            onScroll={handleContentScroll}
            className="min-h-0 flex-1 overflow-y-auto"
          >
            <div className="mx-auto w-full max-w-4xl space-y-stack p-page">
              {!selected ? (
                detecting ? (
                  <LoadingState
                    text={t("agents.status.detecting")}
                    className="h-60"
                  />
                ) : (
                  <EmptyAgent />
                )
              ) : !selected.status.installed ? (
                detecting ? (
                  <LoadingState
                    text={t("agents.status.detecting")}
                    className="h-60"
                  />
                ) : (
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
                )
              ) : selected.id !== CLAUDE_ID ? (
                /* 非 Claude Agent：没有本机配置编辑表单，只读展示配置位置与运行摘要 */
                <AgentReadonlyPane
                  agent={selected}
                  opening={opening}
                  onOpenConfig={handleOpenConfig}
                  isDefault={isDefaultAgent}
                  onDefaultChange={(checked) =>
                    void handleToggleDefault(checked)
                  }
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
                    isDefault={isDefaultAgent}
                    onDefaultChange={(checked) =>
                      void handleToggleDefault(checked)
                    }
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

                  <SettingsSections
                    selected={selected}
                    form={form}
                    settings={settings}
                    modelNameOptions={modelNameOptions}
                    modelListHint={modelListHint}
                    refreshModelList={refreshModelList}
                    permissionOptions={permissionOptions}
                    patchForm={patchForm}
                    patchDefaultModel={patchDefaultModel}
                    showKey={showKey}
                    onToggleShowKey={() => setShowKey((value) => !value)}
                    upgrade={upgrade}
                  />
                </>
              ) : null}
            </div>
          </div>
        </section>
      </div>
    </Page>
  );
}
