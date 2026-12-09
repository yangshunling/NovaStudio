/**
 * 外观设置：主题、字体与界面字号
 */

import { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { useTheme } from "../../hooks/useTheme";
import { FONT_PRESETS, fontFamilyCss } from "../../skins/typography";
import { ipc } from "../../lib/ipc";
import { Combobox, type ComboboxOption } from "../ui/Combobox";
import {
  OptionButton,
  SettingsCard,
  SettingsPage,
  SettingsRow,
} from "./SettingsLayout";

const FONT_SIZE_OPTIONS = [12, 13, 14, 15, 16] as const;

function ThemeCard() {
  const { currentTheme, setTheme, skins } = useTheme();

  return (
    <SettingsCard
      title="主题"
      description="昼间适合明亮环境，夜间降低整体亮度；修改后立即应用到所有窗口。"
    >
      <div className="p-4">
        <div className="grid grid-cols-2 gap-3">
          {skins.map((skin) => {
            const active = skin.id === currentTheme;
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
                    {skin.displayName}
                  </span>
                  {active && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-accent" />
                  )}
                </span>
                <span className="mt-0.5 block ui-type-note text-text-muted">
                  {skin.description}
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
  const { fontFamily, setFontFamily } = useTheme();
  const { fonts, failed } = useSystemFonts();

  const options = useMemo<ComboboxOption[]>(() => {
    // 内置选项：无法用单个系统字族名表达，始终排在系统字体之前
    const list: ComboboxOption[] = [
      { value: "", label: "系统默认" },
      { value: "mono", label: "系统等宽" },
    ];

    if (fonts && fonts.length > 0) {
      for (const family of fonts) {
        list.push({ value: family, label: family });
      }
    } else if (fonts) {
      // 枚举失败 / 平台不支持：退回内置预设，至少还能换字体
      for (const preset of FONT_PRESETS) {
        if (preset.id === "system" || preset.id === "mono") continue;
        list.push({ value: preset.id, label: preset.label });
      }
    }

    // 老版本保存的预设 id（如「微软雅黑」）不在系统字族里：
    // 补一个当前项，避免下拉框显示空白
    if (fontFamily && !list.some((option) => option.value === fontFamily)) {
      const legacy = FONT_PRESETS.find((preset) => preset.id === fontFamily);
      list.push({ value: fontFamily, label: legacy?.label ?? fontFamily });
    }

    return list;
  }, [fonts, fontFamily]);

  const hint =
    fonts === null
      ? "正在读取系统字体…"
      : failed
        ? "未能读取系统字体，已回退内置选项"
        : `共 ${fonts.length} 款系统字体，输入名称可筛选`;

  return (
    <SettingsCard
      title="字体"
      description="使用系统已安装的字体，缺失时自动回退；代码、路径与终端仍使用系统等宽字体。"
    >
      <SettingsRow label="界面字体" hint={hint}>
        <Combobox
          value={fontFamily}
          onChange={setFontFamily}
          options={options}
          freeText={false}
          placeholder="系统默认"
          aria-label="界面字体"
          className="w-56"
          minMenuWidth={240}
          // 每个候选名用自身字体渲染，打开下拉就能看出字形差异
          optionStyle={(option) => ({ fontFamily: fontFamilyCss(option.value) })}
          inputStyle={{ fontFamily: fontFamilyCss(fontFamily) }}
        />
      </SettingsRow>
      <div className="px-4 py-3">
        <p className="ui-type-note text-text-muted">预览</p>
        <p
          className="mt-1 truncate ui-type-body text-text"
          style={{ fontFamily: fontFamilyCss(fontFamily) }}
        >
          Aa 汉字 123 · 今天的界面就用这款字体
        </p>
      </div>
    </SettingsCard>
  );
}

function FontSizeCard() {
  const {
    fontSize,
    chatFontSize,
    terminalFontSize,
    setFontSize,
    setChatFontSize,
    setTerminalFontSize,
  } = useTheme();

  // 旧版本终端字号可达 20：已保存的值保留在列表里，避免没有任何选中项
  const terminalSizeOptions = (FONT_SIZE_OPTIONS as readonly number[]).includes(
    terminalFontSize,
  )
    ? FONT_SIZE_OPTIONS
    : [...FONT_SIZE_OPTIONS, terminalFontSize].sort((a, b) => a - b);

  return (
    <SettingsCard
      title="文字大小"
      description="全局字号是整套界面的缩放基准，文件预览与工作区文件跟随全局字号。"
    >
      <SettingsRow label="全局" hint="界面整体缩放基准">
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
      <SettingsRow label="聊天记录" hint="只影响聊天记录区域">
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
      <SettingsRow label="终端" hint="终端固定使用系统等宽字体，字号独立于界面">
        <div className="flex flex-wrap justify-end gap-1.5">
          {terminalSizeOptions.map((size) => (
            <OptionButton
              key={size}
              active={terminalFontSize === size}
              onClick={() => setTerminalFontSize(size)}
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
  return (
    <SettingsPage title="外观" description="主题、字体与文字大小。">
      <ThemeCard />
      <FontCard />
      <FontSizeCard />
    </SettingsPage>
  );
}
