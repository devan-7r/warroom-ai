import React from "react";
import { AlertTriangle, Loader2, Trash2, X } from "lucide-react";

interface Props {
  open: boolean;
  title: string;
  taskTitle?: string;
  description?: string;
  confirmLabel?: string;
  loading?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmDialog: React.FC<Props> = ({
  open,
  title,
  taskTitle,
  description,
  confirmLabel = "Delete Permanently",
  loading = false,
  onCancel,
  onConfirm,
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div className="glass-panel w-full max-w-md rounded-2xl p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/10 text-white">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h2 id="confirm-dialog-title" className="text-base font-bold text-white">
                {title}
              </h2>
              {taskTitle && (
                <p className="mt-0.5 line-clamp-1 text-xs font-medium text-zinc-300">
                  {taskTitle}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            aria-label="Close dialog"
            disabled={loading}
            onClick={onCancel}
            className="rounded-lg p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-zinc-300">
          {description ||
            "This task and all associated execution history—including agent outputs, communication logs, critic reviews, and revisions—will be permanently deleted. This action cannot be undone."}
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="rounded-xl border border-white/20 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-zinc-200 transition hover:border-white/50 hover:text-white disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black shadow-lg shadow-white/10 transition hover:bg-zinc-200 disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Deleting...
              </>
            ) : (
              <>
                <Trash2 className="h-3.5 w-3.5" /> {confirmLabel}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
