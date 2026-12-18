import { useCallback, useMemo } from "react";
import { GraphValidationError, validateGraph } from "@shared/workflow-graph";
import { errorMessage } from "@shared/error";
import type { Locale } from "@shared/i18n";
import type {
  DigitalEmployee,
  WorkflowEdge,
  WorkflowNode,
} from "@shared/types";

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
      return { issues: [] as string[], warnings: result.warnings };
    } catch (err) {
      if (err instanceof GraphValidationError) {
        return { issues: err.issues, warnings: err.warnings };
      }
      return {
        issues: [errorMessage(err)],
        warnings: [] as string[],
      };
    }
  }, [nodes, edges, employees, locale]);

  /**
   * 校验信息里带节点名 / 节点 id 的，直接标到画布节点上。
   * 校验器目前返回纯文本问题；这里建立「问题 → 节点」映射，
   * 让画布高亮与提示条点击定位共用同一份结果。
   */
  const nodeIssues = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const issue of validation.issues) {
      let matched = false;
      for (const node of nodes) {
        if (node.name && issue.includes(node.name)) {
          (map[node.id] ??= []).push(issue);
          matched = true;
        }
      }
      if (!matched) {
        for (const node of nodes) {
          if (issue.includes(node.id)) {
            (map[node.id] ??= []).push(issue);
          }
        }
      }
    }
    return map;
  }, [validation.issues, nodes]);

  /** 从一条校验问题反查要定位的节点 id；找不到返回 null */
  const locateIssue = useCallback(
    (issue: string): string | null => {
      const byName = nodes.filter(
        (node) => node.name && issue.includes(node.name),
      );
      if (byName.length > 0) {
        // 同名时取名字最长的，避免前缀相同的节点被误匹配
        return [...byName].sort((a, b) => b.name.length - a.name.length)[0].id;
      }
      const byId = nodes.find((node) => node.id && issue.includes(node.id));
      return byId?.id ?? null;
    },
    [nodes],
  );

  return { validation, nodeIssues, locateIssue };
}

export { useGraphValidation };
