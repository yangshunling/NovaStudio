/**
 * 错误信息转换（主进程与渲染进程共用）
 *
 * 统一「Error 取 message，其余值取 String()」的语义，并剥掉 Electron IPC
 * 额外包上去的前缀（「Error invoking remote method 'xxx': Error: 真正的原因」），
 * 让所有调用方拿到同一条面向用户的干净文案。
 */

function stripIpcWrapper(message: string): string {
  return message
    .replace(/^Error invoking remote method '[^']*':\s*/, "")
    .replace(/^Error:\s*/, "");
}

export function errorMessage(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : (() => {
          try {
            return String(err);
          } catch {
            return "";
          }
        })();
  return raw ? stripIpcWrapper(raw) : "";
}
