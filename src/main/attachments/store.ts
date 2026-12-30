/**
 * 会话图片附件存储
 *
 * 图片只在落库时写盘，DB 里保存 `<sessionId>/att_<hash>.<ext>` 形式的 ref。
 * 目录放在会话运行时根下，删除会话时随 `removeSessionRuntime` 一并清理。
 *
 * ref 里带 sessionId 的目的是让渲染层无需知道「当前是哪条会话」就能拼出
 * `nova-attachment://` URL；读取时仍会校验两段格式，并用 realpath 确认
 * 文件没有逃出 attachments 目录。
 */

import { createHash, randomUUID } from "node:crypto";
import { access, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AgentEvent, ImagePayload } from "../../shared/types";
import { sessionRuntimeDir } from "../sessions/runtime";
import { isInsideReal } from "../utils/paths";
import { IMAGE_EXTENSION_BY_MIME, IMAGE_MIME_TYPES } from "../utils/mime";
import { t } from "../i18n";

const ATTACHMENT_DIR = "attachments";

/** `<sessionId>/att_<hash>.<ext>`；两段都只允许安全字符 */
const REF_PATTERN =
  /^([A-Za-z0-9_-]+)\/(att_[a-f0-9]{24,64}\.(?:png|jpg|jpeg|webp|gif|avif|bmp|svg))$/;

/** 兼容误传的 data URL；正常路径是纯 base64 */
function stripDataUrl(data: string): string {
  if (!data.startsWith("data:")) return data;
  const comma = data.indexOf(",");
  return comma >= 0 ? data.slice(comma + 1) : "";
}

/**
 * 把一张图片写入会话附件目录，返回可落库的 ref。
 * 内容哈希命名天然去重；同一张图重复发送不会重复占盘。
 */
async function saveImage(
  sessionId: string,
  image: { mediaType: string; data: string },
  createdRefs?: string[],
): Promise<string> {
  const ext = IMAGE_EXTENSION_BY_MIME[image.mediaType];
  if (!ext) {
    throw new Error(
      t("shell.main.attachments.unsupportedImageType", {
        mediaType: image.mediaType,
      }),
    );
  }

  const base64 = stripDataUrl(image.data);
  if (!base64) throw new Error(t("shell.main.attachments.emptyImage"));

  const hash = createHash("sha256")
    .update(base64, "utf8")
    .digest("hex")
    .slice(0, 32);
  const filename = `att_${hash}.${ext}`;
  const dir = join(sessionRuntimeDir(sessionId), ATTACHMENT_DIR);
  await mkdir(dir, { recursive: true });

  const file = join(dir, filename);
  // 内容寻址：先写临时文件再原子 rename，读者要么看不到文件，要么看到完整文件
  let alreadyExists = false;
  try {
    await access(file);
    alreadyExists = true;
  } catch {
    // 文件不存在：本次写入会新建它
  }
  const temp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, Buffer.from(base64, "base64"));
    await rename(temp, file);
  } catch (err) {
    await rm(temp, { force: true }).catch(() => {});
    try {
      // 并发写入同一 hash：目标已存在且内容一致，视为成功
      await access(file);
      alreadyExists = true;
    } catch {
      throw err;
    }
  }

  const ref = `${sessionId}/${filename}`;
  // 只记录本次真正新建的 ref：取消回滚时不能误删此前消息已引用的同哈希图片
  if (!alreadyExists) createdRefs?.push(ref);
  return ref;
}

/** ref → 磁盘文件与 MIME；非法 / 越界 / 不存在时返回 null */
export async function resolveImageRef(
  ref: string,
): Promise<{ file: string; mediaType: string } | null> {
  const match = REF_PATTERN.exec(ref);
  if (!match) return null;

  const [, sessionId, filename] = match;
  const dir = join(sessionRuntimeDir(sessionId), ATTACHMENT_DIR);
  const file = join(dir, filename);
  if (!(await isInsideReal(dir, file))) return null;

  try {
    await access(file);
  } catch {
    return null;
  }

  const ext = filename.split(".").pop() ?? "";
  return {
    file,
    mediaType: IMAGE_MIME_TYPES[ext] ?? "application/octet-stream",
  };
}

/**
 * 批量把事件里的图片转成 ref；单张失败时保留 base64，绝不丢消息。
 * createdRefs（可选）收集本次新建的 ref，供取消运行等回滚场景清理。
 */
export async function externalizeImageEvents(
  sessionId: string,
  events: AgentEvent[],
  createdRefs?: string[],
): Promise<AgentEvent[]> {
  const out: AgentEvent[] = [];

  for (const event of events) {
    if (event.type === "image") {
      if (!event.data) {
        out.push(event);
        continue;
      }
      try {
        const ref = await saveImage(
          sessionId,
          { mediaType: event.mediaType, data: event.data },
          createdRefs,
        );
        out.push({ type: "image", mediaType: event.mediaType, ref });
      } catch {
        out.push(event);
      }
      continue;
    }

    if (event.type === "tool_result" && event.images?.length) {
      const images = await Promise.all(
        event.images.map(async (item): Promise<ImagePayload> => {
          if (!item.data) return item;
          try {
            const ref = await saveImage(
              sessionId,
              { mediaType: item.mediaType, data: item.data },
              createdRefs,
            );
            return { mediaType: item.mediaType, ref };
          } catch {
            return item;
          }
        }),
      );
      out.push({ ...event, images });
      continue;
    }

    if (event.type === "subagent_event") {
      // 子代理内部的工具图片同样落盘，避免 base64 写进消息行
      const [inner] = await externalizeImageEvents(
        sessionId,
        [event.event],
        createdRefs,
      );
      out.push({ ...event, event: inner });
      continue;
    }

    out.push(event);
  }

  return out;
}

/**
 * 删除尚未被任何消息引用的附件文件（取消落库时的回滚）。
 * ref 格式非法或文件不存在时静默忽略。
 */
export async function removeImageRefs(
  refs: readonly string[],
): Promise<void> {
  await Promise.all(
    refs.map(async (ref) => {
      const match = REF_PATTERN.exec(ref);
      if (!match) return;
      const [, sessionId, filename] = match;
      const file = join(sessionRuntimeDir(sessionId), ATTACHMENT_DIR, filename);
      await rm(file, { force: true }).catch(() => {});
    }),
  );
}
