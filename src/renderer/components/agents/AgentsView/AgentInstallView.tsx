import { useState } from "react";
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Copy,
  Download,
  RefreshCw,
  Terminal,
} from "lucide-react";
import type { AgentInfo } from "@shared/contracts/agent";
import { Button } from "../../ui/Button";
import { Pill } from "../../ui/Pill";
import { Collapsible } from "../../ui/Collapsible";
import { Spinner } from "../../ui/Spinner";
import { useT } from "../../../i18n";
import type { AgentInstallState } from "../useAgentInstall";
import {
  INSTALL_MIN_HEIGHT_CLASS,
  LOG_MAX_HEIGHT_CLASS,
  SECTION_CARD_CLASS,
} from "./form";

/**
 * 未安装态：安装引导卡片。
 *
 * 原则是「先安装、后配置」—— 这里不出现任何 URL / Key / 模型字段，
 * 安装并检测通过后，页面才切换到完整配置视图。
 */
export function AgentInstallView({
  agent,
  install,
  onDetect,
  detecting,
  onCopy,
}: {
  agent: AgentInfo;
  install: AgentInstallState;
  onDetect: () => void | Promise<void>;
  detecting: boolean;
  onCopy: () => void;
}) {
  const t = useT();
  const [manualOpen, setManualOpen] = useState(false);
  const installed = Boolean(install.installedVersion);
  const busy = install.installing || detecting;

  return (
    <div className={`mx-auto flex ${INSTALL_MIN_HEIGHT_CLASS} w-full max-w-2xl flex-col justify-center py-2`}>
      <section className={`overflow-hidden ${SECTION_CARD_CLASS}`}>
        <div className="flex flex-col items-center text-center">
          <span className="relative grid h-12 w-12 place-items-center text-text-muted">
            <Bot className="h-6 w-6" />
            <span className="absolute -bottom-1.5 -right-1.5 grid h-7 w-7 place-items-center rounded-full border border-border bg-surface ">
              {installed ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-success" />
              ) : (
                <Download className="h-3.5 w-3.5 text-accent" />
              )}
            </span>
          </span>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <h2 className="ui-type-heading text-text">
              {installed
                ? t("agents.install.doneTitle", { name: agent.displayName })
                : t("agents.install.title", { name: agent.displayName })}
            </h2>
            <Pill variant={installed ? "accent" : "error"}>
              {installed
                ? t("agents.install.pendingDetect")
                : t("agents.install.notInstalled")}
            </Pill>
          </div>

          <p className="mt-2 max-w-lg ui-type-body text-text-secondary">
            {t("agents.install.desc", { name: agent.displayName })}
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <Button
              variant="primary"
              loading={install.installing}
              icon={<Download className="h-4 w-4" />}
              onClick={() => void install.runInstall()}
              disabled={install.installing}
            >
              {install.installing
                ? t("agents.install.installing")
                : installed
                  ? t("agents.install.reinstall")
                  : t("agents.install.installNow")}
            </Button>
            <Button
              variant="ghost"
              icon={
                detecting ? (
                  <Spinner className="h-4 w-4" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )
              }
              onClick={() => void onDetect()}
              disabled={busy}
            >
              {t("agents.install.redetect")}
            </Button>
          </div>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <InstallStep
            index={1}
            title={t("agents.install.step1.title")}
            description={t("agents.install.step1.desc")}
            state={installed ? "done" : "active"}
          />
          <InstallStep
            index={2}
            title={t("agents.install.step2.title")}
            description={t("agents.install.step2.desc")}
            state={installed ? "done" : install.installing ? "active" : "pending"}
          />
          <InstallStep
            index={3}
            title={t("agents.install.step3.title")}
            description={t("agents.install.step3.desc")}
            state={installed ? "active" : "pending"}
          />
        </div>

        {install.error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-error/30 bg-error-bg px-3.5 py-3 text-left">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-error" />
            <div className="min-w-0">
              <p className="ui-type-note font-medium text-error">
                {t("agents.install.notCompleted")}
              </p>
              <p className="mt-0.5 ui-type-sub text-text-secondary">
                {install.error}
              </p>
            </div>
          </div>
        )}

        {(install.installing || install.log) && (
          <div className="mt-4 overflow-hidden rounded-xl border border-border bg-input-bg text-left">
            <div className="flex items-center justify-between border-b border-border px-3 py-2">
              <span className="ui-type-sub font-medium text-text-muted">
                {t("agents.install.output")}
              </span>
              {install.installing && (
                <span className="flex items-center gap-1.5 ui-type-sub text-accent">
                  <Spinner className="h-3 w-3" />
                  {t("agents.install.inProgress")}
                </span>
              )}
            </div>
            <pre className={`${LOG_MAX_HEIGHT_CLASS} overflow-auto whitespace-pre-wrap break-all px-3 py-2.5 ui-type-code text-text-secondary`}>
              {install.log || t("agents.install.preparing")}
            </pre>
          </div>
        )}

        {agent.installCommand ? (
          <div className="mt-4 rounded-xl border border-border bg-input-bg/50 px-3.5 py-3 text-left">
            <button
              type="button"
              aria-expanded={manualOpen}
              onClick={() => setManualOpen((value) => !value)}
              className="ui-press flex w-full items-center gap-1.5 ui-type-note text-text-muted transition-colors hover:text-text"
            >
              <Terminal className="h-3.5 w-3.5" />
              {t("agents.install.manualToggle")}
            </button>
            <Collapsible open={manualOpen}>
              <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-border bg-surface px-inset py-2">
                <code className="min-w-0 flex-1 truncate ui-type-code text-text">
                  {agent.installCommand}
                </code>
                <Button
                  variant="ghost"
                  size="xs"
                  icon={<Copy className="h-3.5 w-3.5" />}
                  onClick={onCopy}
                >
                  {t("agents.install.copy")}
                </Button>
              </div>
              <p className="mt-2 ui-type-sub text-text-muted">
                {t("agents.install.manualHint")}
              </p>
            </Collapsible>
          </div>
        ) : (
          <p className="mt-4 text-left ui-type-note text-text-muted">
            {t("agents.install.docsHint", { name: agent.displayName })}
          </p>
        )}
      </section>

      <p className="mt-3 text-center ui-type-sub text-text-muted">
        {t("agents.install.networkHint")}
      </p>
    </div>
  );
}

function InstallStep({
  index,
  title,
  description,
  state,
}: {
  index: number;
  title: string;
  description: string;
  state: "active" | "done" | "pending";
}) {
  return (
    <div
      className={`ui-press flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
        state === "active"
          ? "border-accent/40 bg-accent-soft/20"
          : "border-border bg-input-bg/50"
      }`}
    >
      <span
        className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border ui-type-sub font-medium ${
          state === "done"
            ? "border-success/30 text-success"
            : state === "active"
              ? "border-accent/40 text-accent"
              : "border-border text-text-muted"
        }`}
      >
        {state === "done" ? (
          <CheckCircle2 className="h-3.5 w-3.5" />
        ) : (
          index
        )}
      </span>
      <div className="min-w-0">
        <div className="ui-type-note font-medium text-text">{title}</div>
        <div className="mt-0.5 ui-type-sub text-text-muted">
          {description}
        </div>
      </div>
    </div>
  );
}
