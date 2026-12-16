/**
 * 数字员工 — 技能绑定标签页
 *
 * 直接展示技能库：未绑定的条目给「添加」，已绑定的条目给启用开关与
 * 「移除」。不再经过「点添加 → 弹窗选择」两步。
 */

import { AlertTriangle, Sparkles } from "lucide-react";
import { useAssetCatalog, useSkillsStore } from "../../../stores/assets";
import {
  AssetBindName,
  AssetBindTab,
  BindChip,
} from "../AssetBindTab";
import type { EmployeeSkill, SkillAsset } from "@shared/types";
import { useT } from "../../../i18n";

export function SkillsTab({
  skills,
  onChange,
}: {
  skills: EmployeeSkill[];
  onChange: (skills: EmployeeSkill[]) => void;
}) {
  const t = useT();
  /** 可添加到员工的候选：Claude 全局技能（与技能页共用同一份缓存） */
  const { items: catalog, loading, error: loadError } =
    useAssetCatalog(useSkillsStore);

  return (
    <AssetBindTab<SkillAsset, EmployeeSkill>
      intro={t("assets.skillsTab.intro")}
      catalog={catalog}
      loading={loading}
      error={
        loadError
          ? t("assets.skillsTab.loadFailed", { error: loadError })
          : null
      }
      loadingText={t("assets.skillsTab.scanning")}
      empty={{
        icon: Sparkles,
        text: t("assets.skillsTab.empty"),
        hint: t("assets.skillsTab.emptyHint"),
      }}
      bindings={skills}
      onChange={onChange}
      getAssetId={(asset) => asset.id}
      getBindingAssetId={(binding) => binding.assetId}
      makeBinding={(asset) => ({
        assetId: asset.id,
        name: asset.name,
        enabled: true,
      })}
      toggleLabel={t("assets.skillsTab.toggle")}
      orphanHint={t("assets.skillsTab.orphanHint")}
      renderAssetMeta={(asset) => {
        const problems = asset.valid ? [] : asset.problems;
        return (
          <>
            <AssetBindName name={asset.name}>
              {problems.length > 0 && (
                <BindChip
                  icon={AlertTriangle}
                  tone="error"
                  title={problems.join("\n")}
                >
                  {t("common.needAttention")}
                </BindChip>
              )}
            </AssetBindName>
            <p
              title={asset.path}
              className="mt-0.5 truncate ui-type-code text-text-muted"
            >
              {asset.path}
            </p>
          </>
        );
      }}
      renderAssetNote={(asset) => {
        const problems = asset.valid ? [] : asset.problems;
        return problems.length > 0 ? (
          <p className="mt-1.5 ui-type-note text-error">
            {problems.join(t("assets.skillsTab.sep"))}
          </p>
        ) : null;
      }}
      renderOrphanMeta={(skill, asset) => {
        const legacy = !skill.assetId;
        const missing = !legacy && !asset;
        const problems = asset && !asset.valid ? asset.problems : [];
        return (
          <>
            <AssetBindName name={asset?.name || skill.name}>
              {legacy && (
                <BindChip tone="warn">{t("assets.skillsTab.legacyPath")}</BindChip>
              )}
              {missing && (
                <BindChip tone="error">{t("assets.skillsTab.invalid")}</BindChip>
              )}
              {problems.length > 0 && (
                <BindChip
                  icon={AlertTriangle}
                  tone="error"
                  title={problems.join("\n")}
                >
                  {t("common.needAttention")}
                </BindChip>
              )}
            </AssetBindName>
            <p
              title={asset?.path || skill.source || undefined}
              className="mt-0.5 truncate ui-type-code text-text-muted"
            >
              {asset?.path || skill.source || "—"}
            </p>
          </>
        );
      }}
      renderOrphanNote={(skill, asset) => {
        const legacy = !skill.assetId;
        const missing = !legacy && !asset;
        const problems = asset && !asset.valid ? asset.problems : [];
        return (
          <>
            {missing && (
              <p className="mt-1.5 ui-type-note text-error">
                {t("assets.skillsTab.missingNote")}
              </p>
            )}
            {legacy && (
              <p className="mt-1.5 ui-type-note text-text-muted">
                {t("assets.skillsTab.legacyNote")}
              </p>
            )}
            {problems.length > 0 && (
              <p className="mt-1.5 ui-type-note text-error">
                {problems.join(t("assets.skillsTab.sep"))}
              </p>
            )}
          </>
        );
      }}
    />
  );
}
