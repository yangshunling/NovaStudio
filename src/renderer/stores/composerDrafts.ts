/**
 * 输入区未发送附件（图片 / 引用标签）按草稿隔离的存储。
 *
 * 正文草稿已经按会话保存在 chat store 的 draftsBySession 里；但待发送图片
 * 与 @ 引用此前是组件局部 state，切换会话即被清空——用户切去看一眼别处
 * 再回来，正文还在，附件却没了。这里把它们也按 draftKey 存起来，与正文
 * 草稿保持同样的生命周期。
 */
import { create } from "zustand";
import type { InputImage } from "@shared/types";
import type { MentionReference } from "../components/chat/MentionPicker";

export type ComposerDraftImage = InputImage & { id: string };

type Updater<T> = T[] | ((previous: T[]) => T[]);

interface ComposerDraftsState {
  imagesByKey: Record<string, ComposerDraftImage[]>;
  referencesByKey: Record<string, MentionReference[]>;
  setImages: (key: string, updater: Updater<ComposerDraftImage>) => void;
  setReferences: (key: string, updater: Updater<MentionReference>) => void;
  clearDraft: (key: string) => void;
  clearSession: (key: string) => void;
}

function resolve<T>(previous: T[], updater: Updater<T>): T[] {
  return typeof updater === "function"
    ? (updater as (prev: T[]) => T[])(previous)
    : updater;
}

export const useComposerDraftsStore = create<ComposerDraftsState>((set) => ({
  imagesByKey: {},
  referencesByKey: {},

  setImages: (key, updater) =>
    set((state) => {
      const next = resolve(state.imagesByKey[key] ?? [], updater);
      const imagesByKey = { ...state.imagesByKey };
      if (next.length === 0) delete imagesByKey[key];
      else imagesByKey[key] = next;
      return { imagesByKey };
    }),

  setReferences: (key, updater) =>
    set((state) => {
      const next = resolve(state.referencesByKey[key] ?? [], updater);
      const referencesByKey = { ...state.referencesByKey };
      if (next.length === 0) delete referencesByKey[key];
      else referencesByKey[key] = next;
      return { referencesByKey };
    }),

  clearDraft: (key) =>
    set((state) => {
      const imagesByKey = { ...state.imagesByKey };
      const referencesByKey = { ...state.referencesByKey };
      delete imagesByKey[key];
      delete referencesByKey[key];
      return { imagesByKey, referencesByKey };
    }),

  clearSession: (key) =>
    set((state) => {
      const imagesByKey = { ...state.imagesByKey };
      const referencesByKey = { ...state.referencesByKey };
      delete imagesByKey[key];
      delete referencesByKey[key];
      return { imagesByKey, referencesByKey };
    }),
}));
