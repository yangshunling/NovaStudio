import type { ChatActions, ChatStoreDeps } from "./types";

export function createComposerActions(
  deps: ChatStoreDeps,
): Pick<
  ChatActions,
  "setDraft" | "usePromptInChat" | "consumePendingPrompt"
> {
  const { get, set } = deps;

  return {
    setDraft: (key, value) => {
      set((state) => {
        if ((state.draftsBySession[key] ?? "") === value) return state;
        if (!value) {
          if (!(key in state.draftsBySession)) return state;
          const draftsBySession = { ...state.draftsBySession };
          delete draftsBySession[key];
          return { draftsBySession };
        }
        return {
          draftsBySession: { ...state.draftsBySession, [key]: value },
        };
      });
    },

    usePromptInChat: (content) => {
      const text = content.trim();
      if (!text) return;
      set({ pendingPrompt: text, viewMode: "chat" });
    },

    consumePendingPrompt: () => {
      const pending = get().pendingPrompt;
      if (pending !== null) set({ pendingPrompt: null });
      return pending;
    },
  };
}
