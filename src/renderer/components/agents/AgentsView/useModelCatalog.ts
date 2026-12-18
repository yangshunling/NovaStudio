import { useCallback, useMemo, useRef, useState } from "react";
import type {
  AgentModelOption,
  AgentSettingsView,
} from "@shared/contracts/agent";
import { ipc } from "../../../lib/ipc";
import { toMessage } from "../../../lib/utils";
import { useT } from "../../../i18n";
import { CLAUDE_ID, MODEL_ALIASES } from "./form";
import type { FormState } from "./form";

/** 模型列表拉取与候选项：接入点（Base URL / Key）变化时刷新 */
export function useModelCatalog(
  form: FormState | null,
  settings: AgentSettingsView | null,
) {
  const t = useT();
  const [remoteModels, setRemoteModels] = useState<AgentModelOption[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  /** 接入点没有模型列表接口时的说明：不是错误，允许手动输入模型名 */
  const [modelsUnavailable, setModelsUnavailable] = useState<string | null>(
    null,
  );
  const [modelsError, setModelsError] = useState<string | null>(null);
  /** 只接受最后一次请求的结果，避免旧响应覆盖新列表 */
  const modelRequestRef = useRef(0);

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

  return { refreshModelList, modelNameOptions, modelListHint };
}
