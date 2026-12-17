/**
 * 子代理详情抽屉
 *
 * 展示单个子代理的提示词、结果摘要与完整执行过程。
 * 实时运行通过 `--forward-subagent-text` 转发的 subagent_event 即时可见；
 * 历史会话 / 旧数据在打开时按 agentId 懒加载 subagents/agent-*.jsonl。
 */

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Bot, ChevronRight } from "lucide-react";
import type { AgentEvent } from "@shared/types";
import { ipc } from "../../lib/ipc";
import { toMessage } from "../../lib/utils";
import { Drawer, DrawerBody, DrawerCloseButton, DrawerHeader } from "../ui/Drawer";
import { Spinner } from "../ui/Spinner";
import { StreamingMarkdown } from "../ui/MarkdownRenderer";
import { SubagentTranscript } from "./SubagentTranscript";
import {
  SUBAGENT_STATUS_TONE,
  SubagentStatusPill,
  formatSubagentDuration,
} from "./SubagentStatusPill";
import type { SubagentRun } from "../../lib/subagent-runs";
import { useT } from "../../i18n";

function MetaItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="ui-type-sub text-text-muted">{label}</div>
      <div className="truncate ui-type-note text-text-secondary" title={value}>
        {value}
      </div>
    </div>
  );
}

export function SubagentDetailDrawer({
  run,
  sessionId,
  onClose,
}: {
  run: SubagentRun;
  sessionId?: string | null;
  onClose: () => void;
}) {
  const t = useT();
  const [loaded, setLoaded] = useState<AgentEvent[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [promptOpen, setPromptOpen] = useState(false);

  const inline = run.transcript;
  const hasInline = inline.length > 0;

  const canLoad = !!run.agentId && !!sessionId;
  /*
   * 实时转发可能只包含文本 / 思考块；运行结束后再从磁盘读取完整对话
   * （含工具调用与回执），保证详情里的执行过程完整。
   */
  const shouldLoad =
    loaded === null && (!hasInline || run.status !== "running");

  useEffect(() => {
    if (loaded !== null) return;
    if (!canLoad) {
      setLoaded([]);
      return;
    }
    if (!shouldLoad) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    void ipc
      .getSubagentTranscript(sessionId!, run.agentId!)
      .then((messages) => {
        if (cancelled) return;
        setLoaded(messages ? messages.flatMap((message) => message.content) : []);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(toMessage(err));
        setLoaded([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canLoad, shouldLoad, loaded, run.agentId, sessionId]);

  const events =
    loaded && loaded.length >= inline.length ? loaded : inline;
  const streaming = run.status === "running";

  /*
   * 挂到 document.body 上：
   * 消息列表位于 z-10 的层叠上下文里，若抽屉留在消息 DOM 内，
   * 它的 fixed 遮罩 / 面板会被同级的输入区盖住（输入框浮在抽屉上面），
   * 且 .ui-msg-in 的 transform 动画期间还会把 fixed 的包含块变成消息本身。
   */
  const tone = SUBAGENT_STATUS_TONE[run.status];

  return createPortal(
    <Drawer
      onClose={onClose}
      ariaLabel={t("chat.subagent.detailTitle")}
      width="lg"
    >
      <DrawerHeader>
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${tone.icon}`}
        >
          <Bot className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate ui-type-label text-text" title={run.description}>
            {run.description}
          </div>
          <div className="truncate ui-type-sub text-text-muted">
            {[run.subagentType, run.model].filter(Boolean).join(" · ") ||
              t("chat.subagent.detailTitle")}
          </div>
        </div>
        <SubagentStatusPill status={run.status} />
        <DrawerCloseButton onClose={onClose} />
      </DrawerHeader>

      <DrawerBody className="space-y-4">
        <div
          className={`grid grid-cols-2 gap-3 rounded-xl border p-3 ${tone.card}`}
        >
          {run.subagentType && (
            <MetaItem label={t("chat.subagent.taskType")} value={run.subagentType} />
          )}
          {run.model && (
            <MetaItem label={t("chat.subagent.model")} value={run.model} />
          )}
          {run.agentId && (
            <MetaItem label={t("chat.subagent.agentId")} value={run.agentId} />
          )}
          {run.durationMs !== undefined && (
            <MetaItem
              label={t("chat.subagent.duration")}
              value={formatSubagentDuration(run.durationMs, t)}
            />
          )}
        </div>

               {run.result && (
          <section>
            <h3 className="mb-1.5 flex items-center gap-1.5 ui-type-label text-text-secondary">
              <span
                aria-hidden
                className={`inline-block h-1.5 w-1.5 rounded-full ${tone.dot}`}
              />
              {t("chat.subagent.result")}
            </h3>
            <div
              className={`rounded-xl border p-3 ${
                run.status === "failed" || run.isError
                  ? "border-error/30 bg-error/[0.04]"
                  : "border-success/25 bg-success/[0.03]"
              }`}
            >
              <StreamingMarkdown content={run.result} streaming={false} />
            </div>
          </section>
        )}

        {run.prompt && (
          <section className="overflow-hidden rounded-xl border border-border">
            <button
              type="button"
              onClick={() => setPromptOpen((value) => !value)}
              aria-expanded={promptOpen}
              className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-surface-hover/60"
            >
              <ChevronRight
                className={`h-3.5 w-3.5 shrink-0 text-text-muted transition-transform ${
                  promptOpen ? "rotate-90" : ""
                }`}
              />
              <span className="ui-type-label text-text">
                {t("chat.subagent.prompt")}
              </span>
            </button>
            {promptOpen && (
              <pre className="ui-well max-h-64 overflow-auto whitespace-pre-wrap break-words border-t border-border p-3 ui-type-note text-text-secondary">
                {run.prompt}
              </pre>
            )}
          </section>
        )}

        <section>
          <h3 className="mb-1.5 flex items-center gap-1.5 ui-type-label text-text-secondary">
            <span
              aria-hidden
              className={`inline-block h-1.5 w-1.5 rounded-full ${tone.dot}`}
            />
            {t("chat.subagent.process")}
          </h3>
          {loading ? (
            <div className="flex items-center gap-2 py-4 ui-type-note text-text-muted">
              <Spinner className="h-3.5 w-3.5" />
              {t("chat.subagent.loadingTranscript")}
            </div>
          ) : error ? (
            <div className="rounded-lg border border-error/30 bg-error-bg/50 px-3 py-2 ui-type-note text-error">
              {t("chat.subagent.loadFailed")}: {error}
            </div>
          ) : events.length === 0 ? (
            <p className="py-3 ui-type-note text-text-muted">
              {t("chat.subagent.noTranscript")}
            </p>
          ) : (
            <SubagentTranscript events={events} streaming={streaming} />
          )}
        </section>
      </DrawerBody>
    </Drawer>,
    document.body,
  );
}
