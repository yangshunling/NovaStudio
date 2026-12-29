/**
 * 模型选择器 — 输入框旁的紧凑下拉（Radix Popover + cmdk Command）
 *
 * 模型和权限一样，是「本次任务怎么跑」的运行参数：同一会话里换个任务，
 * 可能需要长上下文模型或更便宜的快速模型。放在提问处随手切换最顺手。
 *
 * 定位、Esc / 外部点击关闭、焦点归还由 Radix Popover 负责；
 * 候选项的键盘高亮、Enter 选择由 cmdk Command 负责。
 *
 * 只改会话记录，不写回 settings.json：全局默认仍然由 Agent 配置页维护。
 *
 * 面板分左右两栏：左侧选模型，右侧选推理档位（effort），
 * 一次展开即可把两个运行参数一并选好；选择后不自动收起，
 * 由 Esc / 点击外部关闭并回到输入框。
 */

import { Popover as PopoverPrimitive } from "radix-ui";
import { Command } from "cmdk";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Boxes, Check, Gauge } from "lucide-react";
import { cn } from "../../lib/cn";
import { requestComposerFocus } from "../../lib/chat-events";
import { Input } from "../ui/Field";
import {
  SELECTOR_ITEM_CLASS,
  SELECTOR_MENU_CLASS,
  SelectorChevron,
  SelectorMenuHeader,
} from "../ui/SelectorMenu";
import { ToolbarChip } from "../ui/ToolbarChip";
import { useChatStore } from "../../stores/chat";
import { ipc } from "../../lib/ipc";
import {
  useAgentSettings,
  useAgentSettingsStore,
} from "../../stores/agentSettings";
import { toast } from "../../stores/toast";
import { errorMessage } from "@shared/error";
import type { AgentModelOption } from "@shared/contracts/agent";
import { modelWithConfiguredContext } from "@shared/model-context";
import { getEffortOptions } from "@shared/effort";
import { useModelCatalogStore } from "../../stores/modelCatalog";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
import { useT } from "../../i18n";

/** 设置里的模型条目 → CLI 认识的完整 ID */
function entryLabel(entry: { name: string; context: string } | null): string {
  if (!entry?.name) return "";
  return entry.context ? `${entry.name}[${entry.context}]` : entry.name;
}

