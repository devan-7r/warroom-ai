import React, { useState } from "react";
import {
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Compass,
  Search,
  ShieldCheck,
} from "lucide-react";
import type { AgentLiveState } from "@/features/warroom/store/warroomStore";
import type { AgentName } from "@/shared/types/warroom";
import { StatusBadge } from "@/shared/components/StatusBadge";

const ICONS: Record<AgentName, React.ReactNode> = {
  Manager: <Brain className="h-5 w-5 text-white" />,
  Researcher: <Search className="h-5 w-5 text-zinc-200" />,
  Planner: <Compass className="h-5 w-5 text-zinc-300" />,
  Developer: <Code2 className="h-5 w-5 text-white" />,
  Critic: <ShieldCheck className="h-5 w-5 text-zinc-200" />,
};

interface Props {
  agent: AgentLiveState;
}

export const AgentCard: React.FC<Props> = ({ agent }) => {
  const [expanded, setExpanded] = useState(false);
  const isActive =
    agent.status === "running" ||
    agent.status === "reviewing" ||
    agent.status === "revising";

  return (
    <div
      data-testid={`agent-card-${agent.name}`}
      className={`dashboard-widget glass-panel rounded-2xl p-4 transition-all duration-200 ${
        isActive
          ? "border-white/70 shadow-lg shadow-white/10"
          : agent.status === "completed"
          ? "border-white/35"
          : agent.status === "failed"
          ? "border-white/40 border-dashed"
          : "border-white/15"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/[0.05]">
            {ICONS[agent.name]}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-white">{agent.name}</h3>
              {agent.iteration > 0 && (
                <span className="rounded border border-white/20 bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-white">
                  Rev {agent.iteration}
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400">{agent.role}</p>
          </div>
        </div>
        <StatusBadge status={agent.status} />
      </div>

      <p className="mt-3 min-h-[2.25rem] text-xs leading-relaxed text-zinc-200">
        {agent.currentActivity}
      </p>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-[11px] text-zinc-400">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {agent.startedAt
              ? new Date(agent.startedAt).toLocaleTimeString()
              : "Not started"}
          </span>
          {typeof agent.executionTime === "number" && (
            <span className="font-mono text-zinc-300">
              {agent.executionTime.toFixed(2)}s
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 ${
              agent.hasOutput ? "text-white" : "text-zinc-500"
            }`}
          >
            <CheckCircle2 className="h-3 w-3" />
            {agent.hasOutput ? "Output ready" : "No output"}
          </span>
          {(agent.outputData || agent.inputData) && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-white/50"
            >
              {expanded ? (
                <>
                  Hide <ChevronUp className="h-3 w-3" />
                </>
              ) : (
                <>
                  Inspect <ChevronDown className="h-3 w-3" />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="mt-3 space-y-2 border-t border-white/10 pt-3 text-xs">
          {agent.inputData && (
            <div>
              <div className="mb-1 font-semibold uppercase tracking-wider text-[10px] text-zinc-400">
                Input Context
              </div>
              <pre className="max-h-40 overflow-auto rounded-lg bg-black/75 p-2.5 text-[11px] text-zinc-300">
                {JSON.stringify(agent.inputData, null, 2)}
              </pre>
            </div>
          )}
          {agent.outputData && (
            <div>
              <div className="mb-1 font-semibold uppercase tracking-wider text-[10px] text-white">
                Structured Output
              </div>
              <pre className="max-h-60 overflow-auto rounded-lg bg-black/75 p-2.5 text-[11px] text-zinc-200">
                {JSON.stringify(agent.outputData, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
