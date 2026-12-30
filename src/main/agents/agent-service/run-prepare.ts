import { randomUUID } from "crypto";
import type { AgentEvent, Message, Session } from "../../../shared/types";
import {
  externalizeImageEvents,
  removeImageRefs,
} from "../../attachments/store";
import {
  hasSessionMessages,
  importSessionMessages,
  isSessionHistoryComplete,
  recountSessionMessages,
  saveSessionMessage,
} from "../../db/repositories/sessions";
import type { AgentServiceContext } from "./context";
import { readHistoryCached } from "./history";
import type { RunParams } from "./types";

export type PrepareRunResult =
  | { kind: "canceled" }
  | { kind: "prepared"; userMessageId: string; userMessagePersisted: boolean };

/**
 * 运行前准备：升级兼容的历史导入、取消检查、用户消息落库。
 */
export async function prepareRunMessages(
  context: AgentServiceContext,
  params: RunParams,
  session: Session,
  gate: { canceled: boolean },
): Promise<PrepareRunResult> {
  const { ctx } = context;
  const { sessionId, prompt, images } = params;

  /*
   * 升级兼容：旧会话的历史只存在于 CLI 侧，本地 messages 表是空的。
   * 如果直接开始写新消息，后续 getSessionWithHistory 只会返回新消息，
   * 旧对话在界面上会“消失”。因此在第一次运行前把 CLI 历史导入本地。
   */
  if (
    !hasSessionMessages(ctx, sessionId) &&
    !isSessionHistoryComplete(ctx, sessionId) &&
    session.agentSessionId
  ) {
    const history = await readHistoryCached(context, session);
    if (history.length > 0) {
      // CLI 回放里可能带 base64 图片：导入前同样转成附件 ref
      const persisted = await Promise.all(
        history.map(async (message) => ({
          ...message,
          content: await externalizeImageEvents(sessionId, message.content),
        })),
      );
      importSessionMessages(ctx, sessionId, persisted);
      recountSessionMessages(ctx, sessionId);
    }
  }

  /*
   * 历史导入期间用户可能点了停止（abort 会置 gate.canceled），
   * 宿主也可能通过 shouldCancel 告知取消。此时尚未落用户消息，
   * 取消是干净的无副作用退出。
   */
  if (gate.canceled || params.shouldCancel?.()) {
    return { kind: "canceled" };
  }

  /*
   * 持久化用户消息：在运行前落库，确保即使运行失败也能看到原始指令。
   *
   * 落库内容与送入 CLI 的 prompt 分开：正文用 displayPrompt（缺省回退
   * 到 prompt），引用说明单独存成 reference 事件，界面渲染成块状引用，
   * 不再把「请读取…@path」这类长指令原样展示给用户。
   */
  const visiblePrompt =
    params.displayPrompt !== undefined ? params.displayPrompt : prompt;
  /*
   * 沿用渲染层的乐观消息 id：仅接受 trim 后非空且长度受限的值，
   * 避免空白 / 超长 id 进入数据库；其余情况回退随机生成。
   */
  const providedUserId =
    typeof params.userMessageId === "string"
      ? params.userMessageId.trim()
      : "";
  const userMsg: Message = {
    id:
      providedUserId && providedUserId.length <= 128
        ? providedUserId
        : randomUUID(),
    role: "user",
    content: [
      ...(params.displayReferences ?? []).map(
        (reference): AgentEvent => ({ type: "reference", ...reference }),
      ),
      ...(images ?? []).map(
        (image): AgentEvent => ({
          type: "image",
          mediaType: image.mediaType,
          data: image.data,
        }),
      ),
      ...(visiblePrompt
        ? [{ type: "text" as const, content: visiblePrompt }]
        : []),
    ],
    timestamp: Date.now(),
  };
  const userMessagePersisted = params.recordUserMessage !== false;
  /*
   * 图片落盘后再落库：DB 只保存 ref，避免把几 MB 的 base64 写进
   * messages 行、并在每次打开会话时重复经 IPC 搬运。
   * 单张落盘失败时保留 base64，消息完整性优先。
   * 重试轮次不重复落库用户消息，也不应再把附件写盘留下无引用文件。
   */
  const createdImageRefs: string[] = [];
  const persistedUserContent = userMessagePersisted
    ? await externalizeImageEvents(sessionId, userMsg.content, createdImageRefs)
    : userMsg.content;
  /*
   * 图片落盘同样有 await：期间到达的停止 / 退出请求必须在这里刹车，
   * 否则取消会丢失，进程仍会被拉起。尚未写用户消息，可干净返回；
   * 同时清理本次刚落盘、尚无消息引用的附件文件。
   */
  if (gate.canceled || params.shouldCancel?.()) {
    if (createdImageRefs.length > 0) {
      await removeImageRefs(createdImageRefs).catch(() => {});
    }
    return { kind: "canceled" };
  }
  if (userMessagePersisted) {
    saveSessionMessage(ctx, sessionId, {
      ...userMsg,
      content: persistedUserContent,
      ...(params.userMessageMeta ? { meta: params.userMessageMeta } : {}),
    });
    recountSessionMessages(ctx, sessionId);
  }
  const userMessageId = userMsg.id;
  if (userMessagePersisted) {
    params.onUserMessage?.(userMessageId);
  }
  return { kind: "prepared", userMessageId, userMessagePersisted };
}
