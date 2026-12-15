/**
 * 订阅主进程推送
 *
 * 收敛组件里重复的「useEffect 注册 ipc.on + 返回取消订阅」：
 *
 *   useIpcSubscription("triggers:updated", (trigger) => setTriggers(...));
 *
 * - handler 用 ref 保存，调用方无需 useCallback，effect 只按 channel 重跑；
 * - 需要顺手清理定时器时传第三个参数，卸载时在取消订阅之后执行。
 */

import { useEffect, useRef } from "react";
import type { IpcPushChannel, IpcPushMap } from "@shared/contracts/ipc";
import { subscribePush } from "../lib/ipc";

export function useIpcSubscription<C extends IpcPushChannel>(
  channel: C,
  handler: (payload: IpcPushMap[C]) => void,
  cleanup?: () => void,
): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  const cleanupRef = useRef(cleanup);
  cleanupRef.current = cleanup;

  useEffect(() => {
    const off = subscribePush(channel, (payload) =>
      handlerRef.current(payload),
    );
    return () => {
      off();
      cleanupRef.current?.();
    };
  }, [channel]);
}
