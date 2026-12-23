/**
 * 对话队列协调器
 *
 * 管理「发送 → 排队 → done → 重试」状态机，并收敛会话级运行时状态
 * （作答员工快照、首条消息创建闸门、历史回放请求序号）。
 * 通过构造时注入 getState/setState 访问 zustand store，避免与 chat.ts 循环依赖。
 */

import { ipc } from "../../lib/ipc";
import { newId } from "../../lib/utils";
import { t } from "../../i18n";
import { NEW_SESSION_DRAFT_KEY } from "./constants";
import { useComposerDraftsStore } from "../composerDrafts";
import type { AgentInfo } from "@shared/contracts/agent";
import type {
  AgentEvent,
  DisplayReference,
  GroupAssignmentMeta,
  GroupHandoffMeta,
  GroupMemberSnapshot,
  InputImage,
  Message,
  Session,
} from "@shared/types";

/**
 * 暂存区里的一条消息。
 *
 * 运行中用户继续发送时不再被丢弃，而是按顺序排在这里；本轮结束后
 * 自动取出队首发送。中断（停止）后队列会暂停，由用户决定是否继续。
 */
export interface QueuedMessage {
  id: string;
  /** 实际发给 Agent 的完整提示词（可能含 @ 引用说明） */
  prompt: string;
  /** 随消息发送的图片；出队时与原消息一起发送 */
  images?: InputImage[];
  /** 暂存区里展示的正文：只放用户输入，引用说明另起行 */
  display: string;
  /** 引用标签：随消息一起落库，聊天里渲染成块 */
  references?: DisplayReference[];
  createdAt: number;
  /**
   * 入队时选定的 @ 目标列表，出队时按这个值发送（仅团队群聊使用）。
   * undefined = 自动路由；元素 null = 通用助手；string = 指定成员。
   * 普通会话恒为 undefined。
   */
  employeeIds?: Array<string | null>;
  /** 群聊直接指派时随用户消息展示的乐观指派结论 */
  groupAssignment?: GroupAssignmentMeta;
}

/** 空队列的稳定引用：selector 返回新数组会让 zustand 每帧都认为变了 */
export const EMPTY_QUEUE: readonly QueuedMessage[] = Object.freeze([]);

/** 协调器需要读写的 store 切片（与 ChatState 结构兼容） */
interface ChatQueueState {
  draftsBySession: Record<string, string>;
  messagesBySession: Record<string, Message[]>;
  streamingBySession: Record<string, boolean>;
  stoppingBySession: Record<string, boolean>;
  queuedBySession: Record<string, QueuedMessage[]>;
  sessions: Session[];
  agents: AgentInfo[];
  selectedAgentId: string;
  selectedPermissionMode: string;
  selectedModel: string | null;
  currentProjectId: string | null;
  currentSessionId: string | null;
  pendingFirstMessage: {
    display: string;
    hasImages: boolean;
    references: DisplayReference[];
  } | null;
  loadSessions: () => Promise<void>;
}

type QueueStateUpdate =
  | Partial<ChatQueueState>
  | ((state: ChatQueueState) => Partial<ChatQueueState>);

interface QueueCoordinatorDeps {
  getState: () => ChatQueueState;
  setState: (update: QueueStateUpdate) => void;
}

interface DispatchPromptOptions {
  reuseUserMessageId?: string;
  skipUserRecord?: boolean;
  /** 群聊：显式指派（@ 成员）时写在乐观用户消息上的结论 */
  optimisticAssignment?: GroupAssignmentMeta;
}

export class QueueCoordinator {
  private readonly getState: () => ChatQueueState;
  private readonly setState: QueueCoordinatorDeps["setState"];

  /**
   * 每个会话当前这一轮的作答员工。
   *
   * 事件流里不带员工信息，而回答者是在发送时确定的；同一会话同时最多只有
   * 一轮在跑（dispatchPrompt 用 streamingBySession 拦截并发），所以按
   * sessionId 记一份就足够给新建的 assistant 消息打上归属。
   * done / 发送失败时清掉，避免会话切换后残留上一轮的值。
   */
  private readonly activeEmployeeBySession = new Map<string, string | null>();
  /** 与 activeEmployeeBySession 对应：本轮回答者的展示快照（写入流式消息 meta） */
  private readonly activeEmployeeSnapshotBySession = new Map<
    string,
    GroupMemberSnapshot | null
  >();
  /** 智能组织：本轮层级流转标签（写入流式消息 meta） */
  private readonly activeHandoffBySession = new Map<
    string,
    GroupHandoffMeta | null
  >();

