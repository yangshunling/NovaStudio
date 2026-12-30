/**
 * 迁移注册表
 *
 * 新增结构变更时：在 migrations/ 下新增 `00N-<name>.ts`，导出 Migration，
 * 然后按版本顺序追加到 MIGRATIONS 数组末尾即可；不要在已发布迁移上改语义。
 */

import { initialMigration } from "./001-initial";
import { memoryMigration } from "./002-memory";
import { dropKnowledgeSearchMigration } from "./003-drop-knowledge-search";
import { groupsMigration } from "./004-groups";
import { groupRuntimeDefaultsMigration } from "./005-group-runtime-defaults";
import { plainChatDefaultAnswererMigration } from "./006-plain-chat-default-answerer";
import { messagePreviewMigration } from "./007-message-preview";
import { usageGroupSourceMigration } from "./008-usage-group-source";
import { groupCharterMigration } from "./009-group-charter";
import { organizationMigration } from "./010-organization";
import { dropDefaultOrgMigration } from "./011-drop-default-org";
import { defaultCompanyMigration } from "./012-default-company";
import { groupPinnedMigration } from "./013-group-pinned";
import { groupTypeMigration } from "./014-group-type";
import { renameIssuesMigration } from "./015-rename-automation-to-issues";
import { issueNumberMigration } from "./016-issue-number";
import { legacyIssueEmployeeMigration } from "./017-legacy-issue-employee";
import { issueEmployeeNameMigration } from "./018-issue-employee-name";
import { issueEventsMigration } from "./019-issue-events";
import { issueCommentsMigration } from "./020-issue-comments";
import { sessionEffortMigration } from "./021-session-effort";
import { employeeRuntimeMigration } from "./022-employee-runtime";
import { workflowRunLabelBaseMigration } from "./023-workflow-run-label-base";
import type { Migration } from "./types";

export const MIGRATIONS: readonly Migration[] = [
  initialMigration,
  memoryMigration,
  dropKnowledgeSearchMigration,
  groupsMigration,
  groupRuntimeDefaultsMigration,
  plainChatDefaultAnswererMigration,
  messagePreviewMigration,
  usageGroupSourceMigration,
  groupCharterMigration,
  organizationMigration,
  dropDefaultOrgMigration,
  defaultCompanyMigration,
  groupPinnedMigration,
  groupTypeMigration,
  renameIssuesMigration,
  issueNumberMigration,
  legacyIssueEmployeeMigration,
  issueEmployeeNameMigration,
  issueEventsMigration,
  issueCommentsMigration,
  sessionEffortMigration,
  employeeRuntimeMigration,
  workflowRunLabelBaseMigration,
];

export { runMigrations } from "./runner";
