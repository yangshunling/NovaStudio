/**
 * 删除确认按钮
 *
 * 统一处理删除二次确认：点击垃圾桶 → 变确认勾（2.5s 超时自动复位）→ 点击执行。
 */

import { useState, useEffect, useRef } from "react";
import { Trash2, Check } from "lucide-react";
import { IconButton } from "./IconButton";
import { useT } from "../../i18n";

interface ConfirmDeleteButtonProps {
  onConfirm: () => void;
  /** 超时自动复位时间（毫秒），默认 2500 */
  timeoutMs?: number;
  title?: string;
  className?: string;
  iconSize?: number;
}

export function ConfirmDeleteButton({
  onConfirm,
  timeoutMs = 2500,
  title,
  className = "",
  iconSize = 16,
}: ConfirmDeleteButtonProps) {
  const t = useT();
  const rootRef = useRef<HTMLSpanElement>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), timeoutMs);
    // 确认态下点击按钮外部或按 Esc 取消；用捕获阶段避免被下层元素的
    // stopPropagation 吞掉，同时排除按钮自身（确认点击仍正常执行）。
    const onPointerDown = (event: PointerEvent) => {
      const root = rootRef.current;
      if (!root) return;
      const target = event.target;
      if (target instanceof Node && !root.contains(target)) {
        setConfirming(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConfirming(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [confirming, timeoutMs]);

  if (confirming) {
    return (
      <span ref={rootRef} className="inline-flex">
        <IconButton
          icon={<Check size={iconSize} />}
          label={t("shell.action.confirmDelete")}
          onClick={(e) => {
            e.stopPropagation();
            setConfirming(false);
            onConfirm();
          }}
          className={`text-error hover:bg-error-bg ${className}`.trim()}
        />
      </span>
    );
  }

  return (
    <span ref={rootRef} className="inline-flex">
      <IconButton
        icon={<Trash2 size={iconSize} />}
        label={title ?? t("common.delete")}
        tone="danger"
        onClick={(e) => {
          e.stopPropagation();
          setConfirming(true);
        }}
        className={className}
      />
    </span>
  );
}