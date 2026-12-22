/**
 * 复制到剪贴板 + 统一反馈
 *
 * 底层读写由 lib/clipboard 负责；这里收敛上层重复的「复制 → toast 提示 /
 * 按钮已复制态定时复位」逻辑，调用方只关心复制的文本和提示文案。
 *
 *   const { copied, copy } = useCopyToClipboard();
 *   <button onClick={() => void copy(text, { successMessage: t("...copied") })} />
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { copyText } from "../lib/clipboard";
import { toast } from "../stores/toast";

interface CopyFeedback {
  /** 复制成功提示；不传则不弹 toast */
  successMessage?: string;
  /** 复制失败提示；不传则不弹 toast */
  errorMessage?: string;
  /**
   * 成功后把 copied 置为 true 并保持的时长（毫秒），用于按钮切换「已复制」图标/文案。
   * 不传或 <= 0 时不切换状态。
   */
  copiedMs?: number;
}

export function useCopyToClipboard() {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );

  const copy = useCallback(async (text: string, feedback: CopyFeedback = {}) => {
    const ok = await copyText(text);
    if (!ok) {
      if (feedback.errorMessage) toast.error(feedback.errorMessage);
      return false;
    }
    if (feedback.successMessage) toast.success(feedback.successMessage);
    if (feedback.copiedMs && feedback.copiedMs > 0) {
      setCopied(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(
        () => setCopied(false),
        feedback.copiedMs,
      );
    }
    return true;
  }, []);

  return { copied, copy };
}
