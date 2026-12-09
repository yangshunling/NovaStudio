/**
 * Nova · 亚麻（nova-linen）
 *
 * 暖灰亚麻纸面、藏青强调色、低饱和商务配色。
 * 与其它皮肤完全独立：只依赖 _base.css 的形状默认值，
 * 调色 / 材质 / 语义色全部在本目录内自洽。
 */

import "./tokens.css";
import type { SkinVariant } from "@shared/contracts/skin";

export const variant: SkinVariant = {
  id: "nova-linen",
  displayName: "Nova · 亚麻",
  description: "暖灰亚麻、藏青、低饱和商务",
  appearance: "light",
  codeTheme: "github-light",
  order: 4,
};
