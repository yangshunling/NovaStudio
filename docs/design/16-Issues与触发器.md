# 16 Issues与触发器

## 1. 目的与边界

本层覆盖两类后台运行：

1. **Issues（侧栏名称「Issues」）**：用户录入自然语言指令创建 Issue，创建后停留在「待指派」不执行；从组织中选择数字员工或通用助手（Claude）指派后，后台执行器立即创建会话并执行；
2. **触发器**：按时间规则自动启动工作流。

两者都复用已有基础设施：

- Issues 复用会话 / AgentService；
- 触发器复用工作流运行器。

---

# 第一部分：Issues

## 2. 模型

```ts
export type IssueStatus = "pending" | "running" | "review" | "completed" | "failed";

export interface Issue {
  id: string;
  /** 递增工单号（从 1 开始），界面以 `#N` 展示 */
  number: number;
  prompt: string;
  projectId: string;
  agentId: string;
  /**
   * 指派的执行人；null 表示尚未指派（待指派），不会被执行；
   * 保留值 `general-assistant`（GENERAL_ASSISTANT_EMPLOYEE_ID）表示通用助手（Claude）
   */
  employeeId: string | null;
  /**
   * 执行人姓名快照（仅数字员工写入；通用助手按保留值渲染，不落快照）。
   * 员工被删除 / 改名后用于卡片与详情的展示兜底，不参与调度判断。
   */
  employeeName: string | null;
  status: IssueStatus;
  sessionId: string | null;
  createdAt: number;
  startedAt: number | null;
  completedAt: number | null;
  error: string | null;
}
```

数据库表：`issues`（见 05），`number` 由 `016-issue-number` 迁移补齐（历史数据按创建时间回填，新 Issue 取当前最大值 + 1）；`employee_name` 由 `018-issue-employee-name` 迁移补齐并按当前员工表回填。「待指派」不新增状态值：`pending` 且 `employeeId = NULL` 即待指派。指派 / 创建时写入 `employeeName` 快照，执行开始时按实际员工名刷新一次。

### 2.1 生命周期事件

`issue_events`（迁移 `019-issue-events`）只追加记录 Issue 全链路：

- 类型：`created`（创建）、`updated`（描述 / 工作区 / 执行人变更）、`assigned`（指派 / 重新指派）、`started`（开始执行）、`completed`（任务完成）、`failed`（执行失败）、`stopped`（手动停止）、`retried`（重新执行）、`commented`（评论）、`verified`（验证通过并归档）；
- 字段：`seq`（自增排序）、`issue_id`、`type`、`actor_type`（user / system / employee）、`actor_id` / `actor_name`（执行人快照）、`payload_json`（变更前后值、错误、耗时、退出码、会话等）、`created_at`；
- 写入统一走 `src/main/issues/events.ts`（写库 + 推送 `issues:event`），记录失败只记日志，不影响 Issue 状态流转；
- 详情抽屉生命周期时间线通过 `issues:events` 拉取并订阅 `issues:event` 实时追加；执行过程收进完成 / 失败 / 停止节点的「详情」弹窗；历史 Issue 按 `created_at / started_at / completed_at` 回填最小链路。

### 2.2 评论与续跑

`issue_comments`（迁移 `020-issue-comments`）记录用户在执行结束后补充的修改意见：

- 仅执行结束（review 待处理 / failed）且已有执行人时允许评论（`canCommentIssue`）；已完成（completed）已归档不可再评论；
- 发表评论（`issues:comment`）后：写入评论 → 记录 `commented` 生命周期事件 → 条件更新 Issue 回 `pending`（保留 `sessionId`）→ 推送 → 执行器立即续跑；
- 执行器读取未消费评论（`consumed_at IS NULL`）并标记消费：复用原会话 `sessionId` 继续对话，Agent 基于完整历史上下文修改；旧会话不存在时退回新会话并把原任务与评论合并为指令；
- 续跑期间状态回到 `running`，完成后再次进入 `review / failed`，可以继续评论；删除 Issue 时一并清理评论与生命周期事件。

### 2.3 待处理与验证归档

- 执行成功（退出码 0）进入 `review`（待处理：执行完成待验证），与失败 / 停止一起归入看板「待处理」列；
- 待处理（review）可评论续跑，或点击「验证通过」（`issues:verify`）归档为 `completed` 并记录 `verified` 事件；
- `completed` 为终态归档：不可编辑 / 指派 / 重试 / 评论 / 删除，仅可查看生命周期与执行过程；
- 失败态保留重试、重新指派、评论续跑与删除能力。

---

## 3. 执行器与领域服务

文件：`src/main/issues/runner.ts`、`src/main/issues/service.ts`
规则：`src/shared/issue-policy.ts`

Issues 没有定时调度，也没有轮询定时器：只有用户指派（或在创建/编辑时直接指派）后才执行。

- `service.ts`：所有用例（list / create / update / assign / delete / retry / stop）的校验、执行人解析与姓名快照写入、旧会话清理、状态流转、推送与触发执行；状态条件更新（`updateIssueIfStatus`）防止检查后被并发改状态覆写。
- `runner.ts`：只负责执行。`run(issue)` 立即异步执行一个已满足 `isIssuePickupReady` 的 Issue；`start()` 在应用启动时把遗留 `running` 置为 `failed` 并补跑已指派的 `pending` Issue；`stopIssue(id)` / `stop()` 负责手动停止与退出中断。
- `handlers/issues.ts`：只做 IPC 参数转发，不再写业务规则。

已指派的 Issue 全部并行执行，不设并发上限。状态全部收在 `createIssueRunner` / `createIssueService` 闭包里，生命周期由装配层 `ipc/index.ts` 掌握。

### 3.4 遗留 Issue 恢复

```ts
function recoverStuckIssues(): void {
  for (const issue of listIssues(ctx)) {
    if (issue.status !== "running") continue;
    patchIssue(issue.id, {
      status: "failed",
      error: "应用已退出，执行被中断",
      completedAt: Date.now(),
    });
  }
}
```

子进程随应用退出一同结束，启动瞬间不可能真的有 Issue 在跑；不清理会永远停在「执行中」列。

---

## 4. 执行

### 4.1 `runIssue`

```ts
async function runIssue(issue) {
  running.add(issue.id);
  try {
    await execute(issue);
  } catch (err) {
    // 用户已停止 / 应用退出：状态已由 stopIssue 写入或交给下次启动恢复，不覆写
    if (!stopping.has(issue.id)) {
      // 任何未预期异常都必须落到 failed，绝不能把 Issue 留在 running
      try {
        patchIssue(issue.id, { status: "failed", error: String(err), completedAt: Date.now() });
      } catch {
        console.warn("[issues] Issue 收尾失败：", err);
      }
    }
  } finally {
    running.delete(issue.id);
    stopping.delete(issue.id);
  }
}
```

**同步登记 `running`**：避免重入重复拾取。

### 4.2 `execute`

```ts
async function execute(issue) {
  if (stopped || stopping.has(issue.id)) return;
  patchIssue(issue.id, { status: "running", startedAt: Date.now() });

  const project = getProject(ctx, issue.projectId);
  if (!project) throw new Error("项目不存在");

  const cwd = agentService.resolveCwd(project.cwd, getSetting(ctx, "defaultCwd"));

  // 通用助手（general-assistant 保留值）使用 Agent 全局配置，不绑定数字员工；
  // 数字员工指派时已校验，排队期间可能被停用 / 删除，运行前再确认一次
  let employee = null;
  if (!isGeneralAssistantEmployeeId(issue.employeeId)) {
    employee = issue.employeeId ? getDigitalEmployee(ctx, issue.employeeId) : null;
    if (!employee) throw new Error("Issue 指派的数字员工已不存在，请重新指派");
    if (!employee.enabled) throw new Error(`数字员工「${employee.name}」已停用，请启用后重试`);
  }

  // 创建会话（复用对话基础设施），source 固定为 issue，不进入会话列表。
  // 消息计数由消息落库后的 recountSessionMessages 维护，不再手写 countDelta。
  const session = createSession(
    ctx, issue.agentId, issue.projectId, cwd,
    issue.prompt.slice(0, 40), null, "issue", employee?.id ?? null,
  );
  patchIssue(issue.id, { sessionId: session.id });

  // 与聊天一致：按执行人物化运行时（配置目录 / MCP / 技能 / 系统提示词）
  let run;
  try {
    run = await prepareSessionChatRun(session, employee);
  } catch (err) {
    throw new Error(`会话运行环境准备失败：${errorMessage(err)}`);
  }
  if (run.configDir) setSessionConfigDir(ctx, session.id, run.configDir);
  if (run.warnings.length > 0) console.warn("[issues] 会话运行时警告：\n" + run.warnings.join("\n"));

  // 准备阶段可能持续数秒：期间用户点了停止或应用退出，直接放弃本轮（尚未拉起 Agent）
  if (stopped || stopping.has(issue.id)) {
    return;
  }

  // 发言者前缀只加在送入 CLI 的上下文里，落库仍是用户原始指令
  const speaker = employee?.name ?? BASE_CHAT_NAME;
  const contextPrompt = issue.prompt.startsWith(`@${speaker}`)
    ? issue.prompt
    : issue.prompt.trim() ? `@${speaker} ${issue.prompt}` : `@${speaker}`;

  const outcome = await agentService.run({
    sessionId: session.id,
    prompt: issue.prompt,
    contextPrompt,
    cwd,
    // 无人值守：显式 bypassPermissions，并关闭交互式授权
    permissionMode: HEADLESS_PERMISSION_MODE,
    interactivePermissions: false,
    employeeId: employee?.id ?? null,
    // 数字员工运行时定义：执行器 / 模型 / 推理档位跟随员工（空则沿用会话 / 默认 Agent）；
    // 通用助手（employee 为空）不覆盖，沿用 Issue 会话绑定的 agentId
    ...(employee
      ? {
          agentId: employee.agentId?.trim() || defaultAgentId(),
          ...(employee.model?.trim() ? { model: employee.model.trim() } : {}),
          ...(employee.reasoningEffort?.trim()
            ? { effort: employee.reasoningEffort.trim() }
            : {}),
        }
      : {}),
    shouldCancel: () => stopped || stopping.has(issue.id),
    ...(run.env ? { env: run.env } : {}),
    ...(run.envRemove ? { envRemove: run.envRemove } : {}),
    extraArgs: run.extraArgs,
    ...(run.systemPrompt ? { opts: { systemPrompt: run.systemPrompt } } : {}),
  });
  flushEvents();

  // 用户已手动停止：状态在 stopIssue 里已落库，这里不再覆写
  if (stopping.has(issue.id)) return;

  if (!outcome.ok) throw new Error(outcome.error ?? "运行失败");

  // 被动中断（非用户发起）同样属于失败
  if (outcome.aborted) {
    patchIssue(issue.id, { status: "failed", error: "已手动停止", completedAt: Date.now() });
    return;
  }

  // 消息计数由 AgentService 落库后 recountSessionMessages 维护
  emit("agent:done", { sessionId: session.id, exitCode: outcome.exitCode, duration: outcome.duration });

  patchIssue(issue.id, outcome.exitCode === 0
    ? { status: "completed", completedAt: Date.now() }
    : { status: "failed", error: `退出码 ${outcome.exitCode}`, completedAt: Date.now() });
}
```

运行时准备失败会包装为「会话运行环境准备失败」错误落到 failed，运行时 warnings 只记日志；准备阶段放弃时直接返回，不需要回滚消息计数（会话尚无消息，计数始终由 `recountSessionMessages` 按消息表维护）。

### 4.3 状态语义

| 状态 | 含义 | 会被自动拾取吗 |
|---|---|---|
| `pending` + `employeeId = NULL` | 待指派（创建后未指派） | 否 |
| `pending` + `employeeId = general-assistant` | 已指派给通用助手（Claude），等待拾取 | 是 |
| `pending` + 其他 `employeeId` | 已指派给数字员工，等待拾取 | 是 |
| `running` | 执行中 | 否 |
| `review` | 执行成功，待验证 | 否 |
| `failed` | 失败 / 超时 / 手动停止 | 否 |

**关键约定**：Issue 一旦被拾取就必须离开 `running`。成功 → review（待处理待验证）；失败 / 超时 / 启动失败 / 用户停止 → failed。review / failed 停留等待手动评论续跑、重试或验证通过；未指派的 pending 永远不会被执行。

---

## 5. IPC

| 通道 | 行为 |
|---|---|
| `issues:list` | 列出 Issue（倒序） |
| `issues:create` | 校验 prompt / project / agent → 执行人选填（不传 / null 则 `employeeId = null` 待指派；传了则校验存在且启用并写姓名快照）→ 创建 pending → 推送；已指派时 `runner.run(issue)` 立即执行 |
| `issues:update` | 仅 pending 且未指派可编辑：校验 prompt / project → 更新描述、工作区与可选执行人（写快照）→ 推送；已指派时 `runner.run(issue)` 立即执行；状态不符返回 null |
| `issues:assign` | 已完成 / 运行中不可指派；通用助手直接使用保留值 `general-assistant`；数字员工校验存在且启用 → 清理旧会话（失败重新指派时）→ 条件更新写入 `employeeId`/`employeeName` 并重置为 pending → 推送 → `runner.run(issue)` 立即执行 |
| `issues:delete` | 运行中不允许删除；清理关联会话、CLI 侧数据与运行时目录；条件删除非 running 行 |
| `issues:retry` | 只允许 failed → 清理旧会话 → 条件更新重置 pending（保留原 `employeeId`/`employeeName`）→ 推送 → `runner.run(issue)`；未指派的历史 Issue 回到待指派 |
| `issues:verify` | 只允许 review → 条件更新为 completed 归档并记录 `verified` 事件；completed 后不可再修改 / 删除 / 评论 / 重试 |
| `issues:stop` | `runner.stopIssue(id)`（仅 running） |

### 5.1 指派

```ts
handle("issues:assign", async ({ id, employeeId }) => {
  const issue = getIssue(getDbContext(), id);
  if (!issue || issue.status === "running") return false;
  if (!employeeId) throw new Error(t("issues.error.employeeRequired"));

  // 通用助手（Claude）使用保留 id；数字员工校验存在且启用
  let resolvedEmployeeId: string;
  if (isGeneralAssistantEmployeeId(employeeId)) {
    resolvedEmployeeId = GENERAL_ASSISTANT_EMPLOYEE_ID;
  } else {
    const employee = getDigitalEmployee(getDbContext(), employeeId);
    if (!employee) throw new Error(t("issues.error.employeeNotFound"));
    if (!employee.enabled) {
      throw new Error(t("issues.error.employeeDisabledSelect", { name: employee.name }));
    }
    resolvedEmployeeId = employee.id;
  }

  if (issue.sessionId) await cleanupIssueSession(service, issue);

  updateIssue(getDbContext(), id, {
    employeeId: resolvedEmployeeId,
    status: "pending",
    sessionId: null,
    startedAt: null,
    completedAt: null,
    error: null,
  });

  // 指派即开始执行（实际实现位于 issues/service.ts）
  runner.run(updated);

  const updated = getIssue(getDbContext(), id);
  if (updated) push("issues:updated", updated);
  return true;
});
```

### 5.2 重试

```ts
handle("issues:retry", async ({ id }) => {
  const issue = getIssue(getDbContext(), id);
  if (!issue) return false;
  if (issue.status === "running" || issue.status === "pending") return false;

  await cleanupIssueSession(service, issue);

  updateIssue(getDbContext(), id, {
    status: "pending",
    sessionId: null,
    startedAt: null,
    completedAt: null,
    error: null,
  });

  // 已有执行人的 Issue 立即回到 running；未指派（历史数据）则回到「待指派」
  if (isIssuePickupReady(updated)) runner.run(updated);
  const updated = getIssue(getDbContext(), id);
  if (updated) push("issues:updated", updated);
  return true;
});
```

### 5.3 停止

```ts
stopIssue(issueId): boolean {
  const issue = getIssue(ctx, issueId);
  if (!issue || issue.status !== "running") return false;

  stopping.add(issueId);            // 先登记，防止执行结束覆写
  if (issue.sessionId) agentService.abort(issue.sessionId);
  patchIssue(issueId, { status: "failed", error: "已手动停止", completedAt: Date.now() });
  return true;
}
```

---

## 6. UI

`components/issues/IssuesView.tsx`：

- 看板四列：待指派 / 执行中 / 待处理（执行成功待验证与失败 / 停止）/ 已完成（验证通过归档）；待处理列与完成列默认各显示 30 条，可「加载更多」；
- 新建 / 编辑 Issue 弹框：Issue 描述、指定工作区、指派数字员工（选填，可选暂不指派 / 通用助手 / 已启用数字员工，支持搜索）；Issue 记录的 Agent 固定为 `claude`（`ISSUE_AGENT_ID = "claude"`），不可选——实际执行时数字员工轮次按员工运行时定义覆盖执行器 / 模型 / 推理档位（为空取默认 Agent 执行器），通用助手沿用 `claude`；不指派则创建后停留在「待指派」列，指派则立即开始执行；支持 `Ctrl/Cmd+Enter` 提交，有未保存内容时关闭会确认丢弃；
- 指派弹框（`IssueAssignModal`）：顶部固定展示通用助手（`Claude · 通用助手`），其后展示全部数字员工（内部 = `orgUnitId` 非空、外部 = `orgUnitId` 为空），内部员工附带所属部门名称；支持按姓名 / 职位 / 部门搜索（通用助手同样参与搜索）；停用员工展示但不可选；确认后调用 `issues:assign` 并立即开始执行；
- Issue 卡片：顶部工单号与状态、错误、底栏工作区与执行人标签及时间；没有单独的「指派」按钮，点击待指派占位标签即可指派，仅失败态可点击执行人标签重新指派，已完成只展示执行人不可再指派；待指派（未指派）卡片顶栏提供编辑 / 删除；失败 / 已完成可重试；执行中可停止（停止前二次确认、显示旋转图标与停止按钮、不可删除）；可删除 / 查看详情；待指派（未指派）/ 完成 / 失败态的操作按钮常显；
- 详情抽屉：展示 Issue 元信息（prompt / 项目 / Agent / 数字员工 / 时间 / 错误）与实时/历史消息回放；执行中或本次运行期间产生的消息从 chat store 消息桶读取并自动跟随（用户上翻后暂停），非本次运行期间的 Issue 回落 `ipc.getSession(sessionId)` 读盘并处理失败重试；抽屉内可直接重试 / 停止 / 删除；
- Issue 执行创建的会话 `source='issue'`，只服务 Issue 详情，不进入会话列表；删除 / 重试 Issue 时同步清理会话、CLI 侧数据与运行时目录。
- Issue 状态变化通过 `issues:updated` 推送；`stores/issues.ts` 收到 `running` 且带 `sessionId` 时在 chat store 初始化消息桶（含用户消息）并置 `streamingBySession=true`，完成 / 失败时复位流式标记并清理该会话的授权询问。

组件：

- `BoardColumn.tsx`
- `IssueCard.tsx`
- `IssueCreateModal.tsx`
- `IssueAssignModal.tsx`
- `IssueDetailDrawer.tsx`

---

# 第二部分：触发器

## 7. 模型

```ts
export type WorkflowTriggerSchedule =
  | { kind: "daily"; time: string }                    // HH:mm
  | { kind: "weekly"; time: string; weekdays: number[] } // 0=周日..6=周六
  | { kind: "interval"; minutes: number };

