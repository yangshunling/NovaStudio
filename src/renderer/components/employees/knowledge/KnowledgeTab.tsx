/**
 * 数字员工 — 知识库绑定标签页
 *
 * 与 Skill / MCP 标签页同构：员工只存资产引用，文档统一在「知识库」页面管理。
 * 列表直接展示全部知识库，未绑定的给「添加」，已绑定的给启用开关与「移除」。
 * 工作流执行节点时，启用的知识库会作为系统提示词的一部分交给 Agent。
 */

import { FileText, Library } from "lucide-react";
import {
  useAssetCatalog,
  useKnowledgeBasesStore,
} from "../../../stores/assets";
import {
  AssetBindName,
  AssetBindTab,
  BindChip,
} from "../AssetBindTab";
import type { EmployeeKnowledge, KnowledgeBaseAsset } from "@shared/types";
import { useT } from "../../../i18n";

export function KnowledgeTab({
  bases,
  onChange,
}: {
  bases: EmployeeKnowledge[];
  onChange: (bases: EmployeeKnowledge[]) => void;
}) {
  const t = useT();
  /** 与知识库页共用同一份缓存，打开员工抽屉不会再次扫描目录 */
  const { items: catalog, loading, error: loadError } =
    useAssetCatalog(useKnowledgeBasesStore);

  return (
    <AssetBindTab<KnowledgeBaseAsset, EmployeeKnowledge>
      intro={t("assets.kbTab.intro")}
      catalog={catalog}
      loading={loading}
      error={
        loadError
          ? t("assets.kbTab.loadFailed", { error: loadError })
          : null
      }
      loadingText={t("assets.kbTab.scanning")}
      empty={{
        icon: Library,
        text: t("assets.kbTab.empty"),
        hint: t("assets.kbTab.emptyHint"),
      }}
      bindings={bases}
      onChange={onChange}
      getAssetId={(asset) => asset.id}
      getBindingAssetId={(binding) => binding.assetId}
      makeBinding={(asset) => ({
        assetId: asset.id,
        name: asset.name,
        enabled: true,
      })}
      toggleLabel={t("assets.kbTab.toggle")}
      orphanHint={t("assets.kbTab.orphanHint")}
      renderAssetMeta={(asset) => (
        <>
          <AssetBindName name={asset.name}>
            <BindChip icon={FileText}>{asset.documentCount}</BindChip>
          </AssetBindName>
          <p
            title={asset.path}
            className="mt-0.5 line-clamp-2 ui-type-body text-text-muted"
          >
            {asset.description || t("assets.kbTab.noDesc")}
          </p>
        </>
      )}
      renderAssetNote={(asset) =>
        asset.documentCount === 0 ? (
          <p className="mt-1.5 ui-type-note text-text-muted">
            {t("assets.kbTab.noDocs")}
          </p>
        ) : null
      }
      renderOrphanMeta={(binding) => (
        <>
          <AssetBindName name={binding.name || binding.assetId}>
            <BindChip tone="error">{t("assets.kbTab.invalid")}</BindChip>
          </AssetBindName>
          <p className="mt-0.5 truncate ui-type-code text-text-muted">
            {t("assets.kbTab.notExist")}
          </p>
        </>
      )}
      renderOrphanNote={() => (
        <p className="mt-1.5 ui-type-note text-error">
          {t("assets.kbTab.missingNote")}
        </p>
      )}
    />
  );
}
