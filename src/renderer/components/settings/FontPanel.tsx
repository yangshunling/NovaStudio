/**
 * 字体设置：界面字体与文字大小
 */

import { useEffect, useMemo, useState } from "react";
import { useTheme } from "../../hooks/useTheme";
import { FONT_PRESETS, fontFamilyCss } from "../../skins/typography";
import { ipc } from "../../lib/ipc";
import { Combobox, type ComboboxOption } from "../ui/Combobox";
import { OptionChips } from "../ui/OptionChips";
import { useT } from "../../i18n";
import { SettingsCard, SettingsPage, SettingsRow } from "./SettingsLayout";

const FONT_SIZE_OPTIONS = [12, 13, 14, 15, 16] as const;
/** 字体选择器宽度：容下较长字族名 */
const FONT_SELECT_WIDTH_CLASS = "w-56";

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
    <SettingsCard>
      <SettingsRow label={t("settings.appearance.font.label")} hint={hint}>
        <Combobox
          value={fontFamily}
          onChange={setFontFamily}
          options={options}
          freeText={false}
          placeholder={t("settings.appearance.font.systemDefault")}
          aria-label={t("settings.appearance.font.label")}
          className={FONT_SELECT_WIDTH_CLASS}
          minMenuWidth={240}
          // 每个候选名用自身字体渲染，打开下拉就能看出字形差异
          optionStyle={(option) => ({ fontFamily: fontFamilyCss(option.value) })}
          inputStyle={{ fontFamily: fontFamilyCss(fontFamily) }}
        />
      </SettingsRow>
      <div className="px-4 py-3">
        <p className="ui-type-note text-text-muted">
          {t("settings.appearance.font.preview")}
        </p>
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
      <SettingsRow
        label={t("settings.appearance.fontSize.global")}
        hint={t("settings.appearance.fontSize.globalHint")}
      >
        <OptionChips
          mode="single"
          variant="pill"
          selected={fontSize}
          items={FONT_SIZE_OPTIONS.map((size) => ({
            id: size,
            label: `${size}px`,
          }))}
          onSelect={(value) => setFontSize(value as number)}
          className="justify-end"
        />
      </SettingsRow>
      <SettingsRow
        label={t("settings.appearance.fontSize.chat")}
        hint={t("settings.appearance.fontSize.chatHint")}
      >
        <OptionChips
          mode="single"
          variant="pill"
          selected={chatFontSize}
          items={FONT_SIZE_OPTIONS.map((size) => ({
            id: size,
            label: `${size}px`,
          }))}
          onSelect={(value) => setChatFontSize(value as number)}
          className="justify-end"
        />
      </SettingsRow>
    </SettingsCard>
  );
}

export function FontPanel() {
  const t = useT();
  return (
    <SettingsPage
      title={t("settings.appearance.font.title")}
      description={t("settings.appearance.font.description")}
    >
      <FontCard />
      <FontSizeCard />
    </SettingsPage>
  );
}
