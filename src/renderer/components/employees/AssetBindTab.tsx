/**
 * 数字员工资产绑定列表（技能 / MCP / 知识库共用）
 *
 * 三个 Tab 的差异只在「资产元信息长什么样」：
 * 卡片外壳、启用开关、添加 / 移除、空态、加载态、孤儿条目区全部一致。
 * 这里收敛共性，具体字段由 render props 提供。
 */

import { useMemo } from "react";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Trash2 } from "lucide-react";
import { Toggle } from "../ui/Toggle";
import { ErrorState, LoadingState } from "../ui/EmptyState";
import { IconButton } from "../ui/IconButton";
import { Tooltip } from "../ui/Tooltip";
import { BindAction, EmptyTab } from "./BindUi";
import { useT } from "../../i18n";

type BindChipTone = "muted" | "warn" | "error" | "success";

const CHIP_TONE_CLASS: Record<BindChipTone, string> = {
  muted: "text-text-muted",
  warn: "text-warning",
  error: "text-error",
  success: "text-success",
};

/** 绑定卡片上的状态芯片 */
export function BindChip({
  icon: Icon,
  tone = "muted",
  title,
  className = "",
  children,
}: {
  icon?: LucideIcon;
  tone?: BindChipTone;
  title?: string;
  /** 覆盖 tone（例如 MCP 传输方式的自定义配色） */
  className?: string;
  children: ReactNode;
}) {
  const chip = (
    <span
      className={`flex shrink-0 items-center gap-1 rounded-md border border-border px-1.5 py-0.5 ui-type-note ${
        className || CHIP_TONE_CLASS[tone]
      }`}
    >
      {Icon && <Icon className="h-3 w-3" />}
      {children}
    </span>
  );
  return title ? <Tooltip content={title}>{chip}</Tooltip> : chip;
}

/** 资产名 + 状态芯片的标题行 */
export function AssetBindName({
  name,
  children,
}: {
  name: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <span className="truncate ui-type-item font-medium text-text">{name}</span>
      {children}
    </div>
  );
}

interface AssetBindTabProps<TAsset, TBinding extends { enabled: boolean }> {
  /** 顶部说明 */
  intro: ReactNode;
  /** 可绑定资产（与各资产页共用缓存） */
  catalog: readonly TAsset[];
  loading: boolean;
  error: string | null;
  loadingText: string;
  empty: { icon: LucideIcon; text: string; hint?: string };
  /** 已绑定条目 */
  bindings: readonly TBinding[];
  onChange: (next: TBinding[]) => void;
  /** 默认取 asset.id；资产形状不同时再传入 */
  getAssetId?: (asset: TAsset) => string;
  /** 默认取 binding.assetId；绑定形状不同时再传入 */
  getBindingAssetId?: (binding: TBinding) => string | null | undefined;
  /** 默认创建 { assetId, name, enabled: true } 绑定；结构不同时再传入 */
  makeBinding?: (asset: TAsset) => TBinding;
  toggleLabel: string;
  /** 孤儿条目区标题，例如「以下绑定已失效：」 */
  orphanHint: string;
  renderAssetMeta: (asset: TAsset, binding: TBinding | null) => ReactNode;
  renderAssetNote?: (asset: TAsset, binding: TBinding | null) => ReactNode;
  renderOrphanMeta: (binding: TBinding, asset: TAsset | undefined) => ReactNode;
  renderOrphanNote?: (binding: TBinding, asset: TAsset | undefined) => ReactNode;
  /** 移除按钮以外的额外操作（例如 MCP 的「迁移到库」） */
  renderOrphanActions?: (binding: TBinding, index: number) => ReactNode;
}

/** 绑定条目卡片：与全站卡片同一套表面，静态展示不加 hover 上浮 */
const CARD_CLASS = "min-w-0 rounded-xl border border-border bg-surface-2 p-inset";

/** 资产默认主键：绝大多数资产都是 asset.id */
const defaultAssetId = <TAsset,>(asset: TAsset): string =>
  (asset as { id: string }).id;
/** 绑定默认主键：绝大多数绑定都是 binding.assetId */
const defaultBindingAssetId = <TBinding,>(binding: TBinding) =>
  (binding as { assetId?: string | null }).assetId;
