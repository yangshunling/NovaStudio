/**
 * 只读 Agent 信息页
 *
 * 不提供本机配置编辑表单的 Agent（例如 DeepSeek Harness：模型、凭证与
 * 权限由它自己的客户端管理）在此只读展示：
 * - 状态卡：安装状态 / 版本 / 配置位置 / 支持能力；
 * - 本机配置：配置位置与「打开所在目录」；
 * - 运行配置摘要：provider.describeRuntimeConfig() 的只读快照。
 */

import { useEffect, useState } from "react";
import { Bot, FolderOpen, ListChecks, SlidersHorizontal } from "lucide-react";
import type { AgentInfo } from "@shared/contracts/agent";
import type { TranslationKey } from "@shared/i18n";
import { ipc } from "../../../lib/ipc";
import { toMessage } from "../../../lib/utils";
import { Button } from "../../ui/Button";
import { Notice } from "../../ui/Notice";
import { Pill } from "../../ui/Pill";
import { Spinner } from "../../ui/Spinner";
import { Toggle } from "../../ui/Toggle";
import { Tooltip } from "../../ui/Tooltip";
import {
  ACCENT_TONES,
  AccentCardDecor,
  AccentIconTile,
} from "../../ui/AccentSurface";
import { useT } from "../../../i18n";
import { SectionCard } from "./SectionCard";
import { STATUS_CARD_CLASS } from "./form";

/** 能力键 → 文案；顺序与共享契约字段一致 */
const CAPABILITY_KEYS: ReadonlyArray<{
  key: keyof AgentInfo["capabilities"];
  labelKey: TranslationKey;
}> = [
  { key: "resume", labelKey: "agents.readonly.capResume" },
  { key: "sessionCleanup", labelKey: "agents.readonly.capSessionCleanup" },
  { key: "skills", labelKey: "agents.readonly.capSkills" },
  { key: "mcp", labelKey: "agents.readonly.capMcp" },
];

