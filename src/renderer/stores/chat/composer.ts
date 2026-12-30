import type { ChatActions, ChatStoreDeps } from "./types";

export function createComposerActions(
  deps: ChatStoreDeps,
): Pick<ChatActions, "usePromptInChat" | "consumePendingPrompt"> {
  const { get, set } = deps;

  return {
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
