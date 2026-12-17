/**
 * 数字员工资产绑定列表的共用小件
 */

import { Plus, Trash2, type LucideIcon } from "lucide-react";
import { Button } from "../ui/Button";
import { EmptyBlock } from "../ui/EmptyState";
import { Tooltip } from "../ui/Tooltip";
import { useT } from "../../i18n";

/**
 * 绑定动作：未绑定显示「添加」，已绑定显示「移除」。
 * 列表内联操作，避免「先点添加、再进弹窗选择」的二次跳转。
 */
export function BindAction({
  bound,
  onAdd,
  onRemove,
}: {
  bound: boolean;
  onAdd: () => void;
  onRemove: () => void;
}) {
  const t = useT();
  if (!bound) {
    return (
      <Button
        variant="primary"
        size="xs"
        icon={<Plus className="h-3 w-3" />}
        onClick={onAdd}
      >
        {t("assets.bind.add")}
      </Button>
    );
  }

  return (
    <Tooltip content={t("assets.bind.removeFromEmployee")}>
      <Button
        variant="dangerSoft"
        size="xs"
        icon={<Trash2 className="h-3 w-3" />}
        onClick={onRemove}
      >
        {t("assets.bind.remove")}
      </Button>
    </Tooltip>
  );
}

export function EmptyTab({
  icon: Icon,
  text,
  hint,
}: {
  icon: LucideIcon;
  text: string;
  hint?: string;
}) {
  return <EmptyBlock icon={<Icon />} title={text} description={hint} />;
}
