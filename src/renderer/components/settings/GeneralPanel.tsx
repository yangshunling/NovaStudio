/**
 * 通用设置：新建会话的默认值、界面语言、系统通知
 *
 * 只放「没有更合适归属」的全局默认项；视觉与自动化各有独立分组。
 */

import { useChatStore } from "../../stores/chat";
import { useAppSettingsStore } from "../../hooks/useAppSettings";
import { ipc } from "../../lib/ipc";
import { useT } from "../../i18n";
import { LOCALE_OPTIONS, normalizeLocale } from "@shared/i18n";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import { Toggle } from "../ui/Toggle";
import { Tooltip } from "../ui/Tooltip";
import { SettingsCard, SettingsPage, SettingsRow } from "./SettingsLayout";

/** 设置行内下拉框的统一宽度（右边缘对齐） */
const SETTING_SELECT_CLASS =
  "ui-ring h-control-lg w-40 rounded-lg bg-input-bg px-inset ui-type-note text-text";
const DEFAULT_CWD_MAX_WIDTH_CLASS =
  "max-w-[var(--c-size-toolbar-max)] truncate ui-type-note text-text-secondary";

function DefaultAgentRow() {
  const t = useT();
  const agents = useChatStore((s) => s.agents);
  const selectedAgentId = useChatStore((s) => s.selectedAgentId);
  const selectAgent = useChatStore((s) => s.selectAgent);

  const installed = agents.filter((agent) => agent.status.installed);

  return (
    <SettingsRow
      label={t("settings.general.defaultAgent.label")}
      hint={t("settings.general.defaultAgent.hint")}
    >
      <Select
        value={selectedAgentId}
        onChange={selectAgent}
        disabled={installed.length === 0}
        placeholder={
          installed.length === 0
            ? t("settings.general.defaultAgent.none")
            : t("settings.general.defaultAgent.placeholder")
        }
        className={SETTING_SELECT_CLASS}
        options={installed.map((agent) => ({
          value: agent.id,
          label: agent.displayName,
        }))}
      />
    </SettingsRow>
  );
}

function DefaultCwdRow() {
  const t = useT();
  const defaultCwd = useAppSettingsStore((s) => s.defaultCwd);
  const update = useAppSettingsStore((s) => s.update);

  const handlePick = async () => {
    const picked = await ipc.pickDirectory();
    if (picked) await update({ defaultCwd: picked });
  };

  const homeLabel = t("settings.general.defaultCwd.userHome");

  return (
    <SettingsRow
      label={t("settings.general.defaultCwd.label")}
      hint={t("settings.general.defaultCwd.hint")}
    >
      <Tooltip content={defaultCwd || homeLabel}>
        <span
          tabIndex={0}
          aria-label={defaultCwd || homeLabel}
          className={DEFAULT_CWD_MAX_WIDTH_CLASS}
        >
          {defaultCwd || homeLabel}
        </span>
      </Tooltip>
      <Button size="sm" variant="ghost" onClick={() => void handlePick()}>
        {t("settings.general.defaultCwd.choose")}
      </Button>
      {defaultCwd && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => void update({ defaultCwd: "" })}
        >
          {t("settings.general.defaultCwd.clear")}
        </Button>
      )}
    </SettingsRow>
  );
}

function LanguageRow() {
  const t = useT();
  const language = useAppSettingsStore((s) => s.language);
  const update = useAppSettingsStore((s) => s.update);

  return (
    <SettingsRow
      label={t("settings.general.language.label")}
      hint={t("settings.general.language.hint")}
    >
      <Select
        value={language}
        onChange={(next) => void update({ language: normalizeLocale(next) })}
        className={SETTING_SELECT_CLASS}
        options={LOCALE_OPTIONS.map((option) => ({
          value: option.value,
          label: option.label,
        }))}
      />
    </SettingsRow>
  );
}

function DesktopNotificationsRow() {
  const t = useT();
  const desktopNotifications = useAppSettingsStore(
    (s) => s.desktopNotifications,
  );
  const update = useAppSettingsStore((s) => s.update);

  return (
    <SettingsRow
      label={t("settings.general.desktopNotifications.label")}
      hint={t("settings.general.desktopNotifications.hint")}
    >
      <Toggle
        checked={desktopNotifications}
        onChange={(checked) => void update({ desktopNotifications: checked })}
        label={t("settings.general.desktopNotifications.label")}
      />
    </SettingsRow>
  );
}

export function GeneralPanel() {
  const t = useT();
  return (
    <SettingsPage
      title={t("settings.general.title")}
      description={t("settings.general.description")}
    >
      <SettingsCard>
        <DefaultAgentRow />
        <DefaultCwdRow />
        <LanguageRow />
      </SettingsCard>
      <SettingsCard title={t("settings.general.notifications.title")}>
        <DesktopNotificationsRow />
      </SettingsCard>
    </SettingsPage>
  );
}