/** 默认绑定结构：{ assetId, name, enabled: true } */
const defaultMakeBinding = <TAsset, TBinding>(asset: TAsset): TBinding =>
  ({
    assetId: defaultAssetId(asset),
    name: (asset as { name: string }).name,
    enabled: true,
  }) as TBinding;

export function AssetBindTab<TAsset, TBinding extends { enabled: boolean }>({
  intro,
  catalog,
  loading,
  error,
  loadingText,
  empty,
  bindings,
  onChange,
  getAssetId = defaultAssetId,
  getBindingAssetId = defaultBindingAssetId,
  makeBinding = defaultMakeBinding,
  toggleLabel,
  orphanHint,
  renderAssetMeta,
  renderAssetNote,
  renderOrphanMeta,
  renderOrphanNote,
  renderOrphanActions,
}: AssetBindTabProps<TAsset, TBinding>) {
  const t = useT();
  const byId = useMemo(
    () => new Map(catalog.map((asset) => [getAssetId(asset), asset])),
    [catalog, getAssetId],
  );
  const boundIds = new Set(bindings.map(getBindingAssetId).filter(Boolean));

  const orphanBindings = bindings
    .map((binding, index) => ({ binding, index }))
    .filter(({ binding }) => {
      const id = getBindingAssetId(binding);
      return !id || !byId.has(id);
    });

  const toggle = (index: number, enabled: boolean) =>
    onChange(
      bindings.map((binding, i) =>
        i === index ? ({ ...binding, enabled } as TBinding) : binding,
      ),
    );
  const remove = (index: number) =>
    onChange(bindings.filter((_, i) => i !== index));
  const add = (asset: TAsset) => {
    const id = getAssetId(asset);
    if (boundIds.has(id)) return;
    onChange([...bindings, makeBinding(asset)]);
  };

  if (error) {
    return (
      <div className="space-y-3">
        <p className="ui-type-body text-text-muted">{intro}</p>
        <ErrorState size="compact" message={error} />
      </div>
    );
  }
  if (loading) {
    return (
      <div className="space-y-3">
        <p className="ui-type-body text-text-muted">{intro}</p>
        <LoadingState size="compact" text={loadingText} />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="ui-type-body text-text-muted">{intro}</p>

      {catalog.length === 0 ? (
        <EmptyTab icon={empty.icon} text={empty.text} hint={empty.hint} />
      ) : (
        <div className="space-y-2">
          {catalog.map((asset) => {
            const id = getAssetId(asset);
            const index = bindings.findIndex(
              (binding) => getBindingAssetId(binding) === id,
            );
            const binding = index >= 0 ? bindings[index] : null;

            return (
              <div
                key={id}
                className={`${CARD_CLASS} ${
                  binding && !binding.enabled ? "opacity-65" : ""
                }`}
              >
                <div className="flex items-center gap-2">
                  {binding && (
                    <Toggle
                      checked={binding.enabled}
                      onChange={(enabled) => toggle(index, enabled)}
                      label={toggleLabel}
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    {renderAssetMeta(asset, binding)}
                  </div>
                  <BindAction
                    bound={binding !== null}
                    onAdd={() => add(asset)}
                    onRemove={() => remove(index)}
                  />
                </div>
                {renderAssetNote?.(asset, binding)}
              </div>
            );
          })}
        </div>
      )}

      {orphanBindings.length > 0 && (
        <div className="space-y-2">
          <p className="ui-type-note text-text-muted">{orphanHint}</p>
          {orphanBindings.map(({ binding, index }) => {
            const id = getBindingAssetId(binding);
            const asset = id ? byId.get(id) : undefined;

            return (
              <div
                key={id || `orphan-${index}`}
                className={`${CARD_CLASS} ${
                  binding.enabled ? "" : "opacity-65"
                }`}
              >
                <div className="flex items-center gap-2">
                  <Toggle
                    checked={binding.enabled}
                    onChange={(enabled) => toggle(index, enabled)}
                    label={toggleLabel}
                  />
                  <div className="min-w-0 flex-1">
                    {renderOrphanMeta(binding, asset)}
                  </div>
                  {renderOrphanActions?.(binding, index)}
                  <IconButton
                    icon={<Trash2 className="h-4 w-4" />}
                    label={t("assets.bind.removeFromEmployee")}
                    size="sm"
                    tone="danger"
                    onClick={() => remove(index)}
                  />
                </div>
                {renderOrphanNote?.(binding, asset)}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
