import React from "react";
import type { AgentStatus, TaskStatus } from "@/shared/types/warroom";

const STYLES: Record<string, string> = {
  idle: "bg-white/[0.04] text-zinc-400 border-white/15",
  pending: "bg-white/[0.06] text-zinc-300 border-white/20",
  running: "bg-white/15 text-white border-white/40",
  reviewing: "bg-white/15 text-white border-white/40",
  revising: "bg-white/12 text-zinc-100 border-white/30",
  completed: "bg-white text-black border-white font-semibold",
  completed_with_warnings: "bg-zinc-800 text-zinc-100 border-white/35",
  partially_completed: "bg-zinc-800 text-zinc-200 border-white/30",
  failed: "bg-black text-zinc-200 border-white/45 border-dashed",
  cancelled: "bg-zinc-900 text-zinc-400 border-white/20",
};

const LABELS: Record<string, string> = {
  idle: "Idle",
  pending: "Pending",
  running: "Running",
  reviewing: "Reviewing",
  revising: "Revising",
  completed: "Completed",
  completed_with_warnings: "Completed (Warnings)",
  partially_completed: "Partially Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

interface Props {
  status: AgentStatus | TaskStatus | string;
}

export const StatusBadge: React.FC<Props> = ({ status }) => {
  const cls = STYLES[status] || STYLES.idle;
  const label = LABELS[status] || status;
  const isActive = status === "running" || status === "reviewing" || status === "revising";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${cls}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          isActive
            ? "animate-pulse bg-current"
            : status === "completed"
            ? "bg-black"
            : "bg-current opacity-65"
        }`}
      />
      {label}
    </span>
  );
};
