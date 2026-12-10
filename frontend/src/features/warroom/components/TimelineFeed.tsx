import React from "react";
import type { WarroomEvent } from "@/shared/types/warroom";
import { StatusBadge } from "@/shared/components/StatusBadge";

interface Props {
  events: WarroomEvent[];
}

export const TimelineFeed: React.FC<Props> = ({ events }) => {
  if (events.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-800 bg-[#08080D]/60 p-6 text-center text-xs text-slate-400">
        Waiting for live backend execution events...
      </div>
    );
  }

  return (
    <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
      {events.map((evt) => (
        <div
          key={evt.event_id}
          className="rounded-xl border border-slate-800/90 bg-[#08080D]/80 p-3 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-white">{evt.agent_name}</span>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-[#8B9CFF]">
                {evt.event_type}
              </span>
              <StatusBadge status={evt.status} />
            </div>
            <span className="font-mono text-[10px] text-slate-500">
              {new Date(evt.timestamp).toLocaleTimeString()}
            </span>
          </div>
          <p className="mt-1.5 text-slate-300">{evt.message}</p>
        </div>
      ))}
    </div>
  );
};
