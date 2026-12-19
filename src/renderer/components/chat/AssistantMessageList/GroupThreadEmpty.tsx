/**
 * 数字团队群聊的空态起手式
 *
 * 版式对齐普通会话的空态（标题 + 说明 + 上下文 + 四张起手式卡片 + 快捷键提示），
 * 只是内容换成团队视角：工作区 / 团队 / 成员数，以及面向协作的示例。
 * 点击起手式同样只填入输入框，发不发送由用户决定。
 */

import {
  Bug,
  ChevronRight,
  Compass,
  FileText,
  FolderTree,
  ListChecks,
  Users,
} from "lucide-react";
import type { GroupSummary } from "@shared/types";
import { useT, type TFunction } from "../../../i18n";

const SUGGESTIONS: ReadonlyArray<{
  icon: typeof ListChecks;
  labelKey: Parameters<TFunction>[0];
  descriptionKey: Parameters<TFunction>[0];
  promptKey: Parameters<TFunction>[0];
  hue: string;
}> = [
  {
    icon: ListChecks,
    labelKey: "groups.empty.suggestion.breakdown.label",
    descriptionKey: "groups.empty.suggestion.breakdown.description",
    promptKey: "groups.empty.suggestion.breakdown.prompt",
    hue: "text-hue-teal",
  },
  {
    icon: Compass,
    labelKey: "groups.empty.suggestion.research.label",
    descriptionKey: "groups.empty.suggestion.research.description",
    promptKey: "groups.empty.suggestion.research.prompt",
    hue: "text-hue-moss",
  },
  {
    icon: FileText,
    labelKey: "groups.empty.suggestion.report.label",
    descriptionKey: "groups.empty.suggestion.report.description",
    promptKey: "groups.empty.suggestion.report.prompt",
    hue: "text-hue-amber",
  },
  {
    icon: Bug,
    labelKey: "groups.empty.suggestion.troubleshoot.label",
    descriptionKey: "groups.empty.suggestion.troubleshoot.description",
    promptKey: "groups.empty.suggestion.troubleshoot.prompt",
    hue: "text-hue-rose",
  },
];

export function GroupThreadEmpty({
  group,
  fallbackTitle,
  workspaceName,
  onSuggestion,
}: {
  group: GroupSummary | null;
  /** 群列表尚未就绪时用会话标题兜底 */
  fallbackTitle: string;
  workspaceName: string | null;
  onSuggestion?: (text: string) => void;
}) {
  const t = useT();
  const groupName =
    group?.name || fallbackTitle || t("chat.session.defaultTitle");
  const memberCount = (group?.members.length ?? 0) + 1;

  return (
    <div className="flex min-h-full flex-col justify-center py-12">
      <div className="mx-auto w-full max-w-[var(--c-layout-content)]">
        <div className="@container max-w-[var(--c-layout-chat-column)]">
          <h1 className="ui-type-hero font-medium text-text">
            {t("groups.empty.title")}
          </h1>
          <p className="mt-2 max-w-[56ch] ui-type-body text-text-secondary">
            {t("groups.empty.subtitle", { name: groupName })}
          </p>

          {/* 本次群聊的真实上下文：工作区 / 团队 / 成员数 */}
          <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1.5 ui-type-sub text-text-muted">
            <span className="flex min-w-0 items-center gap-1.5">
              <FolderTree className="h-3.5 w-3.5 shrink-0 text-hue-teal" />
              <span className="truncate">
                {workspaceName ?? t("chat.empty.noWorkspace")}
              </span>
            </span>
            <span aria-hidden className="text-text-muted/50">·</span>
            <span className="flex min-w-0 items-center gap-1.5">
              <Users className="h-3.5 w-3.5 shrink-0 text-accent" />
              <span className="truncate">{groupName}</span>
            </span>
            <span aria-hidden className="text-text-muted/50">·</span>
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="truncate">
                {t("groups.header.memberCount", { count: memberCount })}
              </span>
            </span>
          </div>

          {/* 起手式：四条面向团队协作的任务，颜色区分类型 */}
          {onSuggestion && (
            <div className="ui-stagger mt-7 grid w-full grid-cols-1 gap-2.5 @[560px]:grid-cols-2">
              {SUGGESTIONS.map(
                ({ icon: Icon, labelKey, descriptionKey, promptKey, hue }) => (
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
            {t("chat.empty.shortcutHintGroup")}
          </p>
        </div>
      </div>
    </div>
  );
}
