import type { WorkflowNode } from "../../../shared/types";
import { executeNode } from "./execute-node";
import type {
  ActiveRun,
  NodeExecutor,
  NodeExecutorDeps,
} from "./types";

export function createNodeExecutor(deps: NodeExecutorDeps): NodeExecutor {
  return {
    executeNode: (active: ActiveRun, node: WorkflowNode) =>
      executeNode(deps, active, node),
  };
}
