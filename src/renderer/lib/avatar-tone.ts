/**
 * 首字头像配色
 *
 * 未上传头像的数字员工 / 群成员用名称首字兜底。按名称稳定分配到分区色，
 * 让兜底头像也带有色彩，且同一成员在员工列表、群宫格、聊天消息里颜色一致。
 * 使用分区色 token（hue-*），换肤后自动跟随皮肤色板。
 */

/** 首字头像底色（分区色 20% 透明底）与文字色组合 */
const INITIAL_TONES = [
  "bg-hue-teal/20 text-hue-teal",
  "bg-hue-amber/20 text-hue-amber",
  "bg-hue-rose/20 text-hue-rose",
  "bg-hue-moss/20 text-hue-moss",
  "bg-hue-sky/20 text-hue-sky",
] as const;

/** 按名称取稳定配色；同一名称在任何位置都得到同一种颜色 */
export function avatarInitialTone(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return INITIAL_TONES[Math.abs(hash) % INITIAL_TONES.length];
}
