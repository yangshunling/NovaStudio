import { Bot, RefreshCw, RotateCw, Save } from "lucide-react";
import type { AgentInfo } from "@shared/contracts/agent";
import { Button } from "../../ui/Button";
import { Pill } from "../../ui/Pill";
import { PageHeader } from "../../ui/Page";
import { Spinner } from "../../ui/Spinner";
import { useT } from "../../../i18n";
import { CLAUDE_ID } from "./form";

export function AgentsPageHeader({
  selected,
  loading,
  dirty,
  saveState,
  detecting,
  installing,
  defaultAgentName,
  onDetect,
  onDiscard,
  onSave,
  onReload,
}: {
  selected: AgentInfo | undefined;
  loading: boolean;
  dirty: boolean;
  saveState: "idle" | "saving" | "saved" | "error";
  detecting: boolean;
  installing: boolean;
  /** 当前默认 Agent 执行器的展示名；顶部只展示是谁，切换在右侧信息卡里 */
  defaultAgentName?: string;
  onDetect: () => Promise<void>;
  onDiscard: () => Promise<void>;
  onSave: () => Promise<void>;
  onReload: () => Promise<void>;
}) {
  const t = useT();
  /** 是否支持本机配置编辑（当前只有 Claude 有配置表单，其余 Agent 为只读信息页） */
  const editable = selected?.id === CLAUDE_ID;
  return (
    <PageHeader
      title={t("agents.page.title")}
      badge={
        selected && !selected.status.installed ? (
          <Pill variant="error">{t("agents.status.notInstalled")}</Pill>
        ) : selected && !editable ? (
          <Pill variant="success">{t("agents.list.installed")}</Pill>
        ) : loading ? (
          <Pill variant="neutral">{t("agents.status.loading")}</Pill>
        ) : dirty && saveState === "error" ? (
          <Button
            variant="dangerLink"
            size="xs"
            onClick={() => void onSave()}
          >
            {t("agents.status.saveFailedRetry")}
          </Button>
        ) : saveState === "saving" ? (
          <Pill variant="neutral">{t("agents.status.saving")}</Pill>
        ) : dirty ? (
          <Pill variant="accent">{t("agents.status.unsaved")}</Pill>
        ) : (
          <Pill variant="neutral">{t("agents.status.synced")}</Pill>
        )
      }
      icon={<Bot className="h-4 w-4" />}
      actions={
        <div className="flex items-center gap-2">
          {/* 顶部展示当前默认 Agent 执行器是谁；切换开关在右侧 Agent 信息卡里 */}
          {defaultAgentName && (
            <span className="mr-1 flex items-center gap-1.5 ui-type-note text-text-muted">
              <span>{t("settings.general.defaultAgent.label")}</span>
              <span className="font-medium text-text">{defaultAgentName}</span>
            </span>
          )}
          <Button
            variant="ghost"
            size="sm"
            icon={
              detecting ? (
                <Spinner className="h-3.5 w-3.5" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )
            }
            onClick={onDetect}
            disabled={detecting || installing}
          >
            {t("agents.action.detect")}
          </Button>
          {/* 先安装、后配置：未安装时不出现任何配置操作；只读 Agent 也没有保存 / 刷新配置 */}
          {editable && selected?.status.installed && (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void onDiscard()}
                disabled={
                  !dirty || loading || saveState === "saving"
                }
              >
                {t("agents.action.discard")}
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<Save className="h-3.5 w-3.5" />}
                loading={saveState === "saving"}
                onClick={() => void onSave()}
                disabled={!dirty || loading}
              >
                {t("agents.action.save")}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={
                  loading ? (
                    <Spinner className="h-3.5 w-3.5" />
                  ) : (
                    <RotateCw className="h-3.5 w-3.5" />
                  )
                }
                onClick={onReload}
                disabled={
                  loading ||
                  saveState === "saving" ||
                  selected?.id !== CLAUDE_ID
                }
              >
                {t("agents.action.refresh")}
              </Button>
            </>
          )}
        </div>
      }
    />
  );
}
