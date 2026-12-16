/**
 * 浮层栈 — 保证 Esc 只关闭最顶层
 *
 * Modal / Drawer 与下拉菜单（Select / Combobox / 右键菜单）都监听 document
 * 的 keydown。若同时打开两层（例如抽屉里弹出确认框，或弹窗里展开下拉），
 * 多层都会收到 Esc，结果一次按键关掉多个浮层。这里用模块级栈记录打开顺序，
 * 只有栈顶浮层响应 Esc。
 *
 * 区分两类浮层：
 * - modal：Modal / Drawer，参与 Esc 与焦点陷阱（Tab 循环）；
 * - popup：下拉 / 菜单 / 气泡，只参与 Esc。
 * 下拉展开时焦点陷阱仍归属其所在的 Modal（Tab 不应跑到遮罩后的页面）。
 */

interface Layer {
  token: object;
  kind: "modal" | "popup";
}

const stack: Layer[] = [];

/** Modal / Drawer 挂载时入栈（后挂载 = 更靠上） */
export function pushOverlay(token: object): void {
  stack.push({ token, kind: "modal" });
}

/** 下拉 / 菜单展开时入栈 */
export function pushPopup(token: object): void {
  stack.push({ token, kind: "popup" });
}

/** 浮层卸载时出栈；找不到时静默忽略 */
export function popOverlay(token: object): void {
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    if (stack[i].token === token) {
      stack.splice(i, 1);
      return;
    }
  }
}

/** 当前浮层是否位于最顶层（Esc 用：下拉在最上面时，弹窗不应关闭） */
export function isTopOverlay(token: object): boolean {
  return stack[stack.length - 1]?.token === token;
}

/** 当前浮层是否是栈中最顶层的 modal（焦点陷阱用：下拉打开时仍锁在所属弹窗内） */
export function isTopModal(token: object): boolean {
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    if (stack[i].kind === "modal") return stack[i].token === token;
  }
  return false;
}
