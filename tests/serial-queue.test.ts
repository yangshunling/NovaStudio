import assert from "node:assert/strict";
import { test } from "node:test";
import { createSerialQueue } from "../src/main/utils/serial-queue.ts";

/** 等待 ms 毫秒，用来制造可观察的交错 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test("同一 key 上的任务按提交顺序串行执行", async () => {
  const enqueue = createSerialQueue<string>();
  const order: string[] = [];

  const first = enqueue("same", async () => {
    order.push("first-start");
    await delay(20);
    order.push("first-end");
    return 1;
  });
  const second = enqueue("same", async () => {
    order.push("second-start");
    return 2;
  });

  assert.deepEqual(await Promise.all([first, second]), [1, 2]);
  assert.deepEqual(order, ["first-start", "first-end", "second-start"]);
});

test("不同 key 的任务互不阻塞", async () => {
  const enqueue = createSerialQueue<string>();
  const order: string[] = [];

  const slow = enqueue("a", async () => {
    await delay(20);
    order.push("slow");
  });
  const fast = enqueue("b", async () => {
    order.push("fast");
  });

  await Promise.all([slow, fast]);
  assert.deepEqual(order, ["fast", "slow"]);
});

test("前一个任务失败不会阻断后续任务", async () => {
  const enqueue = createSerialQueue<string>();

  const failed = enqueue("same", async () => {
    throw new Error("boom");
  });
  const next = enqueue("same", async () => "ok");

  await assert.rejects(failed, /boom/);
  assert.equal(await next, "ok");
});
