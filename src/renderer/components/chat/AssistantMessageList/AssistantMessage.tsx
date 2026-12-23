import { useMemo } from "react";
import { MessagePrimitive, useAuiState } from "@assistant-ui/react";
import type {
  GroupDelegationMeta,
  GroupHandoffMeta,
  GroupMemberSnapshot,
} from "@shared/types";
import { ArrowDownRight, ArrowUpRight, Check } from "lucide-react";
import { selectEffectiveAgentId, useChatStore } from "../../../stores/chat";
import { GROUP_ASSISTANT } from "../../../lib/default-assistant";
import { useGroupMemberResolver } from "../../../hooks/useGroupMemberResolver";
import { useGroupMentionNames } from "../../../hooks/useGroupMentionNames";
import { RolePill } from "../../ui/RolePill";
import { AgentAvatar, EmployeeChatAvatar } from "../../ui/MessageAvatar";
import { useT } from "../../../i18n";
import { useFreshMessage } from "./user-system-messages";
import { useChatThread } from "./thread-context";
import {
  ASSISTANT_PART_COMPONENTS,
  GroupMentionNamesContext,
  ProcessAnalysisCard,
} from "./parts";
import {
  CopyMessageButton,
  RegenerateButton,
  WorkingIndicator,
} from "./message-actions";

/** 通用助手的分派消息正文：进行中状态或「@成员 + 理由」 */
function DelegationBody({ delegation }: { delegation: GroupDelegationMeta }) {
  const t = useT();
  const resolveMember = useGroupMemberResolver();
  if (delegation.state !== "assigned") {
    const label =
      delegation.state === "routing"
        ? t("groups.routing.pending")
        : t("groups.delegation.processing");
    return (
      <div
        className="flex items-center gap-2 ui-type-body text-text-muted"
        role="status"
      >
        <span
          className="ui-running-pulse flex h-2.5 shrink-0 items-end gap-[2px]"
          aria-hidden
        >
          <i />
          <i />
          <i />
        </span>
        <span>{label}</span>
      </div>
    );
  }
  const target = resolveMember(
    delegation.targetEmployeeId,
    delegation.targetSnapshot,
  );
  const name =
    target.status === "resolved"
      ? target.name
      : target.status === "loading"
        ? t("chat.employee.loading")
        : t("chat.employee.removed");
  const body = delegation.reason?.trim() || t("groups.delegation.takeOver");
  return (
    <div className="w-full break-words ui-type-prose text-text">
      <span className="nova-md-mention mr-1">@{name}</span>
      {body}
    </div>
  );
}

/** 智能组织：消息头上的层级流转标签（委派 / 汇报 / 交还） */
function HandoffLine({ handoff }: { handoff: GroupHandoffMeta }) {
  const t = useT();
  const isAssign = handoff.kind === "assign";
  const isReport = handoff.kind === "report";
  const color = isAssign
    ? "var(--c-accent)"
    : isReport
      ? "var(--c-success)"
      : "var(--c-text-secondary)";
  const label = isAssign
    ? handoff.from.employeeId === null
      ? t("org.handoff.assignCoordinator", {
          from: handoff.from.name,
          to: handoff.to?.name ?? "",
        })
      : t("org.handoff.assign", {
          from: handoff.from.name,
          to: handoff.to?.name ?? "",
        })
    : isReport
      ? t("org.handoff.report", {
          from: handoff.from.name,
          to: handoff.to?.name ?? "",
        })
      : t("org.handoff.complete", {
          from: handoff.from.name,
          to: handoff.to?.name ?? "",
        });
  const Icon = isReport ? ArrowUpRight : handoff.kind === "complete" ? Check : ArrowDownRight;
  return (
    <div
      className="flex w-fit items-center gap-1.5 rounded-lg border px-2.5 py-1 ui-type-note font-medium"
      style={{
        color,
        borderColor: `color-mix(in srgb, ${color} 28%, transparent)`,
        backgroundColor: `color-mix(in srgb, ${color} 10%, transparent)`,
      }}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>{label}</span>
    </div>
  );
}

