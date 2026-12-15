/**
 * 运行时目录
 *
 * 会话与员工的运行时都落在同一个根目录下：
 *
 *   ~/.novastudio/runtime/<sessionId>/   聊天会话
 *   ~/.novastudio/runtime/<employeeId>/  工作流 / 自动化使用的员工运行时
 *
 * 两类 id 都是 UUID，不会冲突。
 */

import { join } from "path";
import { DATA_DIR } from "./paths";

/** 运行时根目录：~/.novastudio/runtime/ */
export const RUNTIME_ROOT = join(DATA_DIR, "runtime");
