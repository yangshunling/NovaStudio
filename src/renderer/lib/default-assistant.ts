/**
 * 默认回答者（通用助手）的展示文案。
 *
 * 普通会话固定由通用助手回答；团队群聊里它也是固定在场、负责路由与兜底的
 * 成员。名称与副标题集中在这里，供群聊选择器、消息列表与自动化任务表单共用，
 * 避免多处文案不一致。
 *
 * 群聊里以成员身份展示：名称 Claude，岗位「通用助手」。
 */

import { t } from "../i18n";

export const DEFAULT_ASSISTANT: {
  readonly name: string;
  readonly detail: string;
} = {
  get name() {
    return t("assets.emp.defaultAssistantName");
  },
  get detail() {
    return t("assets.emp.defaultAssistantDetail");
  },
};

export const GROUP_ASSISTANT: {
  readonly name: string;
  readonly role: string;
} = {
  get name() {
    return t("groups.members.fixedName");
  },
  get role() {
    return t("groups.members.fixedRole");
  },
};
