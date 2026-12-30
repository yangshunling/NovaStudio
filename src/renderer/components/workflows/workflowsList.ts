/** 工作流列表页纯辅助逻辑：默认实例标识、运行前图校验、新建图种子 */
import type { DigitalEmployee, Workflow, WorkflowGraph } from "@shared/types";
import {
  GraphValidationError,
  formatGraphIssues,
  validateGraph,
} from "@shared/workflow-graph";
import { errorMessage } from "@shared/error";
import type { Locale } from "@shared/i18n";
import { t } from "../../i18n";
import { newId } from "../../lib/utils";
import { defaultNodeConfig } from "./defaults";

/** 新建运行弹窗的默认实例标识：先给一个可改的起点，避免列表里全是同名的“手动运行” */
export function defaultRunLabel(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  const time = `${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
    now.getHours(),
  )}:${pad(now.getMinutes())}`;
  return t("workflows.list.defaultRunLabel", { time });
}

/**
 * 运行前前端预检：与主进程共用同一套图校验。
 * 员工目录尚未加载完成时跳过（避免把“还没加载到”误判成员工不存在）。
 */
export function collectGraphIssues(
  workflow: Workflow,
  employees: DigitalEmployee[],
  employeesLoaded: boolean,
  locale: Locale,
): string[] {
  if (!employeesLoaded) return [];
  const employeeMap = new Map(employees.map((item) => [item.id, item]));
  try {
    validateGraph(workflow.graph, employeeMap, locale);
    return [];
  } catch (err) {
    if (err instanceof GraphValidationError) {
      return formatGraphIssues(err.issues, locale);
    }
    return [errorMessage(err)];
  }
}

/** 新建工作流时预置开始 / 结束两个锚点，画布不至于空得没有参照 */
export function seedGraph(): WorkflowGraph {
  return {
    nodes: [
      {
        id: newId(),
        type: "start",
        name: t("workflows.node.startName"),
        position: { x: 120, y: 140 },
        config: defaultNodeConfig(),
      },
      {
        id: newId(),
        type: "end",
        name: t("workflows.node.endName"),
        position: { x: 720, y: 140 },
        config: defaultNodeConfig(),
      },
    ],
    edges: [],
  };
}
