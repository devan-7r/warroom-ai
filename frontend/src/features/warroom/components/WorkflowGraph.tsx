import React, { useEffect, useMemo, useRef } from "react";
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { AgentLiveState } from "@/features/warroom/store/warroomStore";
import type { AgentName } from "@/shared/types/warroom";
import { StatusBadge } from "@/shared/components/StatusBadge";

interface AgentNodeData {
  name: AgentName;
  role: string;
  status: string;
  activity: string;
  [key: string]: unknown;
}

const AgentFlowNode: React.FC<NodeProps<Node<AgentNodeData>>> = ({ data }) => {
  const isActive =
    data.status === "running" ||
    data.status === "reviewing" ||
    data.status === "revising";

  return (
    <div
      className={`glass-panel w-[240px] max-w-[240px] rounded-[20px] px-4 py-3 transition-all ${
        isActive
          ? "!border-white/80 bg-zinc-900/95 shadow-[0_0_28px_rgba(255,255,255,0.2)]"
          : data.status === "completed"
          ? "!border-white/40 bg-black/85"
          : data.status === "failed"
          ? "!border-white/40 border-dashed bg-black/85"
          : "!border-white/20 bg-black/80"
      }`}
    >
      <Handle
        type="target"
        position={Position.Left}
        id="target-left"
        className="!h-2 !w-2 !border-0 !bg-white/90"
      />
      <Handle
        type="source"
        position={Position.Left}
        id="source-left"
        className="!h-2 !w-2 !border-0 !bg-white/90"
      />
      <Handle
        type="target"
        position={Position.Right}
        id="target-right"
        className="!h-2 !w-2 !border-0 !bg-white/90"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="source-right"
        className="!h-2 !w-2 !border-0 !bg-white/90"
      />
      <Handle
        type="target"
        position={Position.Top}
        id="target-top"
        className="!h-2 !w-2 !border-0 !bg-zinc-300"
      />
      <Handle
        type="target"
        position={Position.Bottom}
        id="target-bottom"
        className="!h-2 !w-2 !border-0 !bg-zinc-300"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="source-bottom"
        className="!h-2 !w-2 !border-0 !bg-zinc-300"
      />

      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-semibold tracking-tight text-white">
          {data.name}
        </span>
        <StatusBadge status={data.status} />
      </div>
      <div className="mt-1 truncate text-[10px] font-medium text-zinc-400">{data.role}</div>
      <div className="mt-1.5 line-clamp-2 break-words text-[10.5px] leading-snug text-zinc-300">
        {data.activity}
      </div>
    </div>
  );
};

const nodeTypes = { agentNode: AgentFlowNode };

const EDGE_LABEL_STYLE = {
  fill: "#F4F4F5",
  fontSize: 10.5,
  fontWeight: 600,
};

const EDGE_LABEL_BG_STYLE = {
  fill: "#121216",
  fillOpacity: 0.92,
  stroke: "rgba(255,255,255,0.22)",
  strokeWidth: 1,
};

const FitViewOnResize: React.FC<{ containerRef: React.RefObject<HTMLDivElement | null> }> = ({
  containerRef,
}) => {
  const { fitView } = useReactFlow();

  useEffect(() => {
    const runFit = () => {
      window.requestAnimationFrame(() => {
        fitView({ padding: 0.16, duration: 200 });
      });
    };

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && containerRef.current) {
      ro = new ResizeObserver(runFit);
      ro.observe(containerRef.current);
    }
    window.addEventListener("resize", runFit);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener("resize", runFit);
    };
  }, [containerRef, fitView]);

  return null;
};

interface Props {
  agents: Record<AgentName, AgentLiveState>;
  revisionCount: number;
  approved: boolean | null;
}

