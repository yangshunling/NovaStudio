/**
 * 聊天身份常量
 *
 * 「通用助手」是“不绑定数字员工”这一状态的外显名称，属于宿主概念，
 * 不属于任何具体 Agent。放在 agents 根目录，聊天运行时与 provider 都可以
 * 引用，而不会反向依赖 sessions/runtime（避免注册表 ↔ 会话运行时循环依赖）。
 */

/** 普通会话里默认回答者的名称（岗位概念） */
export const BASE_CHAT_NAME = "通用助手";

/** 团队群聊里协调者的成员名；其岗位仍是通用助手 */
export const GROUP_ASSISTANT_NAME = "Claude";
