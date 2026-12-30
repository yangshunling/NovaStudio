import { Bot, Terminal } from "lucide-react";
import type { AgentInfo } from "@shared/contracts/agent";
import { EmptyState } from "../../ui/EmptyState";
import { ListItem, ListPane } from "../../ui/ListPane";
import { Pill } from "../../ui/Pill";
import { useT } from "../../../i18n";

export function AgentListPane({
  agents,
  selected,
  defaultAgentId,
  onSelect,
}: {
  agents: AgentInfo[];
  selected: AgentInfo | undefined;
  /** 当前生效的默认 Agent 执行器 id（行尾展示「默认」标记） */
  defaultAgentId?: string;
  onSelect: (id: string) => void;
}) {
  const t = useT();
  return (
    <ListPane title="Agent" count={agents.length}>
      {agents.length === 0 ? (
        <EmptyState
          size="compact"
          icon={<Terminal />}
          title={t("agents.empty.title")}
          description={t("agents.empty.desc")}
        />
      ) : (
        agents.map((agent) => (
          <ListItem
            key={agent.id}
            active={selected?.id === agent.id}
            icon={<Bot className="h-4 w-4" />}
            title={agent.displayName}
            subtitle={
              <span
                className={
                  agent.status.installed
                    ? "text-success"
                    : "text-error"
                }
              >
                {agent.status.installed
                  ? agent.status.version
                    ? t("agents.list.installedWithVersion", {
                        version: agent.status.version,
                      })
                    : t("agents.list.installed")
                  : t("agents.list.notInstalled")}
              </span>
            }
            trailing={
              agent.id === defaultAgentId ? (
                <Pill variant="accent">{t("agents.list.defaultBadge")}</Pill>
              ) : undefined
            }
            onClick={() => onSelect(agent.id)}
          />
        ))
      )}
    </ListPane>
  );
}
