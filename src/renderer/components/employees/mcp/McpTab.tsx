/**
 * 数字员工 — MCP 绑定标签页
 *
 * 直接展示 MCP 库：未绑定的条目给「添加」，已绑定的条目给启用开关与
 * 「移除」。不再经过「点添加 → 弹窗选择」两步。
 */

import { useState } from "react";
import { AlertTriangle, KeyRound, Plug, Upload } from "lucide-react";
import { IconButton } from "../../ui/IconButton";
import { Spinner } from "../../ui/Spinner";
import { ipc } from "../../../lib/ipc";
import {
  useAssetCatalog,
  useMcpServersStore,
} from "../../../stores/assets";
import { toast } from "../../../stores/toast";
import { splitArgs } from "@shared/mcp";
import {
  MCP_TRANSPORT_CLASS,
  MCP_TRANSPORT_LABEL,
} from "../../mcp/presentation";
import {
  AssetBindName,
  AssetBindTab,
  BindChip,
} from "../AssetBindTab";
import type {
  EmployeeMcpServer,
  McpServerAsset,
  McpServerDraft,
} from "@shared/types";
import { errorMessage } from "@shared/error";
import { useT } from "../../../i18n";

export function McpTab({
  servers,
  onChange,
}: {
  servers: EmployeeMcpServer[];
  onChange: (servers: EmployeeMcpServer[]) => void;
}) {
  const t = useT();
  /** MCP 库中的全部资产：既作候选，也用于判断已绑定条目是否仍存在 */
  const { items: catalog, loading, error: loadError, setItems: setCatalog } =
    useAssetCatalog(useMcpServersStore);
  /** 正在迁移的旧版绑定下标：请求在途时禁用按钮，避免双击创建重复资产 */
  const [migrating, setMigrating] = useState<Set<number>>(new Set());

  const migrateLegacy = async (binding: EmployeeMcpServer, index: number) => {
    if (binding.assetId || migrating.has(index)) return;
    setMigrating((current) => new Set(current).add(index));

    const rawName = binding.name?.trim() || "mcp";
    const draft: McpServerDraft = {
      name: /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(rawName)
        ? rawName
        : `mcp-${index + 1}`,
      description: "",
      transport: "stdio",
      command: binding.command ?? "",
      args: splitArgs(binding.args ?? "").join("\n"),
      env: binding.env ?? "",
      url: "",
      headers: "",
    };

    try {
      const result = await ipc.createMcpServer(draft);
      if (!result.ok) {
        toast.error(result.error, 5000);
        return;
      }
      // 同步到共享缓存，切到 MCP 页时不会出现刚迁移完却看不到的假象
      setCatalog((current) => [...current, result.asset]);

      onChange(
        servers.map((server, i) =>
          i === index
            ? {
                assetId: result.asset.id,
                name: result.asset.name,
                enabled: server.enabled,
              }
            : server,
        ),
      );
      toast.success(t("assets.mcpTab.migrated"));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setMigrating((current) => {
        const next = new Set(current);
        next.delete(index);
        return next;
      });
    }
  };

  return (
    <AssetBindTab<McpServerAsset, EmployeeMcpServer>
      intro={t("assets.mcpTab.intro")}
      catalog={catalog}
      loading={loading}
      error={
        loadError
          ? t("assets.mcpTab.loadFailed", { error: loadError })
          : null
      }
      loadingText={t("assets.mcpTab.scanning")}
      empty={{
        icon: Plug,
        text: t("assets.mcpTab.empty"),
        hint: t("assets.mcpTab.emptyHint"),
      }}
      bindings={servers}
      onChange={onChange}
      toggleLabel={t("assets.mcpTab.toggle")}
      orphanHint={t("assets.mcpTab.orphanHint")}
      renderAssetMeta={(asset) => {
        const problems = asset.valid ? [] : asset.problems;
        return (
          <>
            <AssetBindName name={asset.name}>
              <BindChip className={MCP_TRANSPORT_CLASS[asset.transport]}>
                {MCP_TRANSPORT_LABEL[asset.transport]}
              </BindChip>
              {asset.hasSecrets && (
                <BindChip
                  icon={KeyRound}
                  tone="warn"
                  title={t("assets.mcpTab.secretsTitle")}
                >
                  {t("assets.mcpTab.hasSecrets")}
                </BindChip>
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
            <p className="mt-0.5 truncate ui-type-code text-text-muted">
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
      renderOrphanMeta={(binding, asset) => {
        const legacy = !binding.assetId;
        const missing = !legacy && !asset;
        return (
          <>
            <AssetBindName name={binding.name}>
              {legacy && (
                <BindChip tone="warn">{t("assets.mcpTab.legacyInline")}</BindChip>
              )}
              {missing && (
                <BindChip tone="error">{t("assets.mcpTab.invalid")}</BindChip>
              )}
            </AssetBindName>
            <p className="mt-0.5 truncate ui-type-code text-text-muted">
              {binding.command || "—"}
            </p>
          </>
        );
      }}
      renderOrphanActions={(binding, index) =>
        binding.assetId ? null : (
          <IconButton
            icon={
              migrating.has(index) ? (
                <Spinner className="h-4 w-4" />
              ) : (
                <Upload className="h-4 w-4" />
              )
            }
            label={t("assets.mcpTab.migrateTitle")}
            size="sm"
            tone="muted"
            disabled={migrating.has(index)}
            onClick={() => void migrateLegacy(binding, index)}
          />
        )
      }
      renderOrphanNote={(binding, asset) => {
        const legacy = !binding.assetId;
        const missing = !legacy && !asset;
        return (
          <>
            {missing && (
              <p className="mt-1.5 ui-type-note text-error">
                {t("assets.mcpTab.missingNote")}
              </p>
            )}
            {legacy && (
              <p className="mt-1.5 ui-type-note text-text-muted">
                {t("assets.mcpTab.legacyNote")}
              </p>
            )}
          </>
        );
      }}
    />
  );
}
