import {
  ArrowUpCircle,
  Eye,
  EyeOff,
  FolderOpen,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type {
  AgentInfo,
  AgentModelEntry,
  AgentSettingsView,
} from "@shared/contracts/agent";
import { Button } from "../../ui/Button";
import { IconButton } from "../../ui/IconButton";
import { Combobox } from "../../ui/Combobox";
import type { ComboboxOption } from "../../ui/Combobox";
import { Field, FORM_INPUT_CLASS, TextInput } from "../../ui/Field";
import { Select } from "../../ui/Select";
import type { SelectOption } from "../../ui/Select";
import { Spinner } from "../../ui/Spinner";
import { useT } from "../../../i18n";
import { useAppSettingsStore } from "../../../hooks/useAppSettings";
import { getEffortOptions } from "@shared/effort";
import type { useAgentUpgrade } from "../useAgentUpgrade";
import { SectionCard } from "./SectionCard";
import { VersionTile } from "./VersionTile";
import {
  LOG_MAX_HEIGHT_CLASS,
  SPLIT_INPUT_CLASS,
  contextOptions,
} from "./form";
import type { FormState } from "./form";

/** 已安装态的配置分区：连接 / 默认模型 / 权限 / 配置文件 / 升级 */
export function SettingsSections({
  selected,
  form,
  settings,
  modelNameOptions,
  modelListHint,
  refreshModelList,
  permissionOptions,
  patchForm,
  patchDefaultModel,
  showKey,
  onToggleShowKey,
  opening,
  handleOpenConfig,
  upgrade,
}: {
  selected: AgentInfo;
  form: FormState;
  settings: AgentSettingsView;
  modelNameOptions: ReadonlyArray<ComboboxOption>;
  modelListHint: string;
  refreshModelList: () => Promise<void>;
  permissionOptions: SelectOption[];
  patchForm: (patch: Partial<FormState>) => void;
  patchDefaultModel: (patch: Partial<AgentModelEntry>) => void;
  showKey: boolean;
  onToggleShowKey: () => void;
  opening: boolean;
  handleOpenConfig: () => Promise<void>;
  upgrade: ReturnType<typeof useAgentUpgrade>;
}) {
  const t = useT();
  const locale = useAppSettingsStore((s) => s.language);
  const effortOptions = getEffortOptions(locale).map((option) => ({
    value: option.value,
    label: option.label,
    description: option.description,
  }));
  const effortValue = form.effortLevel.trim();
  const effortSelectOptions =
    !effortValue || effortOptions.some((option) => option.value === effortValue)
      ? effortOptions
      : [
          {
            value: effortValue,
            label: t("agents.view.effortCustomLabel", { value: effortValue }),
            description: t("chat.effort.customDescription"),
          },
          ...effortOptions,
        ];

  return (
    <>
      <SectionCard
        id="agent-connection"
        title={t("agents.connection.title")}
        description={t("agents.connection.desc")}
        icon={KeyRound}
      >
        <div className="space-y-4">
          <Field
            label="Base URL"
            hint={t("agents.connection.baseUrlHint")}
          >
            <TextInput
              value={form.baseUrl}
              onChange={(event) =>
                patchForm({ baseUrl: event.target.value })
              }
              placeholder="https://api.anthropic.com"
              spellCheck={false}
            />
          </Field>

          <Field
            label="API Key"
            hint={t("agents.connection.apiKeyHint")}
          >
            <div className="relative">
              <TextInput
                type={showKey ? "text" : "password"}
                value={form.apiKey}
                onChange={(event) =>
                  patchForm({ apiKey: event.target.value })
                }
                placeholder={
                  settings.hasApiKey
                    ? t("agents.connection.apiKeyConfigured")
                    : t("agents.connection.apiKeyMissing")
                }
                spellCheck={false}
                autoComplete="off"
                className="pr-12"
              />
              <IconButton
                icon={
                  showKey ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )
                }
                label={
                  showKey
                    ? t("agents.connection.hideKey")
                    : t("agents.connection.showKey")
                }
                size="xs"
                tone="muted"
                onClick={onToggleShowKey}
                className="absolute right-1.5 top-1/2 -translate-y-1/2"
              />
            </div>
          </Field>
        </div>
      </SectionCard>

      <SectionCard
        id="agent-model"
        title={t("agents.model.title")}
        description={t("agents.model.desc")}
        icon={Sparkles}
      >
        <div className="space-y-4">
          <Field
            label={t("agents.model.fieldLabel")}
            hint={modelListHint}
          >
            <div className="flex items-center gap-2">
              <Combobox
                value={form.defaultModel.name}
                onChange={(name) => patchDefaultModel({ name })}
                options={modelNameOptions}
                onOpen={refreshModelList}
                placeholder={t("agents.connection.modelPlaceholder")}
                aria-label={t("agents.connection.modelAria")}
                className="min-w-0 flex-1"
              />
              <Select
                value={form.defaultModel.context}
                onChange={(context) =>
                  patchDefaultModel({ context })
                }
                options={contextOptions(
                  form.defaultModel.context,
                  t("agents.view.contextDefault"),
                )}
                aria-label={t("agents.connection.contextAria")}
                className={`${SPLIT_INPUT_CLASS} w-28 shrink-0`}
                minMenuWidth={120}
              />
            </div>
          </Field>
          <Field
            label={t("agents.model.effortLabel")}
            hint={t("agents.model.effortHint")}
          >
            <Select
              value={form.effortLevel}
              onChange={(value) => patchForm({ effortLevel: value })}
              className={FORM_INPUT_CLASS}
              minMenuWidth={300}
              options={effortSelectOptions}
            />
          </Field>
        </div>
      </SectionCard>

      <SectionCard
        id="agent-permission"
        title={t("agents.permission.title")}
        description={t("agents.permission.desc")}
        icon={ShieldCheck}
      >
        <Field
          label={t("agents.permission.modeLabel")}
          hint={
            permissionOptions.find(
              (option) => option.value === form.permissionMode,
            )?.description
          }
        >
          <Select
            value={form.permissionMode}
            onChange={(value) =>
              patchForm({ permissionMode: value })
            }
            className={FORM_INPUT_CLASS}
            minMenuWidth={380}
            options={permissionOptions}
          />
        </Field>
      </SectionCard>

      <SectionCard
        id="agent-file"
        title={t("agents.file.title")}
        description={t("agents.file.desc")}
        icon={FolderOpen}
      >
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-input-bg px-3 py-2.5 ui-type-sub text-text-muted">
          <FolderOpen className="h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 flex-1 break-all ui-type-code-sm">
            {settings.settingsPath}
          </span>
          <Button
            variant="ghost"
            size="xs"
            onClick={handleOpenConfig}
            disabled={opening}
            className="text-accent"
            icon={
              opening ? (
                <Spinner className="h-3.5 w-3.5" />
              ) : (
                <FolderOpen className="h-3.5 w-3.5" />
              )
            }
          >
            {t("agents.file.openDir")}
          </Button>
        </div>
        <p className="mt-2 ui-type-sub text-text-muted">
          {settings.exists
            ? t("agents.file.exists")
            : t("agents.file.notCreated")}
        </p>
      </SectionCard>

      <SectionCard
        id="agent-upgrade"
        title={t("agents.upgrade.title")}
        description={t("agents.upgrade.desc")}
        icon={ArrowUpCircle}
        action={
          upgrade.check?.updateAvailable ? (
            <span className="shrink-0 ui-type-sub text-accent">
              {t("agents.upgrade.available", {
                version: upgrade.check.latestVersion ?? "",
              })}
            </span>
          ) : undefined
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <VersionTile
              label={t("agents.upgrade.currentVersion")}
              value={selected.status.version ?? t("common.unknown")}
            />
            <VersionTile
              label={t("agents.upgrade.latestVersion")}
              value={
                upgrade.checking
                  ? t("agents.upgrade.checking")
                  : upgrade.check?.latestVersion ?? t("common.unknown")
              }
            />
          </div>

          <p className="ui-type-sub text-text-muted">
            {upgrade.statusText}
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              icon={
                upgrade.checking ? (
                  <Spinner className="h-3.5 w-3.5" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )
              }
              onClick={() => void upgrade.checkUpgrade(true)}
              disabled={upgrade.checking || upgrade.upgrading}
            >
              {t("agents.upgrade.check")}
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={upgrade.upgrading}
              icon={<ArrowUpCircle className="h-3.5 w-3.5" />}
              onClick={() => void upgrade.runUpgrade()}
              disabled={upgrade.disabled}
            >
              {t("agents.upgrade.upgrade")}
            </Button>
            <span className="ui-type-sub text-text-muted">
              {t("agents.upgrade.dontClose")}
            </span>
          </div>

          {(upgrade.upgrading || upgrade.log) && (
            <pre className={`${LOG_MAX_HEIGHT_CLASS} overflow-auto whitespace-pre-wrap break-all rounded-lg border border-border bg-input-bg px-3 py-2 ui-type-code text-text-secondary`}>
              {upgrade.log || t("agents.upgrade.inProgress")}
            </pre>
          )}
        </div>
      </SectionCard>
    </>
  );
}
