import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isTopModal,
  isTopOverlay,
  popOverlay,
  pushOverlay,
  pushPopup,
} from "../src/renderer/components/ui/overlayStack.ts";

/**
 * 浮层栈纯模块测试：不依赖 DOM / window。
 * 模块级栈在所有用例间共享，因此每个用例都在 finally 中弹出入栈的 token。
 */
test("pushOverlay / popOverlay 维护最顶层状态", () => {
  const a = {};
  try {
    assert.equal(isTopOverlay(a), false);
    pushOverlay(a);
    assert.equal(isTopOverlay(a), true);
    assert.equal(isTopModal(a), true);

    // 弹出未知 token 静默忽略
    popOverlay({});
    assert.equal(isTopOverlay(a), true);

    popOverlay(a);
    assert.equal(isTopOverlay(a), false);
    assert.equal(isTopModal(a), false);
  } finally {
    popOverlay(a);
  }
});

test("多个 modal 后挂载者位于顶层，弹出中间层不影响顶层", () => {
  const first = {};
  const middle = {};
  try {
    pushOverlay(first);
    pushOverlay(middle);
    assert.equal(isTopOverlay(middle), true);
    assert.equal(isTopOverlay(first), false);
    assert.equal(isTopModal(middle), true);
    assert.equal(isTopModal(first), false);

    popOverlay(first);
    assert.equal(isTopOverlay(middle), true);
    assert.equal(isTopModal(middle), true);
  } finally {
    popOverlay(first);
    popOverlay(middle);
  }
});

test("popup 位于 modal 之上时抢占 Esc，但不抢占 modal 的焦点陷阱归属", () => {
  const modal = {};
  const popup = {};
  try {
    pushOverlay(modal);
    pushPopup(popup);

    assert.equal(isTopOverlay(popup), true);
    assert.equal(isTopOverlay(modal), false);
    assert.equal(isTopModal(modal), true);
    assert.equal(isTopModal(popup), false);

    popOverlay(popup);
    assert.equal(isTopOverlay(modal), true);
    assert.equal(isTopModal(modal), true);
  } finally {
    popOverlay(modal);
    popOverlay(popup);
  }
});

test("栈中只有 popup 时不存在顶层 modal", () => {
  const popup = {};
  try {
    pushPopup(popup);
    assert.equal(isTopOverlay(popup), true);
    assert.equal(isTopModal(popup), false);

    popOverlay(popup);
    assert.equal(isTopModal(popup), false);
  } finally {
    popOverlay(popup);
  }
});
