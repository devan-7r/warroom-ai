import React, { useState } from "react";

interface Props {
  context: {
    manager_analysis: Record<string, unknown> | null;
    research_output: Record<string, unknown> | null;
    planning_output: Record<string, unknown> | null;
    developer_output: Record<string, unknown> | null;
    critic_output: Record<string, unknown> | null;
  };
}

const TABS = [
  { key: "manager_analysis", label: "Manager" },
  { key: "research_output", label: "Researcher" },
  { key: "planning_output", label: "Planner" },
  { key: "developer_output", label: "Developer" },
  { key: "critic_output", label: "Critic" },
] as const;

export const SharedContextViewer: React.FC<Props> = ({ context }) => {
  const [activeTab, setActiveTab] = useState<(typeof TABS)[number]["key"]>("manager_analysis");
  const currentData = context[activeTab];

  return (
    <div className="dashboard-widget glass-panel rounded-2xl p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">Shared Contextual Memory</h3>
          <p className="text-xs text-zinc-400">
            Live state artifacts exchanged between LangGraph nodes
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {TABS.map((tab) => {
            const hasValue = Boolean(context[tab.key]);
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  activeTab === tab.key
                    ? "bg-white text-black"
                    : hasValue
                    ? "border border-white/15 bg-black/70 text-zinc-200 hover:border-white/40"
                    : "bg-black/40 text-zinc-500"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {currentData ? (
        <pre className="max-h-72 overflow-auto rounded-xl border border-white/12 bg-black/75 p-3 text-xs text-zinc-200">
          {JSON.stringify(currentData, null, 2)}
        </pre>
      ) : (
        <div className="rounded-xl border border-dashed border-white/15 bg-black/50 p-6 text-center text-xs text-zinc-500">
          This agent has not written to shared memory yet.
        </div>
      )}
    </div>
  );
};
