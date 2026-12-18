import { useEffect, useMemo, useState } from "react";
import { MessageGroup } from "../../chat/MessageList";
import { Button } from "../../ui/Button";
import type { Message } from "@shared/types";
import { useT } from "../../../i18n";

// ============================================================================
// 历史消息窗口化
//
// 与聊天页的消息窗口同一思路：按渲染成本而不是条数限制首次挂载量。
// 长节点可能留下上百条工具调用与超长正文，一次性全部挂载会把整段正文
// 交给 Markdown 解析，打开节点时明显卡顿。
// ============================================================================

/** 首次最多挂载的正文预算（字符） */
const ATTEMPT_INITIAL_TEXT_BUDGET = 120_000;
/** 首次最多挂载多少条消息 */
const ATTEMPT_INITIAL_MESSAGE_WINDOW = 40;
/** 「载入更早」每次追加的正文预算（字符） */
const ATTEMPT_LOAD_EARLIER_BUDGET = 80_000;
/** 「载入更早」每次最多展开多少条 */
const ATTEMPT_LOAD_EARLIER_STEP = 40;
/** 单个事件折算的正文权重 */
const ATTEMPT_EVENT_WEIGHT = 120;

/** 估算一条消息的渲染成本 */
function attemptMessageWeight(message: Message): number {
  let chars = 0;
  for (const event of message.content) {
    if (event.type === "text" || event.type === "thinking") {
      chars += event.content.length;
    } else if (event.type === "tool_result") {
      chars += event.output.length;
    } else if (event.type === "tool_call") {
      chars += event.kind === "write" ? 2_000 : ATTEMPT_EVENT_WEIGHT * 2;
    } else if (event.type === "subagent_event") {
      const inner = event.event;
      if (inner.type === "text" || inner.type === "thinking") {
        chars += inner.content.length;
      } else {
        chars += ATTEMPT_EVENT_WEIGHT;
      }
    }
  }
  return chars + message.content.length * ATTEMPT_EVENT_WEIGHT;
}

/** 最近的窗口起点：从末尾往前累加，直到超出预算 */
function attemptWindowStart(messages: readonly Message[]): number {
  let weight = 0;
  let count = 0;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const next = attemptMessageWeight(messages[i]);
    if (
      count > 0 &&
      (count >= ATTEMPT_INITIAL_MESSAGE_WINDOW ||
        weight + next > ATTEMPT_INITIAL_TEXT_BUDGET)
    ) {
      break;
    }
    weight += next;
    count += 1;
  }
  return Math.max(0, messages.length - count);
}

/** 「载入更早」：从当前窗口继续往前，直到用完本次预算 */
function attemptEarlierStart(
  messages: readonly Message[],
  start: number,
): number {
  let weight = 0;
  let count = 0;
  let index = start - 1;
  for (; index >= 0; index -= 1) {
    const next = attemptMessageWeight(messages[index]);
    if (
      count > 0 &&
      (count >= ATTEMPT_LOAD_EARLIER_STEP ||
        weight + next > ATTEMPT_LOAD_EARLIER_BUDGET)
    ) {
      break;
    }
    weight += next;
    count += 1;
  }
  return Math.max(0, index + 1);
}

export function AttemptMessages({
  messages,
  sessionId,
  resetKey,
}: {
  messages: Message[];
  sessionId: string | null;
  /** 节点 / 运行标识：变化时把窗口重置回最近一段 */
  resetKey: string;
}) {
  const t = useT();
  const [messageWindow, setMessageWindow] = useState<{
    key: string;
    start: number;
  }>(() => ({
    key: resetKey,
    start: attemptWindowStart(messages),
  }));
  const defaultStart = useMemo(
    () => attemptWindowStart(messages),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [resetKey, messages.length],
  );
  // 切换节点 / 运行后，首帧就使用新消息列表的窗口，避免沿用旧起点
  const baseStart =
    messageWindow.key === resetKey ? messageWindow.start : defaultStart;
  const start = Math.min(
    Math.max(baseStart, 0),
    Math.max(0, messages.length - 1),
  );
  const visibleMessages = useMemo(
    () => messages.slice(start),
    [messages, start],
  );

  // 节点或运行变化时重置窗口（例如从短节点切到长节点）
  useEffect(() => {
    setMessageWindow({ key: resetKey, start: attemptWindowStart(messages) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  const loadEarlier = () => {
    setMessageWindow((current) => {
      const base =
        current.key === resetKey
          ? current.start
          : attemptWindowStart(messages);
      return { key: resetKey, start: attemptEarlierStart(messages, base) };
    });
  };

  return (
    <>
      {start > 0 && (
        <div className="flex justify-center">
          <Button variant="ghost" size="xs" onClick={loadEarlier}>
            {t("workflows.runView.loadEarlierMessages")}
          </Button>
        </div>
      )}
      {visibleMessages.map((message) => (
        <MessageGroup
          key={message.id}
          events={message.content}
          isUser={message.role === "user"}
          sessionId={sessionId}
        />
      ))}
    </>
  );
}
