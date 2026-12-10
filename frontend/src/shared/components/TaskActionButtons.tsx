import React from "react";
import { Loader2, RotateCcw, Trash2 } from "lucide-react";
import type { TaskStatus } from "@/shared/types/warroom";

interface Props {
  status: TaskStatus | string;
  retrying?: boolean;
  deleting?: boolean;
  compact?: boolean;
  onRetry?: () => void;
  onDelete?: () => void;
}

export const TaskActionButtons: React.FC<Props> = ({
  status,
  retrying = false,
  deleting = false,
  compact = false,
  onRetry,
  onDelete,
}) => {
  const isActive = status === "running" || status === "pending";
  const canRetry = status === "failed" && Boolean(onRetry);
  const canDelete = !isActive && Boolean(onDelete);

  if (!canRetry && !canDelete) return null;

  const pad = compact ? "px-2.5 py-1 text-[11px]" : "px-3.5 py-2 text-xs";

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={retrying || deleting}
          className={`inline-flex items-center gap-1.5 rounded-xl border border-white/35 bg-white/12 font-semibold text-white transition hover:bg-white hover:text-black disabled:cursor-not-allowed disabled:opacity-60 ${pad}`}
        >
          {retrying ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Retrying...
            </>
          ) : (
            <>
              <RotateCcw className="h-3.5 w-3.5" /> Retry
            </>
          )}
        </button>
      )}
      {canDelete && (
        <button
          type="button"
          onClick={onDelete}
          disabled={retrying || deleting}
          className={`inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/[0.04] font-semibold text-zinc-300 transition hover:border-white/50 hover:bg-white/12 hover:text-white disabled:cursor-not-allowed disabled:opacity-60 ${pad}`}
        >
          {deleting ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Deleting...
            </>
          ) : (
            <>
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </>
          )}
        </button>
      )}
    </div>
  );
};
