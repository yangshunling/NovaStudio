/**
 * 弹层关闭按钮
 *
 * ModalHeader与 DrawerCloseButton 共用同一实现：尺寸、hover、Tooltip 与
 * 无障碍名称只写一份，避免两处各写一套后漂移。
 */

import { X } from "lucide-react";
import { useT } from "../../i18n";
import { IconButton } from "./IconButton";

export function CloseButton({
  onClose,
  className = "",
}: {
  onClose: () => void;
  className?: string;
}) {
  const t = useT();
  return (
    <IconButton
      icon={<X className="h-4 w-4" />}
      label={t("shell.action.close")}
      size="sm"
      tone="muted"
      onClick={onClose}
      className={className}
    />
  );
}
