/**
 * Nova · 青金（nova-lapis）
 *
 * 青金石意象：深蓝近黑的底，金色矿脉作强调，冷青蓝承担结构。
 */

import "./tokens.css";
import type { SkinVariant } from "@shared/contracts/skin";

export const variant: SkinVariant = {
  id: "nova-lapis",
  displayName: "Nova · 青金",
  description: "青金石深蓝、金色矿脉、冷青结构",
  appearance: "dark",
  codeTheme: "github-dark",
  // 排序最靠前 = 默认皮肤
  order: 1,
};
