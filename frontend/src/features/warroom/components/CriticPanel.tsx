import React from "react";
import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";

interface Props {
  criticOutput: Record<string, unknown> | null;
  revisionCount: number;
}

export const CriticPanel: React.FC<Props> = ({ criticOutput, revisionCount }) => {
  if (!criticOutput) {
    return (
      <div className="dashboard-widget glass-panel rounded-2xl p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Critic Evaluation</h3>
          <span className="rounded-lg border border-white/15 bg-white/[0.06] px-2 py-0.5 text-xs text-zinc-300">
            Revisions: {revisionCount} / 2
          </span>
        </div>
        <p className="mt-3 text-xs text-zinc-400">
          Pending Developer output before independent QA review begins.
        </p>
      </div>
    );
  }

  const approved = Boolean(criticOutput.approved);
  const score = typeof criticOutput.score === "number" ? criticOutput.score : 0;
  const issues = Array.isArray(criticOutput.issues) ? (criticOutput.issues as string[]) : [];
  const suggestions = Array.isArray(criticOutput.suggestions)
    ? (criticOutput.suggestions as string[])
    : [];
  const summary = typeof criticOutput.summary === "string" ? criticOutput.summary : "";

  return (
    <div className="dashboard-widget glass-panel rounded-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {approved ? (
            <CheckCircle2 className="h-5 w-5 text-white" />
          ) : (
            <ShieldAlert className="h-5 w-5 text-zinc-300" />
          )}
          <h3 className="text-sm font-semibold text-white">Critic Evaluation</h3>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-lg border border-white/15 bg-white/[0.06] px-2 py-0.5 text-xs text-zinc-300">
            Revisions: {revisionCount} / 2
          </span>
          <span
            className={`rounded-lg px-2.5 py-0.5 text-xs font-bold ${
              approved
                ? "bg-white text-black"
                : "border border-white/30 bg-white/10 text-zinc-200"
            }`}
          >
            Score: {score}/100 ({approved ? "Approved" : "Rejected"})
          </span>
        </div>
      </div>

      {summary && <p className="mt-3 text-xs text-zinc-200">{summary}</p>}

      {issues.length > 0 && (
        <div className="mt-3 rounded-xl border border-white/20 bg-white/[0.04] p-3">
          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-white">
            <AlertTriangle className="h-3.5 w-3.5" /> Identified Issues ({issues.length})
          </div>
          <ul className="list-disc space-y-1 pl-4 text-xs text-zinc-300">
            {issues.map((issue, idx) => (
              <li key={idx}>{issue}</li>
            ))}
          </ul>
        </div>
      )}

      {suggestions.length > 0 && (
        <div className="mt-3 rounded-xl border border-white/15 bg-white/[0.04] p-3">
          <div className="mb-1.5 text-xs font-semibold text-zinc-200">
            Actionable Suggestions
          </div>
          <ul className="list-disc space-y-1 pl-4 text-xs text-zinc-300">
            {suggestions.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
