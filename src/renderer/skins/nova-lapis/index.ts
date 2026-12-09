/**
 * Nova · 青金（nova-lapis）
 *
 * 青金石意象：深蓝近黑的底，冷青蓝作结构，金色矿脉落在用户输入上。
 */

import "./tokens.css";
import type { SkinVariant } from "@shared/contracts/skin";

export const variant: SkinVariant = {
  id: "nova-lapis",
  displayName: "Nova · 青金",
  description: "青金深蓝、电光青、琥珀矿脉",
  appearance: "dark",
  codeTheme: "github-dark",
  // 排序最靠前 = 默认皮肤
  order: 1,
};