export function AgentReadonlyPane({
  agent,
  opening,
  onOpenConfig,
  isDefault,
  onDefaultChange,
}: {
  agent: AgentInfo;
  opening: boolean;
  onOpenConfig: () => void;
  /** 该 Agent 是否为当前默认 Agent 执行器 */
  isDefault: boolean;
  onDefaultChange: (checked: boolean) => void;
}) {
  const t = useT();
  const [runtimeConfig, setRuntimeConfig] = useState<Record<
    string,
    string
  > | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [runtimeLoading, setRuntimeLoading] = useState(true);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setRuntimeConfig(null);
    setRuntimeError(null);
    setRuntimeLoading(true);
    ipc
      .getAgentRuntimeConfig(agent.id)
      .then((config) => {
        if (!cancelled) setRuntimeConfig(config);
      })
      .catch((err) => {
        if (!cancelled) setRuntimeError(toMessage(err));
      })
      .finally(() => {
        if (!cancelled) setRuntimeLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [agent.id, reloadNonce]);

  const none = t("agents.readonly.none");
  const enabled = CAPABILITY_KEYS.filter(
    ({ key }) => agent.capabilities[key],
  ).map(({ labelKey }) => t(labelKey));
  const unsupported = CAPABILITY_KEYS.filter(
    ({ key }) => !agent.capabilities[key],
  ).map(({ labelKey }) => t(labelKey));
  const tone = ACCENT_TONES.accent;
  const runtimeEntries = Object.entries(runtimeConfig ?? {});

  return (
    <div className="space-y-stack">
      <section className={STATUS_CARD_CLASS}>
        <AccentCardDecor tone={tone} icon={Bot} />
        <div className="relative flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
          <div className="flex min-w-0 items-center gap-3">
            <AccentIconTile
              tone={tone}
              icon={Bot}
              className="h-10 w-10 rounded-xl"
              iconClassName="h-5 w-5"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate ui-type-heading text-text">
                  {agent.displayName}
                </h2>
                <Pill variant="success">{t("agents.list.installed")}</Pill>
                {isDefault && (
                  <Pill variant="accent">{t("agents.list.defaultBadge")}</Pill>
                )}
              </div>
              <p className="mt-0.5 truncate ui-type-note text-text-muted">
                {agent.status.version
                  ? t("agents.readonly.versionMeta", {
                      version: agent.status.version,
                    })
                  : (agent.configNote ?? "")}
              </p>
            </div>
          </div>

          <div className="flex flex-col items-end gap-3">
            {/* 默认 Agent 执行器开关：未单独指定执行器的场景取它 */}
            <label className="flex items-center gap-2 ui-type-note text-text-secondary">
              <span>{t("settings.general.defaultAgent.label")}</span>
              <Toggle
                checked={isDefault}
                onChange={onDefaultChange}
                label={t("settings.general.defaultAgent.label")}
              />
            </label>
            <div className="grid grid-cols-2 gap-x-8 gap-y-3">
              <StatusMetric
                label={t("agents.readonly.configPath")}
                value={agent.configPath ?? none}
              />
              <StatusMetric
                label={t("agents.readonly.configNote")}
                value={agent.configNote || none}
              />
              <StatusMetric
                label={t("agents.readonly.capabilities")}
                value={enabled.join(" · ") || none}
                tone={enabled.length > 0 ? "success" : "muted"}
              />
              <StatusMetric
                label={t("agents.readonly.capUnsupported")}
                value={unsupported.join(" · ") || none}
                tone="muted"
              />
            </div>
          </div>
        </div>
      </section>

      <SectionCard
        title={t("agents.readonly.localTitle")}
        description={t("agents.readonly.desc", { name: agent.displayName })}
        icon={SlidersHorizontal}
        action={
          <Button
            variant="ghost"
            size="sm"
            icon={
              opening ? (
                <Spinner className="h-3.5 w-3.5" />
              ) : (
                <FolderOpen className="h-3.5 w-3.5" />
              )
            }
            onClick={onOpenConfig}
            disabled={opening || !agent.configPath}
          >
            {t("agents.file.openDir")}
          </Button>
        }
      >
        {agent.configPath ? (
          <div className="rounded-xl border border-border bg-input-bg/50 px-inset py-2.5">
            <code className="block break-all ui-type-code text-text">
              {agent.configPath}
            </code>
          </div>
        ) : (
          <Notice tone="info" size="sm">
            {none}
          </Notice>
        )}
      </SectionCard>

      <SectionCard
        title={t("agents.readonly.runtimeTitle")}
        description={t("agents.readonly.runtimeDesc")}
        icon={ListChecks}
      >
        {runtimeLoading ? (
          <p className="flex items-center gap-2 ui-type-note text-text-muted">
            <Spinner className="h-3.5 w-3.5" />
            {t("agents.readonly.runtimeLoading")}
          </p>
        ) : runtimeError ? (
          <Notice
            tone="error"
            size="sm"
            action={
              <Button
                variant="ghost"
                size="xs"
                onClick={() => setReloadNonce((nonce) => nonce + 1)}
              >
                {t("agents.action.reload")}
              </Button>
            }
          >
            {t("agents.readonly.runtimeError", { error: runtimeError })}
          </Notice>
        ) : runtimeEntries.length === 0 ? (
          <p className="ui-type-note text-text-muted">
            {t("agents.readonly.runtimeEmpty")}
          </p>
        ) : (
          <dl className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {runtimeEntries.map(([key, value]) => (
              <div
                key={key}
                className="grid grid-cols-[minmax(0,180px)_minmax(0,1fr)] gap-3 px-inset py-2.5"
              >
                <dt className="ui-type-note text-text-muted">{key}</dt>
                <dd className="break-all ui-type-note font-medium text-text">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </SectionCard>
    </div>
  );
}

function StatusMetric({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string;
  tone?: "default" | "success" | "muted";
}) {
  return (
    <div className="min-w-0">
      <div className="ui-type-sub text-text-muted">{label}</div>
      <Tooltip content={value}>
        <div
          tabIndex={0}
          aria-label={value}
          className={`mt-0.5 min-w-0 truncate ui-type-body font-medium ${
            tone === "success"
              ? "text-success"
              : tone === "muted"
                ? "text-text-muted"
                : "text-text"
          }`}
        >
          {value}
        </div>
      </Tooltip>
    </div>
  );
}
