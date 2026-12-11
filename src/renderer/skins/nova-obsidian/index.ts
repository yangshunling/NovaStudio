/**
 * Nova · 曜石（nova-obsidian）
 *
 * 纯黑 OLED、零色偏石墨、蓝色强调色。
 * 与其它皮肤完全独立：只依赖 _base.css 的形状默认值，
 * 调色、材质与语义色全部在本目录内自洽，不改任何宿主代码。
 */

import "./tokens.css";
import type { SkinVariant } from "@shared/contracts/skin";

export const variant: SkinVariant = {
  id: "nova-obsidian",
  displayName: "Nova · 曜石",
  description: "纯黑 OLED、零色偏石墨、蓝色",
  appearance: "dark",
  codeTheme: "github-dark",
  // 排序最靠前 = 默认皮肤
  order: 1,
};
