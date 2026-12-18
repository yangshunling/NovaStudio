import type {
  DigitalEmployee,
  WorkflowEdge,
  WorkflowNode,
} from "@shared/types";
import { WorkflowCanvas } from "../WorkflowCanvas";
import { NodeInspector } from "./NodeInspector";
import { ValidationBanner } from "./ValidationBanner";

function EditorCanvasPane({
  nodes,
  edges,
  employees,
  selectedNodeId,
  selectedNodeIds,
  selectedEdgeId,
  centerOnNode,
  fitRequest,
  nodeIssues,
  validation,
  locateIssue,
  onFocusNode,
  onSelectNode,
  onSelectNodes,
  onSelectEdge,
  onChange,
  selectedNode,
  onPatchNode,
  onDeleteNode,
  onClearSelection,
}: {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  employees: DigitalEmployee[];
  selectedNodeId: string | null;
  selectedNodeIds: string[];
  selectedEdgeId: string | null;
  centerOnNode: { id: string; nonce: number } | null;
  fitRequest: number;
  nodeIssues: Record<string, string[]>;
  validation: { issues: string[]; warnings: string[] };
  locateIssue: (issue: string) => string | null;
  onFocusNode: (nodeId: string) => void;
  onSelectNode: (id: string | null, additive?: boolean) => void;
  onSelectNodes: (ids: string[]) => void;
  onSelectEdge: (id: string | null) => void;
  onChange: (nextNodes: WorkflowNode[], nextEdges: WorkflowEdge[]) => void;
  selectedNode: WorkflowNode | null;
  onPatchNode: (
    id: string,
    patch: Partial<Pick<WorkflowNode, "name">>,
    configPatch?: Partial<WorkflowNode["config"]>,
  ) => void;
  onDeleteNode: (id: string) => void;
  onClearSelection: () => void;
}) {
  return (
    <div className="relative flex min-w-0 flex-1 flex-col">
      <ValidationBanner
        issues={validation.issues}
        warnings={validation.warnings}
        locateIssue={locateIssue}
        onLocate={onFocusNode}
      />

      <div className="relative min-h-0 flex-1">
        <WorkflowCanvas
          nodes={nodes}
          edges={edges}
          employees={employees}
          selectedNodeId={selectedNodeId}
          selectedNodeIds={selectedNodeIds}
          selectedEdgeId={selectedEdgeId}
          onChange={onChange}
          onSelectNode={(id, additive) => {
            onSelectNode(id, additive);
            if (id) onSelectEdge(null);
          }}
          onSelectNodes={(ids) => {
            onSelectNodes(ids);
            onSelectEdge(null);
          }}
          onSelectEdge={onSelectEdge}
          fitRequest={fitRequest}
          centerOnNode={centerOnNode}
          nodeIssues={nodeIssues}
        />

        {selectedNode && (
          <NodeInspector
            node={selectedNode}
            employees={employees}
            onPatch={onPatchNode}
            onDelete={onDeleteNode}
            onClose={onClearSelection}
          />
        )}
      </div>
    </div>
  );
}

export { EditorCanvasPane };
