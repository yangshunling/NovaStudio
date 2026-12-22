/**
 * 主题设置：皮肤与配色方案
 */

import { Check } from "lucide-react";
import { useTheme } from "../../hooks/useTheme";
import { skinTextKeys } from "../../skins/registry";
import { useT } from "../../i18n";
import { SettingsCard, SettingsPage } from "./SettingsLayout";

/**
 * 主题缩略预览：直接用皮肤自己的 token（data-theme 让变量在子树内生效），
 * 所有色块通过工具类绑定 token，尺寸用固定档位。
 */
function SkinPreview({ skinId }: { skinId: string }) {
  return (
    <span
      data-theme={skinId}
      aria-hidden
      className="flex h-20 items-stretch gap-1.5 overflow-hidden rounded-lg border border-border bg-bg p-2"
    >
      <span className="flex w-8 shrink-0 flex-col gap-1 rounded-md bg-surface-2 p-1">
        <span className="h-1 w-full rounded-full bg-text-muted" />
        <span className="h-1 w-3/4 rounded-full bg-text-muted" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-between rounded-md bg-surface p-1.5">
        <span className="h-1.5 w-12 rounded-full bg-accent" />
        <span className="h-1.5 w-8 rounded-full bg-text-secondary" />
      </span>
    </span>
  );
}

function ThemeCard() {
  const t = useT();
  const { currentTheme, setTheme, skins } = useTheme();

  return (
    <SettingsCard>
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
                className={`ui-press rounded-xl border p-3 text-left transition-colors ${
                  active
                    ? "border-accent bg-accent-soft"
                    : "border-border hover:border-border-strong hover:bg-surface-hover"
                }`}
              >
                <SkinPreview skinId={skin.id} />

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

export function ThemePanel() {
  const t = useT();
  return (
    <SettingsPage
      title={t("settings.appearance.theme.title")}
      description={t("settings.appearance.theme.description")}
    >
      <ThemeCard />
    </SettingsPage>
  );
}