  /**
   * 首条消息创建会话的并发闸门。
   *
   * 未创建会话时连续发送（首条消息还在准备运行时目录，用户又发了一条）会
   * 各自进入 create 流程，产生两个会话、消息分属不同上下文。这里让所有并发
   * 首条消息复用同一个创建 Promise，落到同一个 sessionId，再由
   * deliverToSession 决定立即发送还是进入暂存区。
   */
  private creatingSession: Promise<string> | null = null;

  /**
   * 会话历史回放的请求序号表：sessionId → token。
   *
   * 用于两件事：
   * - 同一会话的回放仍在途时重复点击（A → B → A）复用已有请求，不重复拉取；
   * - 响应与 finally 只处理自己那一轮，避免旧请求提前清掉 loading 或覆盖新结果。
   */
  private replayTokenSeq = 0;
  private readonly replayRequests = new Map<string, number>();

  constructor(deps: QueueCoordinatorDeps) {
    this.getState = deps.getState;
    this.setState = deps.setState;
  }

  // ==========================================================================
  // 会话级运行时快照
  // ==========================================================================

  /** 该会话当前这一轮的回答者（新建 assistant 消息时打归属） */
  getActiveEmployeeId(sessionId: string): string | null {
    return this.activeEmployeeBySession.get(sessionId) ?? null;
  }

  /** 该会话当前这一轮的回答者快照（随流式消息一起带上，历史展示不依赖目录） */
  getActiveEmployeeSnapshot(sessionId: string): GroupMemberSnapshot | null {
    return this.activeEmployeeSnapshotBySession.get(sessionId) ?? null;
  }

  /** 智能组织：本轮层级流转标签（随流式消息一起带上） */
  getActiveHandoff(sessionId: string): GroupHandoffMeta | null {
    return this.activeHandoffBySession.get(sessionId) ?? null;
  }

  clearActiveEmployee(sessionId: string): void {
    this.activeEmployeeBySession.delete(sessionId);
    this.activeEmployeeSnapshotBySession.delete(sessionId);
    this.activeHandoffBySession.delete(sessionId);
  }

  /** 路由结论 / 发送开始时更新本轮回答者与其展示快照 */
  setActiveEmployee(
    sessionId: string,
    employeeId: string | null,
    snapshot?: GroupMemberSnapshot | null,
    handoff?: GroupHandoffMeta | null,
  ): void {
    this.activeEmployeeBySession.set(sessionId, employeeId);
    if (snapshot) this.activeEmployeeSnapshotBySession.set(sessionId, snapshot);
    else this.activeEmployeeSnapshotBySession.delete(sessionId);
    if (handoff) this.activeHandoffBySession.set(sessionId, handoff);
    else this.activeHandoffBySession.delete(sessionId);
  }

  hasReplayRequest(sessionId: string): boolean {
    return this.replayRequests.has(sessionId);
  }

  /** 登记一轮新的历史回放，返回本次请求 token */
  beginReplayRequest(sessionId: string): number {
    const token = ++this.replayTokenSeq;
    this.replayRequests.set(sessionId, token);
    return token;
  }

  /** 该 token 是否仍是当前在途的回放请求 */
  isReplayCurrent(sessionId: string, token: number): boolean {
    return this.replayRequests.get(sessionId) === token;
  }

  /** 结束本轮回放；仅当 token 仍是当前请求时返回 true 并清理登记 */
  finishReplayRequest(sessionId: string, token: number): boolean {
    if (this.replayRequests.get(sessionId) !== token) return false;
    this.replayRequests.delete(sessionId);
    return true;
  }

  // ==========================================================================
  // 暂存区（同一会话的运行中排队）
  // ==========================================================================