export const WorkflowGraph: React.FC<Props> = ({ agents, revisionCount, approved }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const nodes: Node<AgentNodeData>[] = useMemo(
    () => [
      {
        id: "Manager",
        type: "agentNode",
        position: { x: 0, y: 145 },
        data: {
          name: "Manager",
          role: agents.Manager.role,
          status: agents.Manager.status,
          activity: agents.Manager.currentActivity,
        },
      },
      {
        id: "Researcher",
        type: "agentNode",
        position: { x: 340, y: 20 },
        data: {
          name: "Researcher",
          role: agents.Researcher.role,
          status: agents.Researcher.status,
          activity: agents.Researcher.currentActivity,
        },
      },
      {
        id: "Planner",
        type: "agentNode",
        position: { x: 700, y: 20 },
        data: {
          name: "Planner",
          role: agents.Planner.role,
          status: agents.Planner.status,
          activity: agents.Planner.currentActivity,
        },
      },
      {
        id: "Developer",
        type: "agentNode",
        position: { x: 700, y: 270 },
        data: {
          name: "Developer",
          role: agents.Developer.role,
          status: agents.Developer.status,
          activity: agents.Developer.currentActivity,
        },
      },
      {
        id: "Critic",
        type: "agentNode",
        position: { x: 340, y: 270 },
        data: {
          name: "Critic",
          role: agents.Critic.role,
          status: agents.Critic.status,
          activity: agents.Critic.currentActivity,
        },
      },
    ],
    [agents]
  );

  const edges: Edge[] = useMemo(() => {
    const isRevising = agents.Developer.status === "revising" || revisionCount > 0;
    const isCriticDone = agents.Critic.status === "completed";

    return [
      {
        id: "e-mgr-res",
        type: "smoothstep",
        source: "Manager",
        target: "Researcher",
        sourceHandle: "source-right",
        targetHandle: "target-left",
        label: "1. Delegate",
        labelStyle: EDGE_LABEL_STYLE,
        labelBgStyle: EDGE_LABEL_BG_STYLE,
        labelBgPadding: [8, 4],
        labelBgBorderRadius: 999,
        animated: agents.Researcher.status === "running",
        style: { stroke: agents.Researcher.hasOutput ? "#FFFFFF" : "#A1A1AA", strokeWidth: 2 },
        markerEnd: { type: MarkerType.ArrowClosed, color: "#FFFFFF" },
      },
      {
        id: "e-res-pln",
        type: "smoothstep",
        source: "Researcher",
        target: "Planner",
        sourceHandle: "source-right",
        targetHandle: "target-left",
        label: "2. Findings",
        labelStyle: EDGE_LABEL_STYLE,
        labelBgStyle: EDGE_LABEL_BG_STYLE,
        labelBgPadding: [8, 4],
        labelBgBorderRadius: 999,
        animated: agents.Planner.status === "running",
        style: { stroke: agents.Planner.hasOutput ? "#FFFFFF" : "#A1A1AA", strokeWidth: 2 },
        markerEnd: { type: MarkerType.ArrowClosed, color: "#FFFFFF" },
      },
      {
        id: "e-pln-dev",
        type: "smoothstep",
        source: "Planner",
        target: "Developer",
        sourceHandle: "source-bottom",
        targetHandle: "target-top",
        label: "3. Strategy",
        labelStyle: EDGE_LABEL_STYLE,
        labelBgStyle: EDGE_LABEL_BG_STYLE,
        labelBgPadding: [8, 4],
        labelBgBorderRadius: 999,
        animated: agents.Developer.status === "running",
        style: { stroke: agents.Developer.hasOutput ? "#FFFFFF" : "#A1A1AA", strokeWidth: 2 },
        markerEnd: { type: MarkerType.ArrowClosed, color: "#FFFFFF" },
      },
      {
        id: "e-dev-crt",
        type: "smoothstep",
        source: "Developer",
        target: "Critic",
        sourceHandle: "source-left",
        targetHandle: "target-right",
        label: "4. Evaluate",
        labelStyle: EDGE_LABEL_STYLE,
        labelBgStyle: EDGE_LABEL_BG_STYLE,
        labelBgPadding: [8, 4],
        labelBgBorderRadius: 999,
        animated: agents.Critic.status === "reviewing",
        style: { stroke: isCriticDone ? "#FFFFFF" : "#A1A1AA", strokeWidth: 2 },
        markerEnd: { type: MarkerType.ArrowClosed, color: "#FFFFFF" },
      },
      {
        id: "e-crt-mgr",
        type: "smoothstep",
        source: "Critic",
        target: "Manager",
        sourceHandle: "source-left",
        targetHandle: "target-bottom",
        label:
          approved === true
            ? "5. Approved"
            : isRevising
            ? `5. Revision (${revisionCount}/2)`
            : "5. Verdict",
        labelStyle: EDGE_LABEL_STYLE,
        labelBgStyle: EDGE_LABEL_BG_STYLE,
        labelBgPadding: [8, 4],
        labelBgBorderRadius: 999,
        animated: agents.Manager.status === "running" && isCriticDone,
        style: {
          stroke: approved === true ? "#FFFFFF" : "#71717A",
          strokeWidth: 2,
          strokeDasharray: isRevising ? "5 4" : undefined,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: approved === true ? "#FFFFFF" : "#A1A1AA",
        },
      },
    ];
  }, [agents, revisionCount, approved]);

  return (
    <div
      ref={containerRef}
      className="dashboard-widget glass-panel h-[360px] w-full overflow-hidden rounded-[24px] sm:h-[420px] lg:h-[440px]"
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.16 }}
        minZoom={0.35}
        maxZoom={1.5}
        proOptions={{ hideAttribution: true }}
        nodesDraggable={false}
        nodesConnectable={false}
      >
        <FitViewOnResize containerRef={containerRef} />
        <Background color="#27272A" gap={20} size={1} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
};
