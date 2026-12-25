/**
 * Issues IPC：只做参数转发
 *
 * 校验、状态流转、会话清理、推送与执行触发都在 ../issues/service.ts；
 * 本文件不再放业务规则，避免同一套规则在 IPC 层再维护一遍。
 */

import type { IssueService } from "../../issues/service";
import { handle } from "../register";

export function registerIssueHandlers(service: IssueService): void {
  handle("issues:list", () => service.list());

  handle("issues:events", ({ id }) => service.events(id));

  handle("issues:comments", ({ id }) => service.comments(id));

  handle("issues:comment", ({ id, content }) => service.comment(id, content));

  handle("issues:create", (input) => service.create(input));

  handle("issues:update", (input) => service.update(input));

  handle("issues:assign", ({ id, employeeId }) =>
    service.assign(id, employeeId),
  );

  handle("issues:delete", ({ id }) => service.delete(id));

  handle("issues:retry", ({ id }) => service.retry(id));

  handle("issues:stop", ({ id }) => service.stop(id));

  handle("issues:verify", ({ id }) => service.verify(id));
}
