/**
 * 外观设置：主题、字体与界面字号
 */

import { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { useTheme } from "../../hooks/useTheme";
import { FONT_PRESETS, fontFamilyCss } from "../../skins/typography";
import { skinTextKeys } from "../../skins/registry";
import { ipc } from "../../lib/ipc";
import { Combobox, type ComboboxOption } from "../ui/Combobox";
import { useT } from "../../i18n";
import {
  OptionButton,
  SettingsCard,
  SettingsPage,
  SettingsRow,
} from "./SettingsLayout";

const FONT_SIZE_OPTIONS = [12, 13, 14, 15, 16] as const;

function ThemeCard() {
  const t = useT();
  const { currentTheme, setTheme, skins } = useTheme();

  return (
    <SettingsCard
      title={t("settings.appearance.theme.title")}
      description={t("settings.appearance.theme.description")}
    >
      <div className="p-4">
        <div className="grid grid-cols-2 gap-3">
          {skins.map((skin) => {
            const active = skin.id === currentTheme;
            const textKeys = skinTextKeys(skin.id);
            return (
              <button
                key={skin.id}
                type="button"
                onClick={() => setTheme(skin.id)}
                aria-pressed={active}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  active
                    ? "border-accent bg-accent-soft"
                    : "border-border hover:border-border-strong hover:bg-surface-hover"
                }`}
              >
                {/* 预览直接用皮肤自己的 token：data-theme 让变量在子树内生效 */}
                <span
                  data-theme={skin.id}
                  className="flex h-20 items-stretch gap-1.5 overflow-hidden rounded-lg border p-2"
                  style={{
                    background: "var(--c-bg)",
                    borderColor: "var(--c-border)",
                  }}
                >
                  <span
                    className="flex w-8 shrink-0 flex-col gap-1 rounded-md p-1"
                    style={{ background: "var(--c-surface-2)" }}
                  >
                    <span
                      className="h-1 w-full rounded-full"
                      style={{ background: "var(--c-text-muted)" }}
                    />
                    <span
                      className="h-1 w-3/4 rounded-full"
                      style={{ background: "var(--c-text-muted)" }}
                    />
                  </span>
                  <span
                    className="flex min-w-0 flex-1 flex-col justify-between rounded-md p-1.5"
                    style={{ background: "var(--c-surface)" }}
                  >
                    <span
                      className="h-1.5 w-12 rounded-full"
                      style={{ background: "var(--c-accent)" }}
                    />
                    <span
                      className="h-1.5 w-8 rounded-full"
                      style={{ background: "var(--c-text-secondary)" }}
                    />
                  </span>
                </span>

                <span className="mt-2.5 flex items-center justify-between gap-2">
                  <span className="ui-type-body font-medium text-text">
                    {textKeys ? t(textKeys.name) : skin.displayName}
                  </span>
                  {active && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-accent" />
                  )}
                </span>
                <span className="mt-0.5 block ui-type-note text-text-muted">
                  {textKeys ? t(textKeys.description) : skin.description}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </SettingsCard>
  );
}

/** 主进程枚举系统字体的结果；null 表示仍在读取 */
function useSystemFonts(): {
  fonts: string[] | null;
  failed: boolean;
} {
  const [fonts, setFonts] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void ipc
      .listSystemFonts()
      .then((list) => {
        if (cancelled) return;
        setFonts(list);
        // 枚举失败返回空数组：界面回退到内置预设，并如实说明原因
        setFailed(list.length === 0);
      })
      .catch(() => {
        if (cancelled) return;
        setFonts([]);
        setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { fonts, failed };
}

function FontCard() {
  const t = useT();
  const { fontFamily, setFontFamily } = useTheme();
  const { fonts, failed } = useSystemFonts();

  const options = useMemo<ComboboxOption[]>(() => {
    // 内置选项：无法用单个系统字族名表达，始终排在系统字体之前
    const list: ComboboxOption[] = [
      { value: "", label: t("settings.appearance.font.systemDefault") },
      { value: "mono", label: t("settings.appearance.font.systemMono") },
    ];

    if (fonts && fonts.length > 0) {
      for (const family of fonts) {
        list.push({ value: family, label: family });
      }
    } else if (fonts) {
      // 枚举失败 / 平台不支持：退回内置预设，至少还能换字体
      for (const preset of FONT_PRESETS) {
        if (preset.id === "system" || preset.id === "mono") continue;
        list.push({ value: preset.id, label: t(preset.labelKey) });
      }
    }

    // 老版本保存的预设 id（如「微软雅黑」）不在系统字族里：
    // 补一个当前项，避免下拉框显示空白
    if (fontFamily && !list.some((option) => option.value === fontFamily)) {
      const legacy = FONT_PRESETS.find((preset) => preset.id === fontFamily);
      list.push({
        value: fontFamily,
        label: legacy ? t(legacy.labelKey) : fontFamily,
      });
    }

    return list;
  }, [fonts, fontFamily, t]);

  const hint =
    fonts === null
      ? t("settings.appearance.font.loading")
      : failed
        ? t("settings.appearance.font.failed")
        : t("settings.appearance.font.count", { count: fonts.length });

  return (
    <SettingsCard
      title={t("settings.appearance.font.title")}
      description={t("settings.appearance.font.description")}
    >
      <SettingsRow label={t("settings.appearance.font.label")} hint={hint}>
        <Combobox
          value={fontFamily}
          onChange={setFontFamily}
          options={options}
          freeText={false}
          placeholder={t("settings.appearance.font.systemDefault")}
          aria-label={t("settings.appearance.font.label")}
          className="w-56"
          minMenuWidth={240}
          // 每个候选名用自身字体渲染，打开下拉就能看出字形差异
          optionStyle={(option) => ({ fontFamily: fontFamilyCss(option.value) })}
          inputStyle={{ fontFamily: fontFamilyCss(fontFamily) }}
        />
      </SettingsRow>
      <div className="px-4 py-3">
        <p className="ui-type-note text-text-muted">{t("settings.appearance.font.preview")}</p>
        <p
          className="mt-1 truncate ui-type-body text-text"
          style={{ fontFamily: fontFamilyCss(fontFamily) }}
        >
          {t("settings.appearance.font.sample")}
        </p>
      </div>
    </SettingsCard>
  );
}

function FontSizeCard() {
  const t = useT();
  const { fontSize, chatFontSize, setFontSize, setChatFontSize } = useTheme();

  return (
    <SettingsCard
      title={t("settings.appearance.fontSize.title")}
      description={t("settings.appearance.fontSize.description")}
    >
      <SettingsRow label={t("settings.appearance.fontSize.global")} hint={t("settings.appearance.fontSize.globalHint")}>
        <div className="flex flex-wrap justify-end gap-1.5">
          {FONT_SIZE_OPTIONS.map((size) => (
            <OptionButton
              key={size}
              active={fontSize === size}
              onClick={() => setFontSize(size)}
            >
              {size}px
            </OptionButton>
          ))}
        </div>
      </SettingsRow>
      <SettingsRow label={t("settings.appearance.fontSize.chat")} hint={t("settings.appearance.fontSize.chatHint")}>
        <div className="flex flex-wrap justify-end gap-1.5">
          {FONT_SIZE_OPTIONS.map((size) => (
            <OptionButton
              key={size}
              active={chatFontSize === size}
              onClick={() => setChatFontSize(size)}
            >
              {size}px
            </OptionButton>
          ))}
        </div>
      </SettingsRow>
    </SettingsCard>
  );
}

export function AppearancePanel() {
  const t = useT();
  return (
    <SettingsPage title={t("settings.appearance.title")} description={t("settings.appearance.description")}>
      <ThemeCard />
      <FontCard />
      <FontSizeCard />
    </SettingsPage>
  );
}
