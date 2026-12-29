import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

/** 与 parse.test.ts 相同：esbuild 打包后导入真实源码（绕开无扩展名相对导入） */
const bundled = await build({
  entryPoints: [fileURLToPath(new URL("../src/main/agents/dsh/sessions.ts", import.meta.url))],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  logLevel: "silent",
});
const sessions = (await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`
)) as typeof import("../src/main/agents/dsh/sessions.ts");

test("encodeSegment：安全字符原样，特殊字符转 ~XXXX", () => {
  // 会话 id / 项目目录名实际使用的字符集保持不变
  assert.equal(
    sessions.encodeSegment("session-ef025681-14bc-46d0-8aa8-80be692564ba"),
    "session-ef025681-14bc-46d0-8aa8-80be692564ba",
  );
  // 分隔符必须被转义，不能穿透目录（'.' 本身是安全字符，仅整段为 . / .. 时整体转义）
  assert.equal(sessions.encodeSegment("../x"), "..~002Fx");
  assert.equal(sessions.encodeSegment("a\\b:c*"), "a~005Cb~003Ac~002A");
  // ~ 是转义前缀，自身也要转义
  assert.equal(sessions.encodeSegment("a~b"), "a~007Eb");
  // 整段是 . / .. 时整体转义
  assert.equal(sessions.encodeSegment("."), "~002E");
  assert.equal(sessions.encodeSegment(".."), "~002E~002E");
});

test("projectKey：分隔符折叠为 -，首部 - 去掉，外包 --...--", () => {
  // 与实测的 dsh 会话目录名一致：
  // C:\Users\hspcadmin\AppData\Local\Temp\dsh-probe
  //   → --C-Users-hspcadmin-AppData-Local-Temp-dsh-probe--
  assert.equal(
    sessions.projectKey("C:\\Users\\hspcadmin\\AppData\\Local\\Temp\\dsh-probe"),
    "--C-Users-hspcadmin-AppData-Local-Temp-dsh-probe--",
  );
  assert.equal(sessions.projectKey("D:\\Hundsun\\UCF\\cefnet-144"), "--D-Hundsun-UCF-cefnet-144--");
  assert.equal(sessions.projectKey("/repo/bar"), "--repo-bar--");
  // 盘符根：C:\ → 尾部仅一个 -；连续分隔符只折叠成一个 -
  assert.equal(sessions.projectKey("C:\\\\"), "--C---");
  // 含空格的路径按 ~XXXX 转义（空格 0x20）
  assert.equal(sessions.projectKey("/a b"), "--a~0020b--");
});
