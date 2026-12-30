/**
 * Nova · 曜石黑（nova-obsidian-dark）
 *
 * 复刻 Obsidian Prism 的 Obsidian Dark 皮肤：
 * 中性石墨黑、烟熏哑光表面、钴蓝强调色。
 * 与其它皮肤完全独立：只依赖 _base.css 的形状默认值，
 * 调色、材质与语义色全部在本目录内自洽，不改任何宿主代码。
 */

import "./tokens.css";
import type { SkinVariant } from "@shared/contracts/skin";

export const variant: SkinVariant = {
  id: "nova-obsidian-dark",
  displayName: "Nova · 曜石黑",
  description: "中性石墨黑、烟熏表面、钴蓝强调（Obsidian Dark 复刻）",
  appearance: "dark",
  codeTheme: "github-dark",
  order: 5,
};
