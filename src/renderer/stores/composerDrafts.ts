/**
 * 输入区草稿（正文 + 待发送图片 + 引用标签）统一存储
 *
 * 一个草稿键（会话 id 或新会话草稿键）对应一条完整记录：
 *   { text, images, references }
 * 新建 / 清空 / 迁移 / 删除会话都通过这里提供的原子动作完成，
 * 不再由调用方分别协调两个 store / 三张表，避免漏清一边导致状态残留。
 */
import { create } from "zustand";
import type { InputImage } from "@shared/types";
import type { MentionReference } from "../components/chat/MentionPicker";

export type ComposerDraftImage = InputImage & { id: string };

export interface ComposerDraft {
  text: string;
  images: ComposerDraftImage[];
  references: MentionReference[];
}

type ArrayUpdater<T> = T[] | ((previous: T[]) => T[]);

function resolveUpdater<T>(previous: T[], updater: ArrayUpdater<T>): T[] {
  return typeof updater === "function"
    ? (updater as (prev: T[]) => T[])(previous)
    : updater;
}

const EMPTY_DRAFT: ComposerDraft = {
  text: "",
  images: [],
  references: [],
};

function isEmptyDraft(draft: ComposerDraft): boolean {
  return (
    draft.text === "" &&
    draft.images.length === 0 &&
    draft.references.length === 0
  );
}

/** 更新一条草稿；全空时移除该键，避免残留空记录 */
function patchDraft(
  draftsByKey: Record<string, ComposerDraft>,
  key: string,
  patch: Partial<ComposerDraft>,
): Record<string, ComposerDraft> | null {
  const current = draftsByKey[key] ?? EMPTY_DRAFT;
  const next: ComposerDraft = { ...current, ...patch };
  const existed = key in draftsByKey;
  if (isEmptyDraft(next)) {
    if (!existed) return null;
    const copy = { ...draftsByKey };
    delete copy[key];
    return copy;
  }
  return { ...draftsByKey, [key]: next };
}

interface ComposerDraftsState {
  draftsByKey: Record<string, ComposerDraft>;
  setText: (key: string, value: string) => void;
  setImages: (key: string, updater: ArrayUpdater<ComposerDraftImage>) => void;
  setReferences: (key: string, updater: ArrayUpdater<MentionReference>) => void;
  /** 清空某个草稿键下的全部内容（正文 / 图片 / 引用） */
  clearDraft: (key: string) => void;
  /** 原子迁移草稿：目标键获得源键的全部内容，源键被删除 */
  moveDraft: (fromKey: string, toKey: string) => void;
  /** 批量删除（会话被删除时使用） */
  dropDrafts: (keys: Iterable<string>) => void;
}

export const useComposerDraftsStore = create<ComposerDraftsState>((set) => ({
  draftsByKey: {},

  setText: (key, value) =>
    set((state) => {
      if ((state.draftsByKey[key]?.text ?? "") === value) return state;
      const draftsByKey = patchDraft(state.draftsByKey, key, { text: value });
      return draftsByKey ? { draftsByKey } : state;
    }),

  setImages: (key, updater) =>
    set((state) => {
      const previous = state.draftsByKey[key]?.images ?? [];
      const next = resolveUpdater(previous, updater);
      if (next === previous) return state;
      const draftsByKey = patchDraft(state.draftsByKey, key, { images: next });
      return draftsByKey ? { draftsByKey } : state;
    }),

  setReferences: (key, updater) =>
    set((state) => {
      const previous = state.draftsByKey[key]?.references ?? [];
      const next = resolveUpdater(previous, updater);
      if (next === previous) return state;
      const draftsByKey = patchDraft(state.draftsByKey, key, {
        references: next,
      });
      return draftsByKey ? { draftsByKey } : state;
    }),

  clearDraft: (key) =>
    set((state) => {
      if (!(key in state.draftsByKey)) return state;
      const draftsByKey = { ...state.draftsByKey };
      delete draftsByKey[key];
      return { draftsByKey };
    }),

  moveDraft: (fromKey, toKey) =>
    set((state) => {
      const source = state.draftsByKey[fromKey];
      if (!source) return state;
      const draftsByKey = { ...state.draftsByKey };
      delete draftsByKey[fromKey];
      draftsByKey[toKey] = source;
      return { draftsByKey };
    }),

  dropDrafts: (keys) =>
    set((state) => {
      const draftsByKey = { ...state.draftsByKey };
      let changed = false;
      for (const key of keys) {
        if (key in draftsByKey) {
          delete draftsByKey[key];
          changed = true;
        }
      }
      return changed ? { draftsByKey } : state;
    }),
}));

/** 读取某个键的草稿正文（不存在时为空串） */
export function draftTextOf(
  state: Pick<ComposerDraftsState, "draftsByKey">,
  key: string,
): string {
  return state.draftsByKey[key]?.text ?? "";
}

/** 是否存在任意未发送草稿（正文 / 图片 / 引用任一） */
export function hasAnyComposerDraft(
  state: Pick<ComposerDraftsState, "draftsByKey">,
): boolean {
  return Object.keys(state.draftsByKey).length > 0;
}
