/**
 * 模型目录缓存（上下文窗口元数据）
 *
 * `/v1/models` 返回的模型条目里可能带 `context_window`（例如 196000 / 1M），
 * ModelSelector 拉取列表时顺手记下来，ContextGauge 在会话选中该模型时即可
 * 显示真实上限，而不是退回到 200k 默认值。
 *
 * 只存渲染层内存：重启后若会话有历史消息，CLI 的 usage.result 会带回
 * contextWindow；没有历史时用户打开一次模型下拉就会重新填充。
 */

import { create } from "zustand";
import type { AgentModelOption } from "@shared/contracts/agent";
import { splitModelContext } from "@shared/model-context";

/** agent 与模型基础名（不含 [1m] 后缀）→ 服务端报告的上下文窗口 */
export function modelCatalogKey(agentId: string, model: string): string {
  const { name } = splitModelContext(model);
  return `${agentId}\u0000${name}`;
}

interface ModelCatalogState {
  contextByModel: Record<string, number>;
  remember: (agentId: string, models: readonly AgentModelOption[]) => void;
}

const EMPTY: Record<string, number> = {};

export const useModelCatalogStore = create<ModelCatalogState>((set) => ({
  contextByModel: EMPTY,
  remember: (agentId, models) => {
    const updates: Record<string, number> = {};
    for (const model of models) {
      if (!model.contextWindow || model.contextWindow <= 0) continue;
      updates[modelCatalogKey(agentId, model.id)] = model.contextWindow;
    }
    if (Object.keys(updates).length === 0) return;
    set((state) => {
      let changed = false;
      const next = { ...state.contextByModel };
      for (const [key, value] of Object.entries(updates)) {
        if (next[key] !== value) {
          next[key] = value;
          changed = true;
        }
      }
      return changed ? { contextByModel: next } : state;
    });
  },
}));
