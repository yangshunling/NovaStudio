/**
 * 「首次为 true 后保持 true」
 *
 * 用于懒加载页面 / 弹窗的常驻挂载：第一次打开时才加载 chunk，
 * 之后切走只隐藏，保留画布草稿、标签与滚动位置等局部状态。
 */
import { useEffect, useState } from "react";

export function useEverOpened(open: boolean): boolean {
  const [everOpened, setEverOpened] = useState(open);

  useEffect(() => {
    if (open) setEverOpened(true);
  }, [open]);

  return everOpened;
}