export function ModelSelector() {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const currentSessionId = useChatStore((s) => s.currentSessionId);
  const sessions = useChatStore((s) => s.sessions);
  const selectedAgentId = useChatStore((s) => s.selectedAgentId);
  const draftModel = useChatStore((s) => s.selectedModel);
  const setModel = useChatStore((s) => s.setModel);
  const draftEffort = useChatStore((s) => s.selectedEffortLevel);
  const setEffortLevel = useChatStore((s) => s.setEffortLevel);

  const session = currentSessionId
    ? sessions.find((item) => item.id === currentSessionId)
    : undefined;
  const agentId = session?.agentId ?? selectedAgentId;
  // 已开会话读会话记录；新会话读草稿
  const value = currentSessionId ? (session?.model ?? null) : draftModel;
  const effortOptions = useMemo(() => getEffortOptions(locale), [locale]);
  const effortValue = currentSessionId
    ? (session?.effortLevel ?? "")
    : (draftEffort ?? "");

  const [open, setOpen] = useState(false);
  // 默认模型名常驻工具栏：由共享快照驱动，配置保存后立即更新
  const settings = useAgentSettings(agentId);
  const [models, setModels] = useState<AgentModelOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 接入点没有模型列表接口：中性提示，不是错误 */
  const [note, setNote] = useState<string | null>(null);
  /** 自定义模型 ID 输入只在需要时展开，不占用默认菜单 */
  const [customOpen, setCustomOpen] = useState(false);
  const [customValue, setCustomValue] = useState("");

  const customInputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef(0);

  const defaultLabel = useMemo(
    () => entryLabel(settings?.defaultModel ?? null),
    [settings],
  );
  /**
   * Agent 配置里的模型条目（默认模型 + 别名）。
   * `/v1/models` 只返回基础模型名；如果它与配置里的某个模型同名且配置了
   * 上下文后缀（如 `[1M]`），选中列表项时应补齐后缀。
   */
  const configuredEntries = useMemo(
    () =>
      settings
        ? [settings.defaultModel, ...Object.values(settings.modelAliases)]
        : [],
    [settings],
  );
  const normalizeModel = useCallback(
    (id: string) => modelWithConfiguredContext(id, configuredEntries),
    [configuredEntries],
  );

  // 切换会话时收起面板，避免停留在上一个会话的选择态
  useEffect(() => {
    setOpen(false);
    setCustomOpen(false);
    setCustomValue("");
  }, [currentSessionId]);

  /**
   * 展开时才拉配置与模型列表：聊天页不需要为每个会话预先发请求。
   * 列表失败不阻断使用——仍可手动输入模型 ID。
   */
  const load = useCallback(async () => {
    if (!agentId) return;
    const requestId = ++requestRef.current;
    setLoading(true);
    setError(null);
    setNote(null);
    try {
      // 展开时强制刷新一次：用户可能刚在配置页改过 Base URL / Key
      const view = await useAgentSettingsStore
        .getState()
        .load(agentId, { force: true });
      if (requestId !== requestRef.current) return;
      try {
        /*
         * Claude 用本机 settings 的接入点参数拉 /v1/models；
         * 其它 Agent（如 dsh）没有 Claude 形设置，走 provider 自带模型目录，
         * 传入空接入点即可。
         */
        const result = view
          ? await ipc.listAgentModels({
              agentId,
              baseUrl: view.baseUrl,
              apiKey: view.apiKey,
              authMode: view.authMode,
              customHeaders: view.customHeaders,
            })
          : await ipc.listAgentModels({ agentId, baseUrl: "", apiKey: "" });
        if (requestId !== requestRef.current) return;
        setModels(result.models);
        // 记住服务端报告的上下文窗口，ContextGauge 选中该模型后即可使用
        useModelCatalogStore.getState().remember(agentId, result.models);
        setNote(result.unsupported ?? null);
      } catch (err) {
        if (requestId !== requestRef.current) return;
        setModels([]);
        setNote(null);
        setError(errorMessage(err));
      }
    } catch (err) {
      if (requestId !== requestRef.current) return;
      setError(errorMessage(err));
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [agentId]);

  const activate = async (next: string | null) => {
    setCustomOpen(false);
    setCustomValue("");
    const normalized = next === null ? null : normalizeModel(next);
    if (normalized !== value) {
      try {
        await setModel(normalized);
      } catch (err) {
        toast.error(errorMessage(err));
      }
    }
    // 不收起面板：用户还可以顺手在右侧切换推理档位
  };

  const activateEffort = async (next: string) => {
    const resolved = next || null;
    if (resolved !== (effortValue || null)) {
      try {
        await setEffortLevel(resolved);
      } catch (err) {
        toast.error(errorMessage(err));
      }
    }
  };

  /** 可选择的条目：模型列表 */
  const rows = useMemo(
    () =>
      models.map((item) => ({
        id: normalizeModel(item.id) as string | null,
        label:
          item.displayName && item.displayName !== item.id
            ? `${item.displayName} (${item.id})`
            : item.id,
        hint: "",
      })),
    [models, normalizeModel],
  );

  // 旧会话可能存的是不带 [1m] 后缀的模型名；显示与匹配时按配置补齐后的 ID 看待
  const effectiveValue = value ? normalizeModel(value) : null;
  /** 未显式选模型时，当前生效的就是 Agent 配置里的默认模型 */
  const currentModelId =
    effectiveValue ?? (defaultLabel ? normalizeModel(defaultLabel) : null);
  // 当前值不在候选里（例如旧会话用了已下线的模型）：补一行，避免显示为空
  const valueInList =
    effectiveValue === null ||
    rows.some((row) => row.id !== null && row.id === effectiveValue);
  const currentLabel =
    effectiveValue ?? (defaultLabel || t("chat.model.defaultLabel"));
  /** 当前使用模型在列表里的 key；打开面板时作为 cmdk 默认高亮项 */
  const currentRowKey = useMemo(() => {
    if (!currentModelId) return "";
    const index = rows.findIndex((row) => row.id === currentModelId);
    return index >= 0 ? `${rows[index].id}__${index}` : "";
  }, [rows, currentModelId]);
  const [selectedOption, setSelectedOption] = useState("");
  useEffect(() => {
    if (!open || rows.length === 0) return;
    setSelectedOption(currentRowKey || `${rows[0].id}__0`);
  }, [open, rows, currentRowKey]);

  const currentEffort = effortOptions.find(
    (option) => option.value === effortValue,
  );
  const effortSuffix =
    effortValue && currentEffort ? ` · ${currentEffort.label}` : "";
  const baseTitle = effectiveValue
    ? t("chat.model.sessionTitle", { value: effectiveValue })
    : defaultLabel
      ? t("chat.model.followDefaultTitleWithName", {
          name: defaultLabel,
        })
      : t("chat.model.followDefaultTitle");

  return (
    <PopoverPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setOpen(true);
          setCustomOpen(false);
          setCustomValue("");
          void load();
        } else {
          setOpen(false);
          setCustomOpen(false);
          setCustomValue("");
          // 面板收起后回到输入框继续输入（选择不再自动关闭）
          requestComposerFocus();
        }
      }}
    >
      <PopoverPrimitive.Trigger asChild>
        <ToolbarChip
          title={
            effortValue && currentEffort
              ? `${baseTitle} · ${t("agents.model.effortLabel")}：${currentEffort.label}`
              : baseTitle
          }
          leading={
            /*
             * 小徽标比裸图标更像「模型槽位」：显式选过模型时点亮成 accent，
             * 跟随默认时保持中性，扫一眼就能看出本会话有没有覆盖全局配置。
             */
            <span
              className={`flex size-badge shrink-0 items-center justify-center rounded-sm ring-1 ring-inset transition-colors ${
                value
                  ? "bg-accent-soft text-accent ring-accent/25"
                  : "bg-surface-hover text-text-muted ring-border/70"
              }`}
            >
              <Boxes className="h-icon-xs w-icon-xs" strokeWidth={2.2} />
            </span>
          }
          label={`${currentLabel}${effortSuffix}`}
          labelClassName="text-text"
          trailing={<SelectorChevron />}
        />
      </PopoverPrimitive.Trigger>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          asChild
          side="top"
          align="end"
          sideOffset={8}
          collisionPadding={8}
        >
          <Command
            shouldFilter={false}
            loop
            value={selectedOption}
            onValueChange={setSelectedOption}
            label={t("chat.model.sessionMenuHeader")}
            className={cn(
              SELECTOR_MENU_CLASS,
              "w-[30rem] max-w-[calc(100vw-2rem)]",
            )}
          >
            <SelectorMenuHeader
              title={t("chat.model.sessionMenuHeader")}
              hint={t("chat.selector.navHint")}
            />

            <div className="flex min-h-0">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 px-2.5 pb-1 pt-0.5">
                  <Boxes className="h-3 w-3 shrink-0 text-text-muted" />
                  <span className="min-w-0 flex-1 truncate ui-type-sub text-text-muted">
                    {t("chat.model.listHeader")}
                  </span>
                </div>
                {(error || note || loading) && (
                  <div className="px-2 pb-1">
                    {error && (
                      <p className="ui-type-sub text-text-muted">
                        {t("chat.model.error.listFailed", { error })}
                      </p>
                    )}
                    {note && !error && (
                      <p className="ui-type-sub text-text-muted">{note}</p>
                    )}
                    {loading && (
                      <p className="ui-type-sub text-text-muted">
                        {t("chat.model.loadingList")}
                      </p>
                    )}
                  </div>
                )}

                <Command.List
                  label={t("chat.model.sessionMenuHeader")}
                  className="max-h-[19rem] overflow-y-auto"
                >
              {rows.map((row, index) => {
                const active = row.id === currentModelId;
                return (
                  <Command.Item
                    key={`${row.id ?? "__default"}__${index}`}
                    value={`${row.id ?? "__default"}__${index}`}
                    onSelect={() => void activate(row.id)}
                    className={cn(
                      SELECTOR_ITEM_CLASS,
                      "ui-type-note",
                      active
                        ? "bg-surface-active text-text data-[selected=true]:bg-surface-active"
                        : "text-text-secondary data-[selected=true]:bg-surface-hover data-[selected=true]:text-text",
                    )}
                  >
                    <span
                      className={cn(
                        "min-w-0 flex-1 truncate ui-type-note font-medium",
                        active ? "text-accent" : "",
                      )}
                    >
                      {row.label}
                    </span>
                    {row.hint && (
                      <span className="shrink-0 ui-type-sub text-text-muted">
                        {row.hint}
                      </span>
                    )}
                    {active && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-accent" />
                    )}
                  </Command.Item>
                );
              })}
              {!valueInList && effectiveValue && (
                <div className="px-2.5 py-1.5 ui-type-sub text-text-muted">
                  {t("chat.model.currentNotInList", { value: effectiveValue })}
                </div>
              )}
              {!loading && rows.length === 0 && !error && !note && (
                <div className="px-2.5 py-1.5 ui-type-sub text-text-muted">
                  {t("chat.model.noModels")}
                </div>
              )}
            </Command.List>

                <div className="my-1 h-px bg-border" />
                {customOpen ? (
                  <div className="px-1 pb-1">
                    <Input
                      ref={customInputRef}
                      autoFocus
                      value={customValue}
                      onChange={(e) => setCustomValue(e.target.value)}
                      onKeyDown={(e) => {
                        // 只截住方向键与回车，避免驱动上方列表；Esc 仍交给 Popover 关闭
                        if (
                          e.key === "ArrowDown" ||
                          e.key === "ArrowUp" ||
                          e.key === "Enter"
                        ) {
                          e.stopPropagation();
                        }
                        // 中文输入法选词的回车不能当提交
                        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                        if (e.key === "Enter" && customValue.trim()) {
                          void activate(customValue.trim());
                        }
                      }}
                      placeholder={t("chat.model.modelIdPlaceholder")}
                      className="w-full"
                    />
                  </div>
                ) : (
                  <Command.Item
                    value="__use_custom__"
                    onSelect={() => {
                      setCustomOpen(true);
                      setCustomValue("");
                      requestAnimationFrame(() =>
                        customInputRef.current?.focus(),
                      );
                    }}
                    className="flex w-full cursor-pointer select-none items-center gap-2 rounded-md px-2.5 py-1.5 text-left ui-type-note text-text-secondary outline-none transition-colors data-[selected=true]:bg-surface-hover data-[selected=true]:text-text"
                  >
                    <Boxes className="h-4 w-4 shrink-0 text-text-muted" />
                    {t("chat.model.useCustom")}
                  </Command.Item>
                )}
              </div>

              <aside
                aria-label={t("chat.effort.panelHeader")}
                className="ml-1.5 w-36 shrink-0 border-l border-border pl-1.5"
              >
                <div className="flex items-center gap-1 px-2.5 pb-1 pt-0.5">
                  <Gauge className="h-3 w-3 shrink-0 text-text-muted" />
                  <span className="min-w-0 flex-1 truncate ui-type-sub text-text-muted">
                    {t("chat.effort.panelHeader")}
                  </span>
                </div>
                <div
                  role="radiogroup"
                  aria-label={t("chat.effort.panelHeader")}
                  className="max-h-[19rem] overflow-y-auto"
                >
                  {effortOptions.map((option) => {
                    const active = option.value === effortValue;
                    return (
                      <button
                        key={option.value || "__default"}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        title={option.description}
                        onClick={() => void activateEffort(option.value)}
                        className={cn(
                          SELECTOR_ITEM_CLASS,
                          "ui-type-note",
                          active
                            ? "bg-surface-active text-accent"
                            : "text-text-secondary hover:bg-surface-hover hover:text-text",
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate font-medium">
                          {option.label}
                        </span>
                        {active && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-accent" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </aside>
            </div>
          </Command>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
