import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, CheckCircle2, Loader2, Search } from "lucide-react";
import { extractApiError } from "@/shared/api/client";
import { deleteTask, fetchTasks, retryTask } from "@/shared/api/tasksApi";
import { ConfirmDialog } from "@/shared/components/ConfirmDialog";
import { StatusBadge } from "@/shared/components/StatusBadge";
import { TaskActionButtons } from "@/shared/components/TaskActionButtons";
import { AppShell } from "@/shared/layout/AppShell";
import { useWarroomStore } from "@/features/warroom/store/warroomStore";
import type { TaskSummary } from "@/shared/types/warroom";

const CATEGORY_OPTIONS = [
  "All",
  "Software Engineering",
  "Research",
  "Business",
  "Project Planning",
  "Data Analysis",
  "General Problem Solving",
];

const STATUS_OPTIONS = [
  "All",
  "completed",
  "completed_with_warnings",
  "partially_completed",
  "running",
  "failed",
  "cancelled",
];

export const HistoryPage: React.FC = () => {
  const navigate = useNavigate();
  const { setTasks: setStoreTasks, upsertTask, removeTask, resetActiveTask } = useWarroomStore();
  const [tasks, setTasks] = useState<TaskSummary[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    fetchTasks({
      category: category === "All" ? undefined : category,
      status: statusFilter === "All" ? undefined : statusFilter,
      search: search.trim() || undefined,
    })
      .then((data) => {
        if (active) {
          setTasks(data);
          if (category === "All" && statusFilter === "All" && !search.trim()) {
            setStoreTasks(data);
          }
        }
      })
      .catch((err) => {
        if (active) setError(extractApiError(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [category, statusFilter, search, setStoreTasks]);

  const handleRetry = async (task: TaskSummary) => {
    if (retryingId) return;
    setError(null);
    setNotice(null);
    setRetryingId(task.id);
    try {
      const updated = await retryTask(task.id);
      upsertTask(updated);
      resetActiveTask(updated.id);
      navigate(`/warroom/${updated.id}`);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setRetryingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    setNotice(null);
    try {
      await deleteTask(deleteTarget.id);
      setTasks((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      removeTask(deleteTarget.id);
      setNotice(`Task "${deleteTarget.title}" was permanently deleted.`);
      setDeleteTarget(null);
    } catch (err) {
      setError(extractApiError(err));
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6 p-6 lg:p-8">
        <div data-scroll-reveal>
          <div className="workspace-eyebrow mb-2">
            <span>// WARROOM</span>
            <span className="text-zinc-600">/</span>
            <span>AUDIT LOGS</span>
          </div>
          <h1 className="text-2xl font-bold text-white sm:text-3xl">Execution History</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Inspect previously completed Warroom runs, Critic evaluations, and revision histories.
          </p>
        </div>

        {/* Search & Filters */}
        <div
          data-scroll-reveal
          data-reveal-delay="70ms"
          className="dashboard-widget glass-panel grid gap-3 rounded-2xl p-4 sm:grid-cols-3"
        >
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title or prompt..."
              className="w-full rounded-xl border border-white/15 bg-black/70 py-2 pl-9 pr-3 text-sm text-white placeholder-zinc-500 focus:border-white focus:outline-none"
            />
          </div>
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-xl border border-white/15 bg-black/70 px-3 py-2 text-sm text-white focus:border-white focus:outline-none"
          >
            {CATEGORY_OPTIONS.map((c) => (
              <option key={c} value={c}>
                Category: {c}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-white/15 bg-black/70 px-3 py-2 text-sm text-white focus:border-white focus:outline-none"
          >
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                Status: {s}
              </option>
            ))}
          </select>
        </div>

        {error && (
          <div className="rounded-xl border border-white/30 bg-white/10 p-4 text-xs text-white">
            {error}
          </div>
        )}

        {notice && (
          <div className="flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 p-4 text-xs text-white">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-white" />
            <span>{notice}</span>
          </div>
        )}

        {loading ? (
          <div className="flex h-48 items-center justify-center gap-2 text-sm text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-white" /> Loading task history...
          </div>
        ) : tasks.length === 0 ? (
          <div
            data-scroll-reveal
            className="dashboard-widget glass-panel rounded-2xl border-dashed p-10 text-center"
          >
            <p className="text-sm text-zinc-300">No tasks match your filters.</p>
            <Link
              to="/workspace"
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200"
            >
              Launch First Warroom Task
            </Link>
          </div>
        ) : (
          <div
            data-scroll-reveal
            data-reveal-delay="120ms"
            className="dashboard-widget glass-panel overflow-hidden rounded-2xl"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/12 bg-black/60 font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                  <tr>
                    <th className="px-4 py-3">Task</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Critic Score</th>
                    <th className="px-4 py-3">Revisions</th>
                    <th className="px-4 py-3">Duration</th>
                    <th className="px-4 py-3">Created</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {tasks.map((t) => {
                    const hasReport =
                      t.status === "completed" ||
                      t.status === "completed_with_warnings" ||
                      t.status === "partially_completed";
                    return (
                      <tr key={t.id} className="hover:bg-white/[0.04]">
                        <td className="max-w-xs px-4 py-3.5">
                          <div className="font-semibold text-white">{t.title}</div>
                          <div className="line-clamp-1 text-[11px] text-zinc-400">
                            {t.original_prompt}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-zinc-300">{t.category}</td>
                        <td className="px-4 py-3.5">
                          <StatusBadge status={t.status} />
                        </td>
                        <td className="px-4 py-3.5 font-mono text-zinc-200">
                          {typeof t.final_score === "number" ? `${t.final_score}/100` : "—"}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-zinc-300">
                          {t.revision_count}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-zinc-300">
                          {typeof t.duration_seconds === "number"
                            ? `${t.duration_seconds.toFixed(1)}s`
                            : "—"}
                        </td>
                        <td className="px-4 py-3.5 text-zinc-400">
                          {new Date(t.created_at).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <Link
                              to={hasReport ? `/results/${t.id}` : `/warroom/${t.id}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-black/70 px-3 py-1.5 font-semibold text-white transition hover:border-white/50"
                            >
                              {hasReport ? "Open Report" : "Inspect"}
                              <ArrowRight className="h-3 w-3" />
                            </Link>
                            <TaskActionButtons
                              status={t.status}
                              compact
                              retrying={retryingId === t.id}
                              deleting={deleting && deleteTarget?.id === t.id}
                              onRetry={() => handleRetry(t)}
                              onDelete={() => setDeleteTarget(t)}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Task?"
        taskTitle={deleteTarget?.title}
        loading={deleting}
        onCancel={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </AppShell>
  );
};
