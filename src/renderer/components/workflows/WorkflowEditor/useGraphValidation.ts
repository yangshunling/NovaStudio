import { useMemo } from "react";
import {
  GraphValidationError,
  formatGraphIssue,
  validateGraph,
  type GraphIssue,
} from "@shared/workflow-graph";
import { errorMessage } from "@shared/error";
import type { Locale } from "@shared/i18n";
import type {
  DigitalEmployee,
  WorkflowEdge,
  WorkflowNode,
} from "@shared/types";

/** 展示用的校验条目：按当前语言格式化的文案 + 关联节点 id */
export interface ValidationEntry {
  text: string;
  nodeId: string | null;
}

function toEntries(
  issues: readonly GraphIssue[],
  locale: Locale,
): ValidationEntry[] {
  return issues.map((issue) => ({
    text: formatGraphIssue(issue, locale),
    nodeId: issue.nodeId ?? null,
  }));
}

function useGraphValidation(
  nodes: WorkflowNode[],
  edges: WorkflowEdge[],
  employees: DigitalEmployee[],
  locale: Locale,
) {
  /*
   * 与主进程共用同一套图校验：保存前就能看到问题，而不是等启动运行时
   * 才收到一条会被很快关掉的 toast。
   */
  const validation = useMemo(() => {
    const employeeMap = new Map(
      employees.map((employee) => [employee.id, employee]),
    );
    try {
      const result = validateGraph({ nodes, edges }, employeeMap, locale);
      return {
        issues: [] as ValidationEntry[],
        warnings: toEntries(result.warnings, locale),
      };
    } catch (err) {
      if (err instanceof GraphValidationError) {
        return {
          issues: toEntries(err.issues, locale),
          warnings: toEntries(err.warnings, locale),
        };
      }
      return {
        issues: [{ text: errorMessage(err), nodeId: null }],
        warnings: [] as ValidationEntry[],
      };
    }
  }, [nodes, edges, employees, locale]);

  /** 校验问题自带 nodeId，直接按节点归组供画布高亮 */
  const nodeIssues = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const entry of validation.issues) {
      if (!entry.nodeId) continue;
      (map[entry.nodeId] ??= []).push(entry.text);
    }
    return map;
  }, [validation.issues]);

  return { validation, nodeIssues };
}

export { useGraphValidation };
