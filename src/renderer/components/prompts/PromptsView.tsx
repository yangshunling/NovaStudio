/**
 * 提示词 — 常用提示词库
 *
 * 左：提示词列表（最近修改优先）
 * 右：编辑器（标题 / 正文），支持复制正文与 Ctrl/⌘+S 保存
 *
 * 这是一个独立功能：只依赖一张 prompts 表，不与会话 / 工作流耦合。
 */

import { useEffect, useRef, useState } from "react";
import {
  ClipboardCopy,
  GripVertical,
  MessageSquare,
  MessageSquareText,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { ipc } from "../../lib/ipc";
import { copyText } from "../../lib/clipboard";
import { toMessage } from "../../lib/utils";
import { toast } from "../../stores/toast";
import { useChatStore } from "../../stores/chat";
import { useFileViewerStore } from "../../stores/fileViewer";
import { confirmDialog } from "../../stores/confirm";
import { useUnsavedGuard } from "../../lib/unsaved-guard";
import { useContextMenu } from "../../hooks/useContextMenu";
import { useT } from "../../i18n";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
import { useFilteredList } from "../../hooks/useFilteredList";
import { moveKey, useListReorder } from "../../hooks/useListReorder";
import { MENU_WIDTH, MenuPanel } from "../ui/Menu";
import { SortMenuItems } from "../ui/SortMenuItems";
import { ListItem, ListPane } from "../ui/ListPane";
import { Page, PageBody } from "../ui/Page";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import {
  EmptyState,
  ErrorState,
  FilterEmpty,
  LoadingState,
} from "../ui/EmptyState";
import { SearchInput } from "../ui/SearchInput";
import { formatAssetTime } from "../asset/AssetUi";
import type { PromptDraft, PromptItem } from "@shared/types";

/* favorite 字段仍在草稿里透传，只为保留历史数据（界面已无收藏入口）。 */
const EMPTY_DRAFT: PromptDraft = {
  title: "",
  content: "",
  favorite: false,
};

/** 提示词右键菜单尺寸：置顶 / 上移 / 下移 */
const PROMPT_MENU_HEIGHT = 120;

/** 数据库条目 → 可编辑草稿 */
function toDraft(item: PromptItem): PromptDraft {
  return {
    title: item.title,
    content: item.content,
    favorite: item.favorite,
  };
}

/** 列表里展示的摘要：正文第一个非空行 */
function contentSummary(content: string, fallback: string): string {
  const line = content.split("\n").find((part) => part.trim());
  return line?.trim() || fallback;
}

export function PromptsView() {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const [items, setItems] = useState<PromptItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<PromptDraft>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const filtered = useFilteredList(items, query, (item) => [
    item.title,
    item.content,
  ]);
  /** Ctrl/⌘+S 需要访问最新的保存逻辑 */
  const saveRef = useRef<() => void>(() => {});
  /** 异步保存返回时用来判断用户是否已经切换条目 / 继续输入 */
  const formRef = useRef(form);
  formRef.current = form;
  const selectionRef = useRef({ creating, selectedId });
  selectionRef.current = { creating, selectedId };
  const usePromptInChat = useChatStore((s) => s.usePromptInChat);

  /** 提示词右键菜单：拖动之外提供键盘 / 点击排序入口 */
  const {
    menu: contextMenu,
    closing: contextMenuClosing,
    openAt: openContextMenu,
    close: closeContextMenu,
    ref: contextMenuRef,
  } = useContextMenu<PromptItem>(MENU_WIDTH, PROMPT_MENU_HEIGHT);

  useEffect(() => {
    let alive = true;
    ipc
      .listPrompts()
      .then((list) => {
        if (!alive) return;
        setItems(list);
        const first = list[0] ?? null;
        setSelectedId(first?.id ?? null);
        setForm(first ? toDraft(first) : EMPTY_DRAFT);
      })
      .catch((err) => {
        if (alive) setError(toMessage(err));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const selected = items.find((item) => item.id === selectedId) ?? null;

  /** 乐观应用新顺序并持久化；失败回滚 */
  const reorderItems = async (ids: string[]) => {
    const prev = items;
    const byId = new Map(prev.map((item) => [item.id, item]));
    const next = ids
      .map((id) => byId.get(id))
      .filter((item): item is PromptItem => Boolean(item));
    if (next.length !== prev.length) return;

    setItems(next);
    try {
      await ipc.reorderPrompts(ids);
    } catch (err) {
      setItems(prev);
      toast.error(toMessage(err), 5000);
    }
  };

  const { draggingKey, dropTarget, dragProps } = useListReorder({
    keys: items.map((item) => item.id),
    onReorder: reorderItems,
  });

  /** 右键菜单排序：置顶 / 上移一格 / 下移一格 */
  const moveItem = async (
    item: PromptItem,
    target: "top" | "up" | "down",
  ) => {
    const next = moveKey(
      items.map((current) => current.id),
      item.id,
      target,
    );
    if (next) await reorderItems(next);
  };

  const contextMenuIndex = contextMenu
    ? items.findIndex((item) => item.id === contextMenu.value.id)
    : -1;

  const dirty = creating
    ? form.title !== "" || form.content !== ""
    : !!selected &&
      (form.title !== selected.title || form.content !== selected.content);

  const canSave =
    dirty && !saving && form.title.trim() !== "" && form.content.trim() !== "";
  /** 标题与正文都非空才能落库；底栏直接说明还缺哪一项 */
  const emptyHint =
    form.title.trim() === "" && form.content.trim() === ""
      ? t("prompts.hintFillBoth")
      : form.title.trim() === ""
        ? t("prompts.hintTitleEmpty")
        : form.content.trim() === ""
          ? t("prompts.hintContentEmpty")
          : null;
  /** 文档元信息里的行数：空正文按 0 行显示 */
  const lineCount = form.content === "" ? 0 : form.content.split("\n").length;

  /** 切换条目前确认，避免未保存正文被静默替换 */
  const confirmDiscard = async (): Promise<boolean> => {
    if (saving) {
      toast.info(t("common.savingWait"), 3000);
      return false;
    }
    if (!dirty) return true;
    return confirmDialog({
      title: t("common.discardTitle"),
      message: t("prompts.discardMessage"),
      confirmLabel: t("common.discardConfirm"),
      tone: "danger",
    });
  };

  const startCreate = async () => {
    if (!(await confirmDiscard())) return;
    setCreating(true);
    setSelectedId(null);
    setForm(EMPTY_DRAFT);
  };

  const selectItem = async (item: PromptItem) => {
    if (!(await confirmDiscard())) return;
    setCreating(false);
    setSelectedId(item.id);
    setForm(toDraft(item));
  };

  const save = async (): Promise<boolean> => {
    if (!canSave) return false;
    /*
     * 保存是异步的，期间用户可能切换条目或继续输入。
     * 快照目标与表单；返回时只有「目标未变且表单未改」才回填，
     * 否则只更新列表，避免把 A 的正文写进 B 或覆盖新输入。
     */
    const snapshot = {
      creating,
      selectedId,
      form: { ...form },
    };
    const draft: PromptDraft = { ...form, title: form.title.trim() };
    const formUnchanged = () =>
      formRef.current.title === snapshot.form.title &&
      formRef.current.content === snapshot.form.content;

    setSaving(true);
    try {
      if (snapshot.creating) {
        const item = await ipc.createPrompt(draft);
        setItems((prev) => [item, ...prev]);

        const current = selectionRef.current;
        if (current.creating) {
          /*
           * 绑定到刚创建的条目；保存期间用户继续输入时保留新文本，
           * 让它成为该条目的未保存修改，避免下一次保存又创建一条重复项。
           */
          setCreating(false);
          setSelectedId(item.id);
          if (formUnchanged()) setForm(toDraft(item));
        }
        toast.success(t("prompts.created"));
      } else if (snapshot.selectedId) {
        const item = await ipc.updatePrompt(snapshot.selectedId, draft);
        if (!item) throw new Error(t("prompts.notExistDeleted"));
        setItems((prev) =>
          prev.map((current) => (current.id === item.id ? item : current)),
        );

        const current = selectionRef.current;
        if (
          !current.creating &&
          current.selectedId === snapshot.selectedId &&
          formUnchanged()
        ) {
          setForm(toDraft(item));
        }
        toast.success(t("prompts.saved"));
      }
      return true;
    } catch (err) {
      toast.error(toMessage(err));
      return false;
    } finally {
      setSaving(false);
    }
  };
  saveRef.current = () => void save();

  /*
   * 未保存守卫：切页 / 关窗时询问，确认框提供「保存并退出」。
   * 之前只有切换条目前确认，切侧栏或关窗会静默丢失。
   */
  useUnsavedGuard({
    id: "prompt-editor",
    label: creating ? t("prompts.unsavedNew") : t("prompts.unsavedLabel"),
    dirty,
    save: canSave ? save : undefined,
  });

  // Ctrl/⌘+S 保存：编辑长提示词时不打断输入。
  // 有弹窗打开时不抢快捷键，避免在确认框 / 设置弹窗里误保存。
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        if (document.querySelector('[role="dialog"]')) return;
        event.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const remove = async () => {
    if (!selected) return;
    const targetId = selected.id;
    const ok = await confirmDialog({
      title: t("prompts.deleteTitle"),
      message: selected.title,
      tone: "danger",
      confirmLabel: t("common.delete"),
    });
    if (!ok) return;
    try {
      const deleted = await ipc.deletePrompt(targetId);
      if (!deleted) throw new Error(t("prompts.notExist"));
      const remaining = items.filter((item) => item.id !== targetId);
      setItems(remaining);

      // 删除期间用户可能已切到别的条目：此时不要改他的选择
      const current = selectionRef.current;
      if (!current.creating && current.selectedId === targetId) {
        const next = remaining[0] ?? null;
        setSelectedId(next?.id ?? null);
        setForm(next ? toDraft(next) : EMPTY_DRAFT);
      }
      toast.success(t("prompts.deleted"));
    } catch (err) {
      toast.error(toMessage(err));
    }
  };

  const copyContent = async () => {
    if (!form.content.trim()) return;
    const ok = await copyText(form.content);
    if (ok) toast.success(t("prompts.copied"));
    else toast.error(t("prompts.copyFailed"));
  };

  return (
    <Page>
      {loading ? (
        <LoadingState text={t("prompts.loading")} className="h-full" />
      ) : error ? (
        <ErrorState message={error} />
      ) : (
        <div className="flex min-h-0 flex-1">
          {/* 左：提示词列表 */}
          <ListPane
            title={t("prompts.listTitle")}
            hue="blue"
            count={items.length}
            action={
              <IconButton
                icon={<Plus className="h-4 w-4" />}
                label={t("prompts.new")}
                tone="muted"
                onClick={startCreate}
              />
            }
          >
            <div className="px-1 pb-2">
              <SearchInput
                value={query}
                onChange={setQuery}
                placeholder={t("prompts.searchPlaceholder")}
                size="sm"
                widthClass="w-full"
              />
            </div>
            {items.length === 0 ? (
              <EmptyState
                size="compact"
                hue="blue"
                title={t("prompts.emptyTitle")}
              />
            ) : filtered.length === 0 ? (
              <FilterEmpty
                title={t("prompts.filterEmpty", { query: query.trim() })}
                onClear={() => setQuery("")}
              />
            ) : (
              filtered.map((item) => (
                <ListItem
                  key={item.id}
                  active={!creating && item.id === selectedId}
                  icon={<MessageSquareText className="h-4 w-4" />}
                  title={item.title}
                  subtitle={contentSummary(item.content, t("common.noContent"))}
                  onClick={() => selectItem(item)}
                  {...dragProps(item.id)}
                  dragging={draggingKey === item.id}
                  dropPosition={
                    dropTarget?.key === item.id ? dropTarget.position : null
                  }
                  onContextMenu={(event) => openContextMenu(item, event)}
                  trailing={
                    <GripVertical
                      aria-hidden
                      className="pointer-events-none h-3.5 w-3.5 shrink-0 text-text-muted opacity-0 transition-opacity group-hover:opacity-60"
                    />
                  }
                />
              ))
            )}
          </ListPane>

          {/* 右：编辑区 */}
          <div className="flex min-w-0 flex-1 flex-col">
            {creating || selected ? (
              <>
                {/*
                  顶栏只承担状态与操作，不再重复文档标题：
                  标题就是下面纸面的第一行，和正文在同一个阅读面上。
                */}
                <div className="flex h-[var(--c-layout-header)] shrink-0 items-center justify-between gap-3 border-b border-border px-card">
                  <div className="flex min-w-0 items-center gap-2 ui-type-sub text-text-muted">
                    <span
                      aria-hidden
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        emptyHint || dirty ? "bg-accent" : "bg-text-faint"
                      }`}
                    />
                    <span className="truncate">
                      {emptyHint ??
                        (dirty ? t("prompts.statusDirty") : t("prompts.statusSaved"))}
                    </span>
                  </div>

                  <div className="flex min-w-0 shrink-0 items-center gap-2">
                    {/* 复制与删除是低频率动作：只留图标，悬停给名称 */}
                    <IconButton
                      icon={<ClipboardCopy className="h-4 w-4" />}
                      label={t("prompts.copyLabel")}
                      tone="muted"
                      disabled={!form.content.trim()}
                      onClick={() => void copyContent()}
                    />

                    {!creating && selected && (
                      <IconButton
                        icon={<Trash2 className="h-4 w-4" />}
                        label={t("prompts.deleteLabel")}
                        tone="danger"
                        onClick={() => void remove()}
                      />
                    )}

                    <Button
                      onClick={async () => {
                        if (!form.content.trim()) return;
                        // 有未保存修改时先确认：切到会话页会卸载本页
                        if (!(await confirmDiscard())) return;
                        // 中心区可能停在文件 / 终端标签上：先切回对话，用户才看得到插入结果
                        useFileViewerStore.getState().activateTab(null);
                        usePromptInChat(form.content);
                        toast.success(t("prompts.inserted"));
                      }}
                      disabled={!form.content.trim()}
                      icon={<MessageSquare className="h-4 w-4" />}
                    >
                      {t("prompts.useInChat")}
                    </Button>

                    <Button
                      variant="primary"
                      onClick={() => void save()}
                      loading={saving}
                      disabled={!canSave}
                      icon={<Save className="h-4 w-4" />}
                    >
                      {t("common.save")}
                    </Button>
                  </div>
                </div>

                {/*
                  文档区：标题与正文在同一个阅读面上。
                  标题用 display 字号做真正的文档标题，元信息跟在下面，
                  一条发丝线分开标题与正文；不再使用表单标签和输入框外观。
                */}
                <PageBody scroll={false}>
                  <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col pb-2 pt-4">
                    <input
                      value={form.title}
                      maxLength={120}
                      aria-label={t("prompts.titleAria")}
                      placeholder={t("prompts.titlePlaceholder")}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          title: event.target.value,
                        }))
                      }
                      className="w-full shrink-0 border-0 bg-transparent p-0 ui-type-display tracking-tight text-text outline-none placeholder:text-placeholder"
                    />

                    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 ui-type-sub text-text-muted">
                      <span>
                        {creating
                          ? t("prompts.notSavedYet")
                          : t("prompts.updatedAt", {
                              time: formatAssetTime(selected!.updatedAt, locale),
                            })}
                      </span>
                      <span aria-hidden className="text-text-faint">
                        ·
                      </span>
                      <span className="tabular-nums">
                        {t("prompts.chars", { count: form.content.length })}
                      </span>
                      <span aria-hidden className="text-text-faint">
                        ·
                      </span>
                      <span className="tabular-nums">
                        {t("prompts.lines", { count: lineCount })}
                      </span>
                      <span className="ml-auto hidden text-text-faint sm:inline">
                        {t("prompts.shortcut")}
                      </span>
                    </div>

                    <div aria-hidden className="mt-4 h-px shrink-0 bg-border" />

                    <textarea
                      value={form.content}
                      aria-label={t("prompts.contentAria")}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          content: event.target.value,
                        }))
                      }
                      spellCheck={false}
                      placeholder={t("prompts.contentPlaceholder")}
                      className="mt-4 min-h-0 w-full flex-1 resize-none border-0 bg-transparent p-0 ui-type-prose text-text outline-none placeholder:text-placeholder"
                    />
                  </div>
                </PageBody>
              </>
            ) : (
              <EmptyPrompt onCreate={() => void startCreate()} />
            )}
          </div>
        </div>
      )}

      {contextMenu && (
        <MenuPanel
          x={contextMenu.x}
          y={contextMenu.y}
          menuRef={contextMenuRef}
          closing={contextMenuClosing}
        >
          <SortMenuItems
            index={contextMenuIndex}
            count={items.length}
            onMove={(target) => {
              const item = contextMenu.value;
              closeContextMenu();
              void moveItem(item, target);
            }}
          />
        </MenuPanel>
      )}
    </Page>
  );
}

function EmptyPrompt({ onCreate }: { onCreate: () => void }) {
  const t = useT();
  return (
    <EmptyState
      hue="blue"
      icon={<MessageSquareText />}
      title={t("prompts.emptyStateTitle")}
      description={t("prompts.emptyStateDesc")}
      action={
        <Button
          variant="primary"
          onClick={onCreate}
          icon={<Plus className="h-4 w-4" />}
        >
          {t("prompts.new")}
        </Button>
      }
    />
  );
}
