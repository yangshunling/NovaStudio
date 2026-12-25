/**
 * 数字员工头像
 *
 * 有头像时展示图片；未设置时用名称首字 + 分区色兜底（按名称稳定取色，
 * 与群宫格一致），避免列表里出现破图或灰底单调。
 * 头像以 data URL 存在 SQLite 中（上传时已裁剪为 256×256）。
 *
 * 外描边用 ring 而非 border：border-box 下 border 会吃掉 2px 内容区，
 * 与同尺寸的通用助手图片并排时会明显小一圈。ring 不占布局尺寸。
 *
 * 尺寸由 --avatar-size 驱动：外框宽高取该变量；首字跟随全局字号，兜底图标按
 * 0.4 比例用 calc 派生，避免在组件里维护多套图标尺寸。
 */

import type { CSSProperties } from "react";
import { Bot } from "lucide-react";
import type { DigitalEmployeeDraft } from "@shared/types";
import { useT } from "../../i18n";
import { avatarInitialTone } from "../../lib/avatar-tone";
import { cn } from "../../lib/cn";

export function EmployeeAvatar({
  employee,
  size = 56,
  className = "",
}: {
  employee: Pick<DigitalEmployeeDraft, "name" | "avatar">;
  size?: number;
  className?: string;
}) {
  const t = useT();
  const initial = employee.name.trim().slice(0, 1).toUpperCase();
  const sizeVar = `var(--avatar-size, ${size}px)`;
  const tone = initial ? avatarInitialTone(employee.name) : "";

  return (
    <span
      style={
        {
          "--avatar-size": `${size}px`,
          width: sizeVar,
          height: sizeVar,
        } as CSSProperties
      }
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-lg ring-1 ring-border ui-type-body leading-none",
        employee.avatar
          ? "bg-surface-2"
          : initial
            ? tone
            : "bg-surface-2 text-text-secondary",
        className,
      )}
    >
      {employee.avatar ? (
        <img
          src={employee.avatar}
          alt={employee.name || t("assets.bind.avatarAlt")}
          className="h-full w-full object-cover"
          draggable={false}
        />
      ) : initial ? (
        <span aria-hidden className="font-semibold">
          {initial}
        </span>
      ) : (
        <Bot
          aria-hidden
          className="text-text-muted"
          style={{
            width: `calc(${sizeVar} * 0.4)`,
            height: `calc(${sizeVar} * 0.4)`,
          }}
        />
      )}
    </span>
  );
}