  /**
   * 真正把一条消息发给某个会话。
   *
   * 调用方保证该会话当前空闲。运行标记在第一个 await 之前同步写入，
   * 因此多次调用不会并发启动同一会话。
   */
  async dispatchPrompt(
    sessionId: string,
    prompt: string,
    employeeIds: Array<string | null> | undefined,
    images?: InputImage[],
    display?: string,
    references?: DisplayReference[],
    options?: DispatchPromptOptions,
  ): Promise<void> {
    if (this.getState().streamingBySession[sessionId]) return;
    const reuseUserMessageId = options?.reuseUserMessageId;
    const skipUserRecord = options?.skipUserRecord === true;

    /*
     * 乐观消息与主进程落库保持一致：正文用 displayPrompt，
     * 引用单独存成 reference 事件，界面据此渲染块状引用。
     */
    const visibleText = display ?? prompt;
    const userMsg: Message = {
      id: newId(),
      role: "user",
      content: [
        ...(references ?? []).map(
          (reference): AgentEvent => ({ type: "reference", ...reference }),
        ),
        ...(images ?? []).map(
          (image): AgentEvent => ({
            type: "image",
            mediaType: image.mediaType,
            data: image.data,
          }),
        ),
        ...(visibleText ? [{ type: "text" as const, content: visibleText }] : []),
      ],
      timestamp: Date.now(),
      ...(options?.optimisticAssignment
        ? { meta: { groupAssignment: options.optimisticAssignment } }
        : {}),
    };
    this.setState((s) => ({
      messagesBySession: {
        ...s.messagesBySession,
        // 重试已有轮次：复用原用户气泡，不再追加一条相同的提问
        [sessionId]: reuseUserMessageId
          ? (s.messagesBySession[sessionId] ?? [])
          : [...(s.messagesBySession[sessionId] ?? []), userMsg],
      },
      streamingBySession: { ...s.streamingBySession, [sessionId]: true },
      stoppingBySession: { ...s.stoppingBySession, [sessionId]: false },
    }));

    // 本轮回答者：事件流回来时据此给新建的 assistant 消息打归属
    this.setActiveEmployee(
      sessionId,
      employeeIds?.[0] ?? null,
      options?.optimisticAssignment?.targetSnapshot ?? null,
    );

    try {
      // @ 目标列表随消息一起传入：队列里的消息始终用入队时选定的目标
      const result = await ipc.sendAgent(
        sessionId,
        prompt,
        employeeIds,
        images,
        display,
        references,
        skipUserRecord,
        // 重试复用已落库的原用户消息 id；普通发送沿用本地乐观消息 id，
        // 让主进程落库记录与界面内存消息 id 一致
        skipUserRecord ? reuseUserMessageId : userMsg.id,
      );
      if (!result.ok) throw new Error(result.error);
      if (result.canceled) {
        /*
         * 用户在准备阶段点了停止：主进程没有落用户消息、也没有拉起进程。
         * 移除这里的乐观消息并复位流式状态；不写错误气泡，队列保持暂停。
         * 重试轮次的用户消息本就属于历史，不能随取消一起移除。
         */
        this.clearActiveEmployee(sessionId);
        this.setState((s) => ({
          messagesBySession: {
            ...s.messagesBySession,
            [sessionId]: reuseUserMessageId
              ? (s.messagesBySession[sessionId] ?? [])
              : (s.messagesBySession[sessionId] ?? []).filter(
                  (message) => message.id !== userMsg.id,
                ),
          },
          streamingBySession: { ...s.streamingBySession, [sessionId]: false },
          stoppingBySession: { ...s.stoppingBySession, [sessionId]: false },
        }));
        return;
      }
      // done 事件会复位 streaming；此处不提前复位，避免中间闪烁
    } catch (err) {
      // 发送失败：写进消息流，并让暂存区保持暂停，
      // 剩余消息等用户确认后再继续，避免连续失败刷屏。
      this.clearActiveEmployee(sessionId);
      this.setState((s) => ({
        streamingBySession: { ...s.streamingBySession, [sessionId]: false },
        messagesBySession: {
          ...s.messagesBySession,
          [sessionId]: [
            ...(s.messagesBySession[sessionId] ?? []),
            {
              id: newId(),
              role: "assistant",
              content: [{ type: "error", message: String(err) }],
              timestamp: Date.now(),
              employeeId: employeeIds?.[0] ?? null,
            },
          ],
        },
      }));
    }
  }

