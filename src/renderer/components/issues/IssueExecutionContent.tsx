/**
 * Issue 执行过程内容 — 在生命周期结束节点内联展开
 *
 * 优先使用 chat store 的实时消息桶；历史记录（应用重启后）回落读盘。
 * 执行步骤沿用 MessageGroup 默认折叠的「过程分析」面板。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, ListChecks, RotateCcw } from "lucide-react";
import { MessageGroup } from "../chat/MessageList";
import { StreamingIndicator } from "../ui/StreamingIndicator";
import { Button } from "../ui/Button";
import { EmptyState, LoadingState } from "../ui/EmptyState";
import { ipc } from "../../lib/ipc";
import { toMessage } from "../../lib/utils";
import { useChatStore } from "../../stores/chat";
import type { Issue, Message } from "@shared/types";
import { useT } from "../../i18n";

export function IssueExecutionContent({
  issue,
  sessionId,
  fromTimestamp,
}: {
  issue: Issue;
  sessionId: string | null;
  /** 本次执行的开始时间：仅展示该时间点之后的消息，避免把上一轮执行过程混进来 */
  fromTimestamp?: number;
}) {
  const t = useT();
  const isLiveSession = isSessionLive(issue, sessionId);
  const isRunning = isLiveSession && issue.status === "running";

  const liveMessages = useChatStore((s) =>
    sessionId ? s.messagesBySession[sessionId] : undefined,
  );
  const hasBucket = liveMessages !== undefined;
  const isStreaming = useChatStore((s) =>
    sessionId ? !!s.streamingBySession[sessionId] : false,
  );

  const [historyMessages, setHistoryMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(() => !isRunning && !hasBucket);
  const [loadError, setLoadError] = useState<string | null>(null);
  const loadSeq = useRef(0);

  const loadDetail = useCallback(async () => {
    if (isRunning || !sessionId || useChatStore.getState().messagesBySession[sessionId]) {
      loadSeq.current += 1;
      setLoading(false);
      setLoadError(null);
      return;
    }
    const requestId = ++loadSeq.current;
    setLoading(true);
    setLoadError(null);
    try {
      const session = await ipc.getSession(sessionId);
      if (requestId !== loadSeq.current) return;
      setHistoryMessages(session?.messages ?? []);
    } catch (err) {
      if (requestId !== loadSeq.current) return;
      console.warn("[issues] Issue 执行记录读取失败：", err);
      setLoadError(toMessage(err));
    } finally {
      if (requestId === loadSeq.current) setLoading(false);
    }
  }, [isRunning, sessionId]);

  useEffect(() => {
    setHistoryMessages([]);
    void loadDetail();
    return () => {
      loadSeq.current += 1;
    };
  }, [loadDetail]);

  const messages = isRunning || hasBucket ? (liveMessages ?? []) : historyMessages;
  const visibleMessages = messages.filter(
    (msg) =>
      msg.role !== "user" &&
      (fromTimestamp === undefined || msg.timestamp >= fromTimestamp),
  );

  if (!isRunning && loading) {
    return <LoadingState size="compact" text={t("issues.detail.loading")} />;
  }

  if (!isRunning && loadError) {
    return (
      <div
        role="alert"
        className="flex flex-col items-center gap-2 rounded-lg border border-error/20 bg-error-bg/25 px-3 py-4 text-center"
      >
        <AlertCircle className="h-4 w-4 text-error" />
        <p className="ui-type-item text-text">
          {t("issues.detail.loadErrorTitle")}
        </p>
        <p className="max-w-xs break-words ui-type-note text-text-muted">
          {loadError}
        </p>
        <Button
          size="xs"
          icon={<RotateCcw className="h-3 w-3" />}
          onClick={() => void loadDetail()}
        >
          {t("common.retry")}
        </Button>
      </div>
    );
  }

  if (visibleMessages.length === 0 && !(isRunning && isStreaming)) {
    return (
      <EmptyState
        size="compact"
        icon={<ListChecks />}
        title={
          sessionId
            ? t("issues.detail.noRecords")
            : t("issues.detail.notStarted")
        }
      />
    );
  }

  return (
    <>
      <div className="[&>*:last-child]:mb-0">
        {visibleMessages.map((msg, index) => (
          <MessageGroup
            key={msg.id}
            events={msg.content}
            isUser={false}
            sessionId={sessionId}
            collapseProcess
            streaming={
              isRunning &&
              isStreaming &&
              msg.role === "assistant" &&
              index === visibleMessages.length - 1
            }
          />
        ))}
      </div>
      {isRunning && isStreaming && (
        <div className="mt-1">
          <StreamingIndicator />
        </div>
      )}
    </>
  );
}

function isSessionLive(issue: Issue, sessionId: string | null): boolean {
  return Boolean(sessionId && issue.sessionId === sessionId);
}
