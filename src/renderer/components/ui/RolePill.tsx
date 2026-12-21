/**
 * 岗位标签
 *
 * 在通用 Pill 基础上统一使用主题色（描边 + 浅底 + 同色文字），
 * 用于群聊消息、成员列表、@ 选择器等处的岗位展示。
 */

import { Pill } from "./Pill";

/** 与设计系统 accent badge 一致：主题色描边 + 浅底 + 同色文字 */
const ROLE_PILL_CLASS = "border-accent/30 bg-accent/10 text-accent";

export function RolePill({
  role,
  maxWidth,
  className,
}: {
  role: string;
  maxWidth?: string;
  className?: string;
}) {
  return (
    <Pill
      toneClassName={ROLE_PILL_CLASS}
      maxWidth={maxWidth}
      className={`rounded-sm! ${className ?? ""}`.trim()}
    >
      {role}
    </Pill>
  );
}