  /**
   * 消费暂存区：取队首发送。
   * 运行中或队列为空时什么都不做；队列可能在 done 回调、发送动作、
   * 「继续发送」按钮三处被触发，这里统一收口，保证同一会话不会并发。
   */
  drainQueue(sessionId: string): void {
    const state = this.getState();
    if (state.streamingBySession[sessionId]) return;

    const head = state.queuedBySession[sessionId]?.[0];
    if (!head) return;

    this.setState((s) => {
      const remaining = (s.queuedBySession[sessionId] ?? []).filter(
        (item) => item.id !== head.id,
      );
      const queuedBySession = { ...s.queuedBySession };
      if (remaining.length > 0) queuedBySession[sessionId] = remaining;
      else delete queuedBySession[sessionId];
      return { queuedBySession };
    });

    void this.dispatchPrompt(
      sessionId,
      head.prompt,
      head.employeeIds,
      head.images,
      head.display,
      head.references,
      head.groupAssignment
        ? { optimisticAssignment: head.groupAssignment }
        : undefined,
    );
  }

  /**
   * 向指定会话投递一条消息。
   *
   * 运行中 / 正在停止 / 队列非空时进入暂存区，否则立即发送。
   * 正常发送与「并发首条消息」共用这里，保证同一会话不会同时启动两次
   * dispatch，也让后来的消息排在正确的位置而不是被静默丢弃。
   */
  deliverToSession(
    sessionId: string,
    employeeIds: Array<string | null> | undefined,
    prompt: string,
    images?: InputImage[],
    display?: string,
    references?: DisplayReference[],
    groupAssignment?: GroupAssignmentMeta,
  ): Promise<void> | void {
    const state = this.getState();

    /*
     * 运行中不再丢弃消息：主进程同一会话只允许一个运行句柄，
     * 但用户完全可以在等待期间继续提问。这里把消息放进暂存区，
     * 本轮结束后由 _onDone 按先来后到自动发送。
     *
     * 队列已有内容时也排队（即使当前空闲）：中断后队列会暂停，
     * 此时新消息应排在旧消息之后，避免打乱用户预期的顺序。
     */
    const queue = state.queuedBySession[sessionId] ?? [];
    if (
      state.streamingBySession[sessionId] ||
      state.stoppingBySession[sessionId] ||
      queue.length > 0
    ) {
      this.setState((s) => ({
        queuedBySession: {
          ...s.queuedBySession,
          [sessionId]: [
            ...(s.queuedBySession[sessionId] ?? []),
            {
              id: newId(),
              prompt,
              images,
              references,
              // 展示正文允许为空（只有引用块）；暂存区自行做兜底文案
              display: display ?? prompt,
              createdAt: Date.now(),
              employeeIds,
              ...(groupAssignment ? { groupAssignment } : {}),
            },
          ],
        },
      }));
      // 空闲说明队列之前被暂停了（中断 / 发送失败）：立刻恢复消费
      this.drainQueue(sessionId);
      return;
    }

    return this.dispatchPrompt(
      sessionId,
      prompt,
      employeeIds,
      images,
      display,
      references,
      groupAssignment ? { optimisticAssignment: groupAssignment } : undefined,
    );
  }

  /** 立即开始消费暂存区（中断后队列处于暂停态）；默认当前会话 */
  resumeQueue(sessionId?: string): void {
    const sid = sessionId ?? this.getState().currentSessionId;
    if (sid) this.drainQueue(sid);
  }

