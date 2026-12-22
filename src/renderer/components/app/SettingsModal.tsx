/**
 * 设置弹框 — 基于通用 Modal 的模态框
 *
 * 只负责左侧导航与面板切换；各分组的内容拆在 components/settings/ 下，
 * 新增分组时在这里加一行菜单即可。
 */

import { useEffect, useState } from "react";
import {
  Info,
  Palette,
  SlidersHorizontal,
  Type,
  Workflow,
} from "lucide-react";
import { Modal, ModalHeader } from "../ui/Modal";
import { Tooltip } from "../ui/Tooltip";
import { useChatStore } from "../../stores/chat";
import { hasUpdateNotice, useUpdaterStore } from "../../stores/updater";
import { loadAppSettings } from "../../hooks/useAppSettings";
import { useT } from "../../i18n";
import type { TranslationKey } from "@shared/i18n";
import { GeneralPanel } from "../settings/GeneralPanel";
import { ThemePanel } from "../settings/ThemePanel";
import { FontPanel } from "../settings/FontPanel";
import { AutomationPanel } from "../settings/AutomationPanel";
import { AboutPanel } from "../settings/AboutPanel";

type SettingsSection =
  | "general"
  | "theme"
  | "font"
  | "automation"
  | "about";

/** 左侧菜单项：新增设置分组只需在这里加一行 */
const SETTINGS_SECTIONS: Array<{
  id: SettingsSection;
  labelKey: TranslationKey;
  Icon: typeof SlidersHorizontal;
}> = [
  { id: "general", labelKey: "settings.modal.sections.general", Icon: SlidersHorizontal },
  { id: "theme", labelKey: "settings.modal.sections.theme", Icon: Palette },
  { id: "font", labelKey: "settings.modal.sections.font", Icon: Type },
  { id: "automation", labelKey: "settings.modal.sections.automation", Icon: Workflow },
  { id: "about", labelKey: "settings.modal.sections.about", Icon: Info },
];

export function SettingsModal({ open = true }: { open?: boolean }) {
  const t = useT();
  const setShowSettings = useChatStore((s) => s.setShowSettings);
  const updateNotice = useUpdaterStore((s) => hasUpdateNotice(s.state));
  const [section, setSection] = useState<SettingsSection>("general");

  // 运行设置是共享状态：打开设置页时读一次，之后各面板共用
  useEffect(() => {
    void loadAppSettings();
  }, []);

  return (
    // App 负责在首次打开后保持挂载，open 变化时 Modal 自己播完退场
    <Modal
      open={open}
      onClose={() => setShowSettings(false)}
      size={{
        width: "var(--c-layout-modal-w)",
        height: "var(--c-layout-modal-h)",
        maxWidth: "var(--c-layout-modal-max-w, 1200px)",
        maxHeight: "var(--c-layout-modal-max-h, 800px)",
      }}
    >
      {/* 弹框头 */}
      <ModalHeader
        title={t("settings.modal.title")}
        onClose={() => setShowSettings(false)}
        className="h-[var(--c-layout-header)] shrink-0 border-b border-border px-page"
      />

      {/* 弹框正文：左侧菜单 + 右侧内容 */}
      <div className="flex flex-1 overflow-hidden">
        {/* 左侧菜单 */}
        <aside className="flex w-[var(--c-layout-menu)] shrink-0 flex-col gap-1 border-r border-border bg-surface-2 p-2.5">
          <p className="px-2 pb-1.5 pt-1 ui-type-sub font-medium text-text-muted">
            {t("settings.modal.title")}
          </p>
          {SETTINGS_SECTIONS.map(({ id, labelKey, Icon }) => {
            const active = section === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                aria-current={active ? "page" : undefined}
                className={`relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 ui-type-body font-medium transition-colors ${
                  active
                    ? "ui-row-active text-text"
                    : "text-text-secondary hover:bg-surface-hover hover:text-text"
                }`}
              >
                <span
                  aria-hidden
                  className="ui-row-rail absolute left-0 top-1/2 h-5 w-indicator -translate-y-1/2 rounded-full"
                />
                <span
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-md ${
                    active
                      ? "bg-accent-soft text-accent"
                      : "bg-surface-hover text-text-muted"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </span>
                {t(labelKey)}
                {id === "about" && updateNotice && (
                  <Tooltip content={t("sidebar.updateAvailable")}>
                    <span
                      role="img"
                      aria-label={t("sidebar.updateAvailable")}
                      className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-error"
                    />
                  </Tooltip>
                )}
              </button>
            );
          })}
        </aside>

        {/* 右侧内容区 */}
        <div className="flex-1 overflow-y-auto p-page">
          {section === "general" && <GeneralPanel />}
          {section === "theme" && <ThemePanel />}
          {section === "font" && <FontPanel />}
          {section === "automation" && <AutomationPanel />}
          {section === "about" && <AboutPanel />}
        </div>
      </div>
    </Modal>
  );
}
