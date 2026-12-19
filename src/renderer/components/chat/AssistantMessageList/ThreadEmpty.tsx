import {
  AlertTriangle,
  Bot,
  Boxes,
  Bug,
  ChevronRight,
  FileText,
  FolderTree,
  ListChecks,
  RotateCcw,
} from "lucide-react";
import { selectEffectiveAgentId, useChatStore } from "../../../stores/chat";
import { useGroupsStore } from "../../../stores/groups";
import { getAgentName } from "../../../lib/utils";
import { UserBubble } from "../../ui/UserBubble";
import { Button } from "../../ui/Button";
import { useT, type TFunction } from "../../../i18n";
import { GroupThreadEmpty } from "./GroupThreadEmpty";

/**
 * 空会话的起手式：点击后填入输入框，由用户决定是否发送。
 * 每条带自己的分区色，空态不至于只有一种颜色。
 */
const SUGGESTIONS: ReadonlyArray<{
  icon: typeof FolderTree;
  labelKey: Parameters<TFunction>[0];
  descriptionKey: Parameters<TFunction>[0];
  promptKey: Parameters<TFunction>[0];
  hue: string;
}> = [
  {
    icon: FolderTree,
    labelKey: "chat.empty.suggestion.workspace.label",
    descriptionKey: "chat.empty.suggestion.workspace.description",
    promptKey: "chat.empty.suggestion.workspace.prompt",
    hue: "text-hue-teal",
  },
  {
    icon: ListChecks,
    labelKey: "chat.empty.suggestion.requirement.label",
    descriptionKey: "chat.empty.suggestion.requirement.description",
    promptKey: "chat.empty.suggestion.requirement.prompt",
    hue: "text-hue-moss",
  },
  {
    icon: FileText,
    labelKey: "chat.empty.suggestion.weekly.label",
    descriptionKey: "chat.empty.suggestion.weekly.description",
    promptKey: "chat.empty.suggestion.weekly.prompt",
    hue: "text-hue-amber",
  },
  {
    icon: Bug,
    labelKey: "chat.empty.suggestion.troubleshoot.label",
    descriptionKey: "chat.empty.suggestion.troubleshoot.description",
    promptKey: "chat.empty.suggestion.troubleshoot.prompt",
    hue: "text-hue-rose",
  },
];