  /**
   * 发送消息。
   * - 会话空闲：立即发送；
   * - 会话运行中：进入该会话的暂存区，本轮结束后自动发送；
   * - `display` 用于暂存区展示（默认与 prompt 相同）。
   * - `images` 随消息一起发送；纯图片消息允许 prompt 为空。
   */
  async sendMessage(
    prompt: string,
    display?: string,
    images?: InputImage[],
    references?: DisplayReference[],
    groupTargets?: Array<string | null>,
  ): Promise<void> {
    const state = this.getState();
    const currentId = state.currentSessionId;

    if (currentId) {
      const session = state.sessions.find((item) => item.id === currentId);
      const isGroup = session?.source === "group";
      /*
       * 普通会话固定由默认回答者回复（不绑定数字员工）。
       * 群聊：groupTargets 为 undefined 表示自动路由（通用助手先判断），
       * 数组按顺序列出全部 @ 目标（null 表示通用助手）。
       */
      const employeeIds =
        isGroup && groupTargets && groupTargets.length > 0
          ? groupTargets
          : undefined;
      const groupAssignment: GroupAssignmentMeta | undefined =
        isGroup && employeeIds
          ? {
              targetEmployeeId: employeeIds[0] ?? null,
              ...(employeeIds.length > 1
                ? { targetEmployeeIds: employeeIds }
                : {}),
              routedBy: "mention",
              mode: employeeIds.some((id) => id === null)
                ? "coordinate"
                : "direct",
            }
          : undefined;

      await this.deliverToSession(
        currentId,
        employeeIds,
        prompt,
        images,
        display,
        references,
        groupAssignment,
      );
      return;
    }

    // 无会话 → 预创建一个，拿到 sessionId 再发（保证事件可路由）
    // Agent 由「当前选中 → 第一个已安装」推导，不硬编码任何具体 Agent
    const picked =
      state.selectedAgentId ||
      state.agents.find((a) => a.status.installed)?.id;
    // 抛给调用方：此时还没有会话，无法把错误写进消息流
    if (!picked) throw new Error(t("chat.store.error.noAgent"));

    // 项目可空：未绑定时主进程会回退到默认目录

    /*
     * 并发首条消息复用同一个创建 Promise，避免一次创建出多个会话。
     * 创建成功后统一交给 deliverToSession：先到的立即发送，后到的进入暂存区。
     */
    let pending = this.creatingSession;
    if (!pending) {
      // 会话创建是异步的：先把这条消息作为乐观预览显示出来，避免界面停在空态
      this.setState({
        pendingFirstMessage: {
          display: display ?? prompt,
          hasImages: Boolean(images?.length),
          references: references ?? [],
        },
      });
      pending = ipc
        .createSession(
          state.currentProjectId,
          picked,
          state.selectedPermissionMode,
          state.selectedModel,
        )
        .then((session) => {
          const sessionId = session.id;
          // 创建期间用户可能已在新会话输入框里继续写字 / 贴图：切到新会话时带上
          const willSwitch = this.getState().currentSessionId === null;
          this.setState((s) => {
            const draftsBySession = { ...s.draftsBySession };
            if (willSwitch && NEW_SESSION_DRAFT_KEY in draftsBySession) {
              draftsBySession[sessionId] = draftsBySession[NEW_SESSION_DRAFT_KEY];
              delete draftsBySession[NEW_SESSION_DRAFT_KEY];
            }
            return {
              /*
               * 仅在用户还没选中别的会话时才把视图切到新会话：
               * 创建请求期间用户可能已经点开了另一条历史会话，
               * 无条件覆盖 currentSessionId 会把界面强行拽走。
               */
              ...(s.currentSessionId === null
                ? {
                    currentSessionId: sessionId,
                    currentProjectId: session.projectId,
                  }
                : {}),
              draftsBySession,
              messagesBySession: { ...s.messagesBySession, [sessionId]: [] },
              streamingBySession: { ...s.streamingBySession, [sessionId]: false },
            };
          });
          if (willSwitch) {
            const composer = useComposerDraftsStore.getState();
            const leftoverImages = composer.imagesByKey[NEW_SESSION_DRAFT_KEY];
            const leftoverRefs = composer.referencesByKey[NEW_SESSION_DRAFT_KEY];
            if (leftoverImages?.length) {
              useComposerDraftsStore.getState().setImages(sessionId, leftoverImages);
            }
            if (leftoverRefs?.length) {
              useComposerDraftsStore.getState().setReferences(sessionId, leftoverRefs);
            }
            if (leftoverImages?.length || leftoverRefs?.length) {
              useComposerDraftsStore.getState().clearDraft(NEW_SESSION_DRAFT_KEY);
            }
          }
          // 立即刷新会话列表，让新会话出现（不等跑完）
          void this.getState()
            .loadSessions()
            .catch((err) => console.warn("[chat] 会话列表刷新失败", err));
          return sessionId;
        });
      this.creatingSession = pending;
      // 派生 Promise 只负责清空闸门；继承来的 rejection 在这里吞掉，
      // 调用方 await 的仍是 pending 本身，创建失败照常抛出。
      void pending
        .finally(() => {
          if (this.creatingSession === pending) {
            this.creatingSession = null;
            // 创建成功时稍后由 dispatchPrompt 追加真正的乐观用户消息；
            // 失败时一并收起预览，避免残留一条没有对应会话的气泡
            this.setState({ pendingFirstMessage: null });
          }
        })
        .catch(() => {});
    }

    const sessionId = await pending;
    // 并发首条消息可能撞上第一条已经开始的运行：统一投递逻辑会把它排进暂存区。
    await this.deliverToSession(
      sessionId,
      undefined,
      prompt,
      images,
      display,
      references,
    );
  }
}
