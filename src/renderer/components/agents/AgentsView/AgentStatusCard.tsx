import { Bot } from "lucide-react";
import type { AgentInfo } from "@shared/contracts/agent";
import { Pill } from "../../ui/Pill";
import { Toggle } from "../../ui/Toggle";
import { Tooltip } from "../../ui/Tooltip";
import {
  ACCENT_TONES,
  AccentCardDecor,
  AccentIconTile,
} from "../../ui/AccentSurface";
import { useT } from "../../../i18n";
import { STATUS_CARD_CLASS } from "./form";
import type { FormState } from "./form";

export function AgentStatusCard({
  agent,
  form,
  hasApiKey,
  isDefault,
  onDefaultChange,
}: {
  agent: AgentInfo;
  form: FormState;
  hasApiKey: boolean;
  /** 该 Agent 是否为当前默认 Agent 执行器 */
  isDefault: boolean;
  onDefaultChange: (checked: boolean) => void;
}) {
  const t = useT();
  const hasCustomEndpoint = form.baseUrl.trim() !== "";
  const modelLabel = form.defaultModel.name
    ? `${form.defaultModel.name}${
        form.defaultModel.context ? ` [${form.defaultModel.context}]` : ""
      }`
    : t("agents.statusCard.followDefault");

  const tone = ACCENT_TONES.accent;
  return (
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
              <Pill variant={agent.status.installed ? "success" : "error"}>
                {agent.status.installed
                  ? t("agents.list.installed")
                  : t("agents.list.notInstalled")}
              </Pill>
              {isDefault && (
                <Pill variant="accent">{t("agents.list.defaultBadge")}</Pill>
              )}
            </div>
            <p className="mt-0.5 truncate ui-type-note text-text-muted">
              {agent.status.version
                ? t("agents.statusCard.versionMeta", {
                    version: agent.status.version,
                  })
                : t("agents.statusCard.meta")}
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
              label={t("agents.statusCard.endpoint")}
              value={
                hasCustomEndpoint
                  ? t("agents.statusCard.endpointCustom")
                  : t("agents.statusCard.endpointOfficial")
              }
            />
            <StatusMetric
              label="API Key"
              value={
                hasApiKey
                  ? t("agents.statusCard.configured")
                  : t("agents.statusCard.notConfigured")
              }
              tone={hasApiKey ? "success" : "muted"}
            />
            <StatusMetric
              label={t("agents.statusCard.defaultModel")}
              value={modelLabel}
            />
            <StatusMetric
              label={t("agents.statusCard.permissionMode")}
              value={form.permissionMode}
            />
            <StatusMetric
              label={t("agents.statusCard.effortLevel")}
              value={
                form.effortLevel.trim() || t("agents.statusCard.effortDefault")
              }
            />
          </div>
        </div>
      </div>
    </section>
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
    <div className="flex min-w-0 items-baseline gap-2">
      <span className="shrink-0 ui-type-sub text-text-muted">{label}</span>
      <Tooltip content={value}>
        <div
          tabIndex={0}
          aria-label={value}
          className={`min-w-0 truncate ui-type-note font-medium ${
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
