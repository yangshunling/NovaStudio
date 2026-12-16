/**
 * 关于与更新：产品信息、运行环境、版本更新
 */

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import logoUrl from "../../assets/logo.png";
import { ipc } from "../../lib/ipc";
import { confirmDialog } from "../../stores/confirm";
import { setUpdaterState, useUpdaterStore } from "../../stores/updater";
import type { AppInfo } from "@shared/types";
import { useT, type TFunction } from "../../i18n";
import { Button } from "../ui/Button";
import { Pill } from "../ui/Pill";
import { Spinner } from "../ui/Spinner";
import { SettingsCard, SettingsPage } from "./SettingsLayout";

function platformLabel(platform: string, t: TFunction): string {
  switch (platform) {
    case "win32":
      return "Windows";
    case "darwin":
      return "macOS";
    case "linux":
      return "Linux";
    default:
      return platform || t("common.unknown");
  }
}

/** 关于页的一行：左侧名称，右侧值或操作 */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-2.5">
      <span className="ui-type-note text-text-muted">{label}</span>
      <div className="flex min-w-0 items-center justify-end gap-2">
        {children}
      </div>
    </div>
  );
}

/** 「名称 - 值」的一行 */
function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <Row label={label}>
      <span className="select-text ui-type-note text-text-secondary">
        {value}
      </span>
    </Row>
  );
}

function UpdateCard() {
  const t = useT();
  // 更新状态由 App 启动时统一同步，打开设置页不会重新订阅
  const state = useUpdaterStore((s) => s.state);

  const handleCheck = async () => {
    setUpdaterState(await ipc.checkForUpdates());
  };

  const handleDownload = async () => {
    await ipc.downloadUpdate();
  };

  const handleInstall = async () => {
    const confirmed = await confirmDialog({
      title: t("settings.about.update.restartTitle"),
      message: t("settings.about.update.restartMessage"),
      confirmLabel: t("settings.about.update.restartInstall"),
    });
    if (!confirmed) return;
    await ipc.installUpdate();
  };

  if (!state) {
    return (
      <SettingsCard
        title={t("settings.about.update.title")}
        description={t("settings.about.update.reading")}
      />
    );
  }

  const { phase, version, percent, message, supported } = state;
  const versionLabel = version
    ? `v${version}`
    : t("settings.about.update.newVersion");

  return (
    <SettingsCard
      title={t("settings.about.update.title")}
      description={
        supported
          ? t("settings.about.update.description.supported")
          : t("settings.about.update.description.unsupported")
      }
    >
      {phase === "idle" && (
        <Row label={t("settings.about.update.status")}>
          <span className="ui-type-note text-text-muted">
            {supported
              ? t("settings.about.update.notChecked")
              : t("settings.about.update.unsupportedDev")}
          </span>
          {supported && (
            <Button size="xs" onClick={() => void handleCheck()}>
              {t("settings.about.update.check")}
            </Button>
          )}
        </Row>
      )}

      {phase === "checking" && (
        <Row label={t("settings.about.update.status")}>
          <Spinner className="h-3.5 w-3.5 text-text-muted" />
          <span className="ui-type-note text-text-secondary">
            {t("settings.about.update.checking")}
          </span>
        </Row>
      )}

      {phase === "up-to-date" && (
        <Row label={t("settings.about.update.status")}>
          <Pill toneClassName="border-success/30 text-success">
            {t("settings.about.update.upToDate")}
          </Pill>
          <Button size="xs" onClick={() => void handleCheck()}>
            {t("settings.about.update.check")}
          </Button>
        </Row>
      )}

      {phase === "available" && (
        <Row label={t("settings.about.update.status")}>
          <span className="ui-type-note text-text-secondary">
            {t("settings.about.update.available")}
          </span>
          <Pill variant="accent">{versionLabel}</Pill>
          <Button
            size="xs"
            variant="primary"
            onClick={() => void handleDownload()}
          >
            {t("settings.about.update.download")}
          </Button>
        </Row>
      )}

      {phase === "downloading" && (
        <>
          <Row label={t("settings.about.update.status")}>
            <span className="ui-type-note text-text-secondary">
              {t("settings.about.update.downloading", { version: versionLabel })}
            </span>
          </Row>
          <div className="flex items-center justify-between gap-4 px-4 py-2.5">
            <span className="ui-type-note text-text-muted">
              {t("settings.about.update.progress")}
            </span>
            <div className="flex min-w-0 flex-1 items-center justify-end gap-3">
              <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-active">
                <div
                  className="h-full rounded-full bg-accent transition-[width]"
                  style={{ width: `${percent}%` }}
                />
              </div>
              <span className="w-9 shrink-0 text-right tabular-nums ui-type-note text-text-secondary">
                {percent}%
              </span>
            </div>
          </div>
        </>
      )}

      {phase === "downloaded" && (
        <Row label={t("settings.about.update.status")}>
          <Pill toneClassName="border-success/30 text-success">
            {t("settings.about.update.downloaded", { version: versionLabel })}
          </Pill>
          <Button
            size="xs"
            variant="primary"
            onClick={() => void handleInstall()}
          >
            {t("settings.about.update.restartInstall")}
          </Button>
        </Row>
      )}

      {phase === "error" && (
        <>
          <Row label={t("settings.about.update.status")}>
            <Pill variant="error">{t("settings.about.update.checkFailed")}</Pill>
            {supported && (
              <Button size="xs" onClick={() => void handleCheck()}>
                {t("settings.about.update.retry")}
              </Button>
            )}
          </Row>
          <p className="px-4 py-2.5 ui-type-note text-error">
            {message ?? t("settings.about.update.checkFailedMessage")}
          </p>
        </>
      )}
    </SettingsCard>
  );
}

export function AboutPanel() {
  const t = useT();
  const [info, setInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    void ipc
      .getAppInfo()
      .then((next) => setInfo(next))
      .catch(() => {});
  }, []);

  return (
    <SettingsPage
      title={t("settings.about.title")}
      description={t("settings.about.description")}
    >
      {/* 品牌区 */}
      <div className="flex items-center gap-4 rounded-xl border border-border bg-surface px-4 py-4">
        <img
          src={logoUrl}
          alt="Nova Studio"
          className="h-14 w-14 shrink-0 rounded-xl object-cover"
        />
        <div className="min-w-0">
          <p className="ui-type-item font-medium text-text">Nova Studio</p>
          <p className="mt-0.5 ui-type-note text-text-muted">
            {t("settings.about.tagline")}
          </p>
        </div>
      </div>

      <SettingsCard
        title={t("settings.about.versionInfo.title")}
        description={t("settings.about.versionInfo.description")}
      >
        <InfoRow
          label={t("settings.about.version")}
          value={info ? `v${info.version}` : "—"}
        />
        <InfoRow label="Electron" value={info?.electron || "—"} />
        <InfoRow label="Chromium" value={info?.chrome || "—"} />
        <InfoRow label="Node.js" value={info?.node || "—"} />
        <InfoRow
          label={t("settings.about.os")}
          value={info ? `${platformLabel(info.platform, t)} · ${info.arch}` : "—"}
        />
      </SettingsCard>

      <UpdateCard />
    </SettingsPage>
  );
}
