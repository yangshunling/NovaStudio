/**
 * 数字员工「运行时」页签
 *
 * 配置数字员工（子 Agent）的执行参数：
 * - Agent 执行器：暂不支持修改，默认取「Agent 配置」列表里的第一个；
 * - 模型切换：员工发言时使用的模型（可输入自定义模型 ID，留空跟随默认）；
 * - 推理档位：透传给 Agent CLI 的推理力度（空 = 不指定）。
 *
 * 与团队上的 Agent 无关：团队上的 Agent 是主 Agent（协调者）的执行器。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Combobox } from "../ui/Combobox";
import type { ComboboxOption } from "../ui/Combobox";
import { Field } from "../ui/Field";
import { Select } from "../ui/Select";
import type { SelectOption } from "../ui/Select";
import { useChatStore } from "../../stores/chat";
import { useAgentSettings } from "../../stores/agentSettings";
import { ipc } from "../../lib/ipc";
import { useT } from "../../i18n";
import { EFFORT_LEVELS } from "@shared/effort";
import type { AgentModelOption } from "@shared/contracts/agent";
import type { DigitalEmployeeDraft } from "@shared/types";

/** 设置里的模型条目 → CLI 认识的完整 ID（与 ModelSelector 的拼法一致） */
function entryLabel(entry: { name: string; context: string }): string {
  const name = entry.name.trim();
  if (!name) return "";
  return entry.context ? `${name}[${entry.context}]` : name;
}

