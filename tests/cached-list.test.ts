import assert from "node:assert/strict";
import { test } from "node:test";
import { createCachedList } from "../src/main/utils/cached-list.ts";

test("TTL 内复用同一次加载", async () => {
  let calls = 0;
  const cache = createCachedList(1000, async () => {
    calls += 1;
    return calls;
  });

  assert.equal(await cache.get(), 1);
  assert.equal(await cache.get(), 1);
  assert.equal(calls, 1);
});

test("invalidate 后重新加载", async () => {
  let calls = 0;
  const cache = createCachedList(1000, async () => (calls += 1));

  await cache.get();
  cache.invalidate();
  assert.equal(await cache.get(), 2);
  assert.equal(calls, 2);
});

test("加载失败不进缓存，下一次会重试", async () => {
  let calls = 0;
  const cache = createCachedList(1000, async () => {
    calls += 1;
    if (calls === 1) throw new Error("boom");
    return "ok";
  });

  await assert.rejects(cache.get(), /boom/);
  assert.equal(await cache.get(), "ok");
  assert.equal(calls, 2);
});

test("并发调用共享同一个 Promise", async () => {
  let calls = 0;
  const cache = createCachedList(1000, async () => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return "value";
  });

  const [a, b] = await Promise.all([cache.get(), cache.get()]);
  assert.equal(a, "value");
  assert.equal(b, "value");
  assert.equal(calls, 1);
});