export function ThreadEmpty({
  onSuggestion,
  isGroupChat = false,
}: {
  onSuggestion?: (text: string) => void;
  isGroupChat?: boolean;
}) {
  const t = useT();
  const projects = useChatStore((s) => s.projects);
  const currentProjectId = useChatStore((s) => s.currentProjectId);
  const loadingHistory = useChatStore(
    (s) =>
      s.loadingHistoryFor !== null &&
      s.loadingHistoryFor === s.currentSessionId,
  );
  const historyError = useChatStore((s) =>
    s.currentSessionId ? s.historyErrorBySession[s.currentSessionId] : undefined,
  );
  const selectSession = useChatStore((s) => s.selectSession);
  const pendingFirstMessage = useChatStore((s) => s.pendingFirstMessage);
  const project = projects.find((p) => p.id === currentProjectId);
  const agents = useChatStore((s) => s.agents);
  const agentId = useChatStore(selectEffectiveAgentId);
  const selectedModel = useChatStore((s) => s.selectedModel);
  const agentName = getAgentName(agents, agentId);
  const modelLabel = selectedModel ?? t("chat.messages.followDefaultModel");
  const currentSession = useChatStore((s) =>
    s.currentSessionId
      ? (s.sessions.find((item) => item.id === s.currentSessionId) ?? null)
      : null,
  );
  const groupId = currentSession?.groupId ?? null;
  const group = useGroupsStore((s) =>
    groupId
      ? (s.groups.find((item) => item.id === groupId) ?? null)
      : null,
  );

  if (loadingHistory) {
    return (
      <div className="history-loading ui-glass ui-ring mx-auto mt-24 flex w-64 flex-col items-center gap-4 rounded-lg px-6 py-6">
        <div className="history-progress">
          <div className="history-progress-bar" />
        </div>
        <p className="ui-type-body text-text-secondary">
          {t("chat.messages.historyRestoring")}
        </p>
      </div>
    );
  }

  /*
   * 历史加载失败：必须与「空会话」区分开。
   * 否则用户会以为历史丢了，甚至在其实有内容的会话里继续发消息。
   */
  if (historyError) {
    return (
      <div className="mx-auto mt-24 flex w-full max-w-sm flex-col items-center gap-3 rounded-lg border border-border bg-surface px-6 py-6 text-center">
        <AlertTriangle className="h-5 w-5 text-error" aria-hidden />
        <p className="ui-type-body font-medium text-text">
          {t("chat.messages.historyLoadFailed")}
        </p>
        <p className="ui-type-note text-text-muted break-words">{historyError}</p>
        <Button
          size="sm"
          icon={<RotateCcw className="h-3.5 w-3.5" />}
          onClick={() => {
            const id = useChatStore.getState().currentSessionId;
            if (id) void selectSession(id);
          }}
        >
          {t("common.retry")}
        </Button>
      </div>
    );
  }

  /*
   * 首条消息发出后会话创建是异步的：先显示用户气泡预览与等待提示，
   * 避免输入框已清空、界面却停在空态让人怀疑没发出去。
   */
  if (pendingFirstMessage) {
    const preview =
      pendingFirstMessage.display.trim() ||
      (pendingFirstMessage.hasImages
        ? t("chat.common.imagePlaceholder")
        : "") ||
      pendingFirstMessage.references[0]?.name ||
      "";
    return (
      <div className="mx-auto flex min-h-full w-full max-w-[var(--c-layout-content)] flex-col justify-center gap-3 py-12">
        <div className="flex justify-end">
          <UserBubble>
            <span className="opacity-80">
              {preview || t("chat.messages.emptyMessage")}
            </span>
          </UserBubble>
        </div>
        <div className="flex items-center justify-end gap-2 ui-type-sub text-text-muted">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-border border-t-accent" />
          {t("chat.messages.creatingSession")}
        </div>
      </div>
    );
  }

  /* 群聊空态讲的是「团队协作」：团队名片 + 派活方式 + 协作起手式 */
  if (isGroupChat) {
    return (
      <GroupThreadEmpty
        group={group}
        fallbackTitle={currentSession?.title ?? ""}
        workspaceName={project?.name ?? null}
        onSuggestion={onSuggestion}
      />
    );
  }

  return (
    <div className="flex min-h-full flex-col justify-center py-12">
      <div className="mx-auto w-full max-w-[var(--c-layout-content)]">
        <div className="@container max-w-[var(--c-layout-chat-column)]">
          {/* 标题：主语是任务，不是欢迎语 */}
          <h1 className="ui-type-hero font-medium text-text">
            {t("chat.empty.title")}
          </h1>
          <p className="mt-2 max-w-[56ch] ui-type-body text-text-secondary">
            {project
              ? t("chat.empty.subtitleProject", { name: project.name })
              : t("chat.empty.subtitleNoProject")}
          </p>

          {/* 本次会话的真实上下文：工作区 / Agent / 模型 */}
          <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1.5 ui-type-sub text-text-muted">
            <span className="flex min-w-0 items-center gap-1.5">
              <FolderTree className="h-3.5 w-3.5 shrink-0 text-hue-teal" />
              <span className="truncate">
                {project?.name ?? t("chat.empty.noWorkspace")}
              </span>
            </span>
            <span aria-hidden className="text-text-muted/50">·</span>
            <span className="flex min-w-0 items-center gap-1.5">
              <Bot className="h-3.5 w-3.5 shrink-0 text-accent" />
              <span className="truncate">{agentName}</span>
            </span>
            <span aria-hidden className="text-text-muted/50">·</span>
            <span className="flex min-w-0 items-center gap-1.5">
              <Boxes className="h-3.5 w-3.5 shrink-0 text-hue-moss" />
              <span className="truncate">{modelLabel}</span>
            </span>
          </div>

          {/* 起手式：四条真实任务，颜色区分类型 */}
          {onSuggestion && (
            <div className="ui-stagger mt-7 grid w-full grid-cols-1 gap-2.5 @[560px]:grid-cols-2">
              {SUGGESTIONS.map(
                ({
                  icon: Icon,
                  labelKey,
                  descriptionKey,
                  promptKey,
                  hue,
                }) => (
                  <button
                    key={labelKey}
                    type="button"
                    onClick={() => onSuggestion(t(promptKey))}
                    className="group flex items-start gap-3 rounded-lg border border-border bg-surface-2/40 p-3 text-left transition-[translate,border-color,box-shadow,scale] duration-[var(--c-motion-base)] ease-enter active:scale-[0.99] hover:-translate-y-0.5 hover:border-border-strong hover:shadow-[var(--c-shadow-sm)]"
                  >
                    <span
                      className={`grid h-8 w-8 shrink-0 place-items-center ${hue}`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="min-w-0 truncate ui-type-item font-medium text-text">
                          {t(labelKey)}
                        </span>
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-text-muted opacity-0 transition-[opacity,translate] group-hover:translate-x-0.5 group-hover:opacity-100" />
                      </span>
                      <span className="mt-0.5 block truncate ui-type-sub text-text-muted">
                        {t(descriptionKey)}
                      </span>
                    </span>
                  </button>
                ),
              )}
            </div>
          )}

          <p className="mt-5 ui-type-sub text-text-muted">
            {t(
              isGroupChat
                ? "chat.empty.shortcutHintGroup"
                : "chat.empty.shortcutHint",
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