export function AssistantMessage() {
  const t = useT();
  const agents = useChatStore((s) => s.agents);
  const agentId = useChatStore(selectEffectiveAgentId);
  const resolveMember = useGroupMemberResolver();
  /*
   * 只有团队群聊按消息上的 employeeId 区分回答者；
   * 普通会话固定由默认回答者（Claude 头像）展示，历史消息上的旧员工归属
   * 也不再影响显示。
   */
  const messageEmployeeId = useAuiState((s) => {
    const value = s.message.metadata.custom.employeeId;
    return typeof value === "string" || value === null ? value : undefined;
  });
  /** 消息上固化的发言者快照：员工被删除后仍能还原当时是谁 */
  const actorSnapshot = useAuiState((s) => {
    const value = (s.message.metadata.custom as { groupActor?: GroupMemberSnapshot })
      .groupActor;
    return value && typeof value === "object" ? value : undefined;
  });
  /*
   * 用消息级状态而不是某个 part 的状态：思考 / 调工具 / 写正文都算「在跑」。
   * 挂在 part 上时，只要当前正在产出思考块，正文 part 就处于完成态，
   * 提示语会时隐时现。消息级状态在整个回复结束前一直为 running。
   */
  const running = useAuiState((s) => s.message.status?.type === "running");
  const messageId = useAuiState((s) => s.message.id);
  const fresh = useFreshMessage();
  /** 群聊分派消息（合成）：通用助手正在分派 / 已指派 / 自己处理中 */
  const delegation = useAuiState((s) => {
    const value = (s.message.metadata.custom as { groupDelegation?: GroupDelegationMeta })
      .groupDelegation;
    return value && typeof value === "object" ? value : undefined;
  });
  /** 智能组织：本轮层级流转标签 */
  const handoff = useAuiState((s) => {
    const value = (s.message.metadata.custom as { groupHandoff?: GroupHandoffMeta })
      .groupHandoff;
    return value && typeof value === "object" ? value : undefined;
  });
  /** 群聊里给每条回复标出发言者姓名（IM 式身份标识） */
  const { isGroupChat, groupId: currentGroupId } = useChatThread();
  /** 正文高亮 @成员 用的姓名清单（含群聊固定成员 Claude，按姓名长度排序由插件处理） */
  const mentionNames = useGroupMentionNames(isGroupChat, currentGroupId);
  const member = useMemo(() => {
    if (!isGroupChat || !messageEmployeeId) return null;
    return resolveMember(messageEmployeeId, actorSnapshot);
  }, [isGroupChat, messageEmployeeId, actorSnapshot, resolveMember]);
  const employee =
    member?.status === "resolved"
      ? { name: member.name, role: member.role, avatar: member.avatar }
      : null;
  const responderName =
    member?.status === "resolved"
      ? member.name
      : member?.status === "loading"
        ? t("chat.employee.loading")
        : member?.status === "missing"
          ? t("chat.employee.removed")
          : GROUP_ASSISTANT.name;
  const responderRole =
    member?.status === "resolved"
      ? member.role
      : member
        ? undefined
        : GROUP_ASSISTANT.role;
  /*
   * 群聊回复把「过程」与「正文」拆开：思考、工具调用、子代理统一收进
   * 默认折叠的「过程分析」，消息流里只露出最终正文，避免多人同时作答时
   * 一屏全是过程卡片。签名只用 part 类型和下标拼成字符串，正文流式增长
   * 不会改变签名，外层消息不必跟着每个 token 重渲染。
   */
  const groupPartPlan = useAuiState((s) => {
    if (!isGroupChat) return "";
    let signature = "";
    s.message.content.forEach((part, index) => {
      if (
        part.type === "reasoning" ||
        part.type === "tool-call" ||
        (part.type === "data" && part.name === "novaSubagents")
      ) {
        signature += `p${index},`;
      } else if (part.type === "text") {
        signature += `t${index},`;
      } else {
        signature += `v${index},`;
      }
    });
    return signature;
  });
  const { processIndices, bodyIndices, otherIndices } = useMemo(() => {
    const processIndices: number[] = [];
    const bodyIndices: number[] = [];
    const otherIndices: number[] = [];
    for (const token of groupPartPlan.split(",")) {
      if (!token) continue;
      const index = Number(token.slice(1));
      if (token[0] === "p") processIndices.push(index);
      else if (token[0] === "t") bodyIndices.push(index);
      else otherIndices.push(index);
    }
    return { processIndices, bodyIndices, otherIndices };
  }, [groupPartPlan]);

  return (
    <MessagePrimitive.Root
      className={`group/message relative mx-auto ${
        isGroupChat ? "mb-6" : "mb-4"
      } max-w-[var(--c-layout-content)] last:mb-0 ${
        fresh ? "ui-msg-in" : ""
      }`}
    >
      {employee ? (
        <EmployeeChatAvatar
          employee={employee}
          className="ui-chat-avatar-left"
        />
      ) : isGroupChat && messageEmployeeId ? (
        <EmployeeChatAvatar
          employee={{ name: "", avatar: null }}
          className="ui-chat-avatar-left"
        />
      ) : (
        <AgentAvatar
          agents={agents}
          agentId={agentId}
          className="ui-chat-avatar-left"
        />
      )}
      {/* 同一回复内的 part 间距统一由 gap 控制，part 自身不再带下边距，
          否则「最后一块是什么」会改变消息尾部的留白。 */}
      <div className="flex w-full min-w-0 flex-col gap-2">
        {isGroupChat && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="ui-type-item font-semibold leading-tight text-text">
              {responderName}
            </span>
            {responderRole && (
              <RolePill role={responderRole} maxWidth="max-w-48" />
            )}
          </div>
        )}
        {isGroupChat && handoff && <HandoffLine handoff={handoff} />}
        {delegation ? (
          <DelegationBody delegation={delegation} />
        ) : isGroupChat ? (
          <GroupMentionNamesContext.Provider value={mentionNames ?? null}>
            {processIndices.length > 0 && (
              <ProcessAnalysisCard indices={processIndices} running={running} />
            )}
            {bodyIndices.map((index) => (
              <MessagePrimitive.PartByIndex
                key={`body-${index}`}
                index={index}
                components={ASSISTANT_PART_COMPONENTS}
              />
            ))}
            {otherIndices.map((index) => (
              <MessagePrimitive.PartByIndex
                key={`other-${index}`}
                index={index}
                components={ASSISTANT_PART_COMPONENTS}
              />
            ))}
            {/* 固定在整条回复末尾：不论是思考、工具调用还是正文流式，只要没结束就一直在 */}
            {running && <WorkingIndicator />}
            {/* 群聊（数字团队）不显示复制 / 重新生成操作 */}
          </GroupMentionNamesContext.Provider>
        ) : (
          <>
            <MessagePrimitive.Parts components={ASSISTANT_PART_COMPONENTS} />
            {/* 固定在整条回复末尾：不论是思考、工具调用还是正文流式，只要没结束就一直在 */}
            {running && <WorkingIndicator />}
            {/* 回复结束后才出现：流式复制到一半的文本没有意义 */}
            {!running && (
              <div className="flex items-center gap-1">
                <CopyMessageButton title={t("chat.messages.copyAnswerTitle")} />
                <RegenerateButton messageId={messageId} />
              </div>
            )}
          </>
        )}
      </div>
    </MessagePrimitive.Root>
  );
}