export interface WorkflowTrigger {
  id: string;
  title: string;
  description: string;
  schedule: WorkflowTriggerSchedule;
  enabled: boolean;
  lastFiredAt: number | null;
  nextFireAt: number | null;
  lastError: string | null;
  createdAt: number;
  updatedAt: number;
}
```

多对多绑定：

```ts
export interface WorkflowTriggerBinding {
  triggerId: string;
  workflowId: string;
}
```

---

## 8. 定时规则

文件：`src/shared/trigger-schedule.ts`

时间统一按本机时区解释（不引入 cron）：用户配置「每天 09:00」即本机 09:00。

### 8.1 清洗

```ts
normalizeTriggerSchedule(raw) {
  if (raw.kind === "weekly") {
    const time = isValidTriggerTime(raw.time) ? raw.time : "09:00";
    const days = 合法 0-6 的整数;
    return { kind: "weekly", time, weekdays: days.length ? sortWeekdays(days) : [1,2,3,4,5] };
  }
  if (raw.kind === "interval") {
    const minutes = 有限数值 ? clamp(1, 1440, round(raw.minutes)) : 60;
    return { kind: "interval", minutes };
  }
  return { kind: "daily", time: 合法 ? raw.time : "09:00" };
}
```

- 损坏 / 缺字段回退「每天 09:00」；
- weekly 无有效星期回退工作日（周一到周五）；
- interval 接受数值或数值字符串，空串 / null / 非有限值回退 60 分钟，合法值四舍五入后夹在 1–1440 分钟。

### 8.2 下次触发

```ts
nextTriggerFireAt(schedule, from = Date.now()): number {
  if (interval) return from + minutes * 60_000;

  const [hour, minute] = schedule.time.split(":").map(Number);

  if (daily) {
    const today = new Date(from); today.setHours(hour, minute, 0, 0);
    if (today > from) return today;
    const tomorrow = ...; return tomorrow;
  }

  // weekly：最多看 8 天
  for (let offset = 0; offset <= 7; offset++) {
    const candidate = new Date(from); candidate.setDate(candidate.getDate() + offset);
    candidate.setHours(hour, minute, 0, 0);
    if (weekdays.includes(candidate.getDay()) && candidate > from) return candidate;
  }
  return from + 7 天; // 理论不可达
}
```

**严格晚于 `from`**：到点那一刻不会再次命中。

### 8.3 摘要

```ts
describeTriggerSchedule(schedule) {
  interval: `每隔 N 分钟` 或 `每隔 N 小时`
  daily: `每天 HH:mm`
  weekly: `每周（周一、周三）HH:mm`
}
```

- 星期展示顺序：周一在前，周日最后；
- 去重、排序。

---

## 9. 调度器

文件：`src/main/workflow/trigger-scheduler.ts`

### 9.1 常量

```ts
const POLL_INTERVAL_MS = 15_000;
const MAX_BUSY_WAIT_MS = 30 * 60_000; // 等待运行名额的截止时长：30 分钟
```

### 9.2 状态

```ts
let timer = null;
let ticking = false;
let stopped = false; // 应用退出后为 true，drain 不再启动新工作流
interface PendingWorkflow {
  triggerId: string;
  workflowId: string;
  deadlineAt: number; // 超过后放弃本次触发并记录错误
}
const pending = new Map<string, PendingWorkflow>();
// key = `${triggerId}\0${workflowId}`：按触发器 + 工作流分别排队
```

### 9.3 启动

```ts
start() {
  if (timer) return;
  stopped = false;

  // 重启后从「现在」重新计算，不补跑关闭期间错过的时刻
  const now = Date.now();
  for (const trigger of listWorkflowTriggers(ctx)) {
    const next = trigger.enabled ? nextTriggerFireAt(trigger.schedule, now) : null;
    if (next !== trigger.nextFireAt) patchRuntime(trigger, { nextFireAt: next });
  }

  const arm = () => {
    timer = setTimeout(() => {
      void tick().catch(err => console.error(...)).finally(() => { if (timer) arm(); });
    }, POLL_INTERVAL_MS);
  };
  arm();
}
```

**为什么重启不补跑**：否则开机瞬间可能突然连跑好几次。

### 9.4 扫描

```ts
async function tick() {
  if (stopped || ticking) return;
  ticking = true;
  try {
    const attempted = new Set<string>();
    await drain(attempted);  // 先送上一轮排队的工作流

    const now = Date.now();
    for (const trigger of listWorkflowTriggers(ctx)) {
      if (!trigger.enabled) continue;

      // 缺下次时间：补一个，不补跑
      if (trigger.nextFireAt === null) {
        patchRuntime(trigger, { nextFireAt: nextTriggerFireAt(trigger.schedule, now) });
        continue;
      }

      if (trigger.nextFireAt > now) continue;
      fire(trigger, now);
    }

    await drain(attempted);
  } finally {
    ticking = false;
  }
}
```

`attempted` 记录本轮已尝试过的队列项，避免一次 tick 内两次 `drain` 重复尝试同一项。

### 9.5 触发

```ts
function fire(trigger, now) {
  // 先推进时间，再启动工作流：即使启动抛错，也不会在同一分钟重复触发
  patchRuntime(trigger, {
    lastFiredAt: now,
    nextFireAt: nextTriggerFireAt(trigger.schedule, now),
  });

  for (const workflowId of listWorkflowIdsForTrigger(ctx, trigger.id)) {
    // 该工作流自己正在跑：本次跳过，不排队补跑
    if (deps.runner.hasActiveRunForWorkflow(workflowId)) continue;
    const key = pendingKey(trigger.id, workflowId);
    if (!pending.has(key)) {
      pending.set(key, {
        triggerId: trigger.id,
        workflowId,
        deadlineAt: now + MAX_BUSY_WAIT_MS,
      });
    }
  }
}
```

### 9.6 排队执行

```ts
async function drain(attempted: Set<string>) {
  if (pending.size === 0) return;

  for (const [key, item] of [...pending]) {
    if (stopped) return;              // 应用已退出，不再领取新启动任务
    if (attempted.has(key)) continue;
    attempted.add(key);

    // 排队期间状态可能变化：触发器停用 / 解绑、工作流删除
    const trigger = getWorkflowTrigger(ctx, item.triggerId);
    const stillBound = trigger
      ? listWorkflowIdsForTrigger(ctx, item.triggerId).includes(item.workflowId)
      : false;
    if (!trigger?.enabled || !stillBound || !getWorkflow(ctx, item.workflowId)) {
      pending.delete(key);
      continue;
    }

    try {
      await deps.runner.start(item.workflowId, {
        source: "trigger",
        triggerId: item.triggerId,
      });
      pending.delete(key);
      const cleared = updateWorkflowTriggerRuntime(ctx, item.triggerId, { lastError: null });
      if (cleared) deps.emit(cleared);
    } catch (err) {
      const noCapacity =
        err instanceof WorkflowBusyError || err instanceof RunCapacityError;

      if (noCapacity) {
        // 按截止时间判断超时，而不是按重试次数
        if (Date.now() < item.deadlineAt) continue;  // 继续排队
        // 超时放弃，写 lastError（含等待分钟数与原因）
      } else {
        // 图校验失败 / 工作流删除 / Agent 未安装 → 写 lastError
      }
      pending.delete(key);
    }
  }
}
```

### 9.7 排队语义

- 运行名额已满（工作流并发上限 / 全局上限）→ 进入 `pending`，每 15 秒重试；
- 每个队列项有截止时间 `deadlineAt = 触发时刻 + 30 分钟`，超时放弃并写 `lastError`；
- 同一工作流可被多个触发器触发，队列按「触发器 + 工作流」分别排队；
- 工作流自身在跑 → 直接跳过，不排队补跑；
- 排队期间触发器被停用 / 解绑 / 工作流删除 → 放弃；应用退出时清空队列；
- 用 `WorkflowBusyError` / `RunCapacityError` 类型判断，不依赖文案。

### 9.8 结果回写

`ipc/index.ts` 创建运行器时注入：

```ts
onRunFinished: (run) => {
  if (run.source !== "trigger" || !run.triggerId) return;
  const error = run.status === "failed" || run.status === "interrupted"
    ? run.error ?? run.status
    : null;
  const updated = updateWorkflowTriggerRuntime(ctx, run.triggerId, { lastError: error });
  if (updated) push("triggers:updated", updated);
}
```

触发器卡片能看到最近一次运行的错误。

---

## 10. IPC

| 通道 | 行为 |
|---|---|
| `triggers:list` | 全部触发器 |
| `triggers:create` | 清洗规则 → 计算 nextFireAt（停用时为 null）→ 创建 |
| `triggers:update` | 清洗规则 → 重算 nextFireAt（停用时为 null） |
| `triggers:delete` | 删除触发器 + 绑定 |
| `triggers:bindings` | 全部绑定 |
| `triggers:bindingsForWorkflow` | 某工作流的触发器 id |
| `triggers:setForWorkflow` | 整体替换某工作流的触发器 |

创建 / 更新时立即重算下次触发时间，用户改完规则不必等下一个轮询周期。

---

## 11. UI

`components/triggers/TriggersView.tsx`：

- 触发器卡片：标题、说明、规则摘要、启用状态、启用开关、下次触发、上次触发、最近错误、已绑定工作流名称（最多展示 3 个，超出显示 +N）；停用时图标置灰并显示「已停用」、不显示下次触发时间；
- 新建 / 编辑弹框：标题、说明、规则类型（每天 / 每周 / 间隔）、时间 / 星期 / 分钟（间隔预设 15/30/60/180/720 分钟，带校验）、启用开关；有改动未保存时关闭会确认；
- 绑定工作流：从触发器卡片打开多选弹框（可搜索），按工作流逐个调用 `triggers:setForWorkflow` 保存（只写有变化的工作流；中途失败会重新拉取绑定对齐界面）；工作流页也支持在工作流上绑定触发器（`triggers:bindingsForWorkflow` + `triggers:setForWorkflow`）；
- 删除：二次确认，提示已绑定工作流数量。
- 调度器运行状态变化通过 `triggers:updated` 推送，页面收到后就地更新卡片的 `lastFiredAt` / `nextFireAt` / `lastError`。

工作流页 / 工作流卡片也展示绑定的触发器数量。

---

## 12. 关键文件索引

| 功能 | 文件 |
|---|---|
| 任务状态规则 | `src/shared/issue-policy.ts` |
| 任务执行器 | `src/main/issues/runner.ts` |
| 任务领域服务 | `src/main/issues/service.ts` |
| 生命周期事件仓储 | `src/main/db/repositories/issue-events.ts` |
| 生命周期记录入口 | `src/main/issues/events.ts` |
| 生命周期时间线 UI | `components/issues/IssueTimeline.tsx` |
| 评论区 UI | `components/issues/IssueComments.tsx` |
| 执行过程弹窗 | `components/issues/IssueExecutionDialog.tsx` |
| 任务 IPC | `src/main/ipc/handlers/issues.ts` |
| 任务表 | `src/main/db/repositories/issues.ts` |
| 触发器表 | `src/main/db/repositories/triggers.ts` |
| 触发器规则 | `src/shared/trigger-schedule.ts` |
| 触发器调度 | `src/main/workflow/trigger-scheduler.ts` |
| 触发器 IPC | `src/main/ipc/handlers/trigger.ts` |
| 任务 UI | `components/issues/*` |
| 触发器 UI | `components/triggers/TriggersView.tsx` |