export function RuntimeTab({
  draft,
  update,
}: {
  draft: DigitalEmployeeDraft;
  update: (fields: Partial<DigitalEmployeeDraft>) => void;
}) {
  const t = useT();
  const agents = useChatStore((s) => s.agents);
  const selectedAgentId = useChatStore((s) => s.selectedAgentId);

  /*
   * 执行器：员工未显式配置（空）时取默认 Agent 执行器（聊天同步的
   * selectedAgentId，即设置 defaultAgent；未设置时回退列表第一个）；
   * 该控件当前只读，仅展示默认值。
   */
  const executorId = draft.agentId.trim() || selectedAgentId || agents[0]?.id || "";
  const settings = useAgentSettings(executorId || null);

  const [remoteModels, setRemoteModels] = useState<AgentModelOption[]>([]);
  const requestRef = useRef(0);

  /**
   * 展开模型下拉时按当前接入点拉一次模型列表；失败不阻断（可手动输入模型 ID）。
   * Claude 用本机 settings 的接入点参数；其它 Agent（如 dsh）由 provider 自带
   * 模型目录，传入空接入点即可。
   */
  const refreshRemoteModels = useCallback(() => {
    if (!executorId) return;
    const requestId = ++requestRef.current;
    const request = settings
      ? ipc.listAgentModels({
          agentId: executorId,
          baseUrl: settings.baseUrl,
          apiKey: settings.apiKey,
          authMode: settings.authMode,
          customHeaders: settings.customHeaders,
        })
      : ipc.listAgentModels({ agentId: executorId, baseUrl: "", apiKey: "" });
    request
      .then((result) => {
        if (requestId === requestRef.current) setRemoteModels(result.models);
      })
      .catch(() => {
        if (requestId === requestRef.current) setRemoteModels([]);
      });
  }, [executorId, settings]);

  // 切换员工 / 执行器（或接入点变化）时清掉旧列表并重新拉取：
  // 打开抽屉就拿到模型能力（推理档位联动要用），不必等展开下拉
  useEffect(() => {
    setRemoteModels([]);
    refreshRemoteModels();
  }, [refreshRemoteModels]);

  /** 当前所选模型的能力信息（来自远端模型目录；自定义模型 / 未加载时为 undefined） */
  const selectedModel = useMemo(() => {
    const current = draft.model.trim();
    if (!current) return undefined;
    return remoteModels.find((model) => model.id === current);
  }, [remoteModels, draft.model]);
  /** 模型声明的推理档位能力：undefined = 未知（不约束）；[] = 不支持 */
  const supportedEfforts = selectedModel?.reasoningEfforts;
  const reasoningUnsupported =
    supportedEfforts !== undefined && supportedEfforts.length === 0;

  /** 模型与推理档位联动：切到不支持 / 不包含当前档位的模型时清空已选档位 */
  const handleModelChange = (next: string) => {
    update({ model: next });
    const target = remoteModels.find((model) => model.id === next);
    const supported = target?.reasoningEfforts;
    const current = draft.reasoningEffort.trim();
    if (supported !== undefined && current && !supported.includes(current)) {
      update({ reasoningEffort: "" });
    }
  };

  /*
   * 模型明确不支持推理档位时，把草稿里残留的旧档位清掉：
   * 下拉此时显示为「默认」且禁用，草稿若还留着旧值，保存会把界面上
   * 已不可见的档位悄悄写回库，下次请求又被带上。
   */
  useEffect(() => {
    if (reasoningUnsupported && draft.reasoningEffort) {
      update({ reasoningEffort: "" });
    }
  }, [reasoningUnsupported, draft.reasoningEffort, update]);

  const executorOptions: SelectOption[] = useMemo(
    () => agents.map((agent) => ({ value: agent.id, label: agent.displayName })),
    [agents],
  );

  const modelOptions: ComboboxOption[] = useMemo(() => {
    const options = new Map<string, string>();
    options.set("", t("assets.emp.runtime.modelPlaceholder"));
    // Agent 配置里的模型（默认模型 + 别名）优先，远端列表补齐未列出的条目
    if (settings) {
      for (const entry of [
        settings.defaultModel,
        ...Object.values(settings.modelAliases),
      ]) {
        const label = entryLabel(entry);
        if (label && !options.has(label)) options.set(label, label);
      }
    }
    for (const model of remoteModels) {
      if (!options.has(model.id)) {
        options.set(
          model.id,
          model.displayName && model.displayName !== model.id
            ? `${model.displayName} (${model.id})`
            : model.id,
        );
      }
    }
    // 当前已选模型不在候选项里时补一行，避免显示成空
    const current = draft.model.trim();
    if (current && !options.has(current)) options.set(current, current);
    return Array.from(options, ([value, label]) => ({ value, label }));
  }, [settings, remoteModels, draft.model, t]);

  const effortOptions: SelectOption[] = useMemo(() => {
    const values =
      supportedEfforts === undefined
        ? EFFORT_LEVELS
        : EFFORT_LEVELS.filter((value) =>
            supportedEfforts.includes(value),
          );
    return [
      { value: "", label: t("assets.emp.runtime.effortDefault") },
      ...values.map((value) => ({ value, label: value })),
    ];
  }, [supportedEfforts, t]);

  return (
    <div className="space-y-5">
      <Field
        label={t("assets.emp.runtime.agent")}
        hint={t("assets.emp.runtime.agentHint")}
      >
        <Select
          value={executorId}
          onChange={(next) => update({ agentId: next })}
          options={executorOptions}
          disabled
          placeholder={t("assets.emp.runtime.agentPlaceholder")}
          aria-label={t("assets.emp.runtime.agent")}
          className="ui-ring h-control w-full rounded-lg bg-input-bg px-2.5 text-text ui-type-body disabled:opacity-60"
          minMenuWidth={220}
        />
      </Field>

      <Field
        label={t("assets.emp.runtime.model")}
        hint={t("assets.emp.runtime.modelHint")}
      >
        <Combobox
          value={draft.model}
          onChange={handleModelChange}
          options={modelOptions}
          placeholder={t("assets.emp.runtime.modelPlaceholder")}
          onOpen={refreshRemoteModels}
          aria-label={t("assets.emp.runtime.model")}
        />
      </Field>

      <Field
        label={t("assets.emp.runtime.effort")}
        hint={
          reasoningUnsupported
            ? t("assets.emp.runtime.effortUnsupported")
            : t("assets.emp.runtime.effortHint")
        }
      >
        <Select
          value={reasoningUnsupported ? "" : draft.reasoningEffort}
          onChange={(next) => update({ reasoningEffort: next })}
          options={effortOptions}
          disabled={reasoningUnsupported}
          placeholder={t("assets.emp.runtime.effortDefault")}
          aria-label={t("assets.emp.runtime.effort")}
          className="ui-ring h-control w-full rounded-lg bg-input-bg px-2.5 text-text ui-type-body disabled:opacity-60"
          minMenuWidth={180}
        />
      </Field>
    </div>
  );
}
