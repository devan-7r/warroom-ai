import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Layers,
  Loader2,
  Play,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { extractApiError } from "@/shared/api/client";
import { createTask, deleteTask, fetchTasks, retryTask } from "@/shared/api/tasksApi";
import { ConfirmDialog } from "@/shared/components/ConfirmDialog";
import { StatusBadge } from "@/shared/components/StatusBadge";
import { TaskActionButtons } from "@/shared/components/TaskActionButtons";
import { AppShell } from "@/shared/layout/AppShell";
import { EXAMPLE_PROMPTS } from "@/features/workspace/data/samplePrompts";
import { useWarroomStore } from "@/features/warroom/store/warroomStore";
import type { TaskCategory, TaskComplexity, TaskSummary } from "@/shared/types/warroom";

const CATEGORIES: TaskCategory[] = [
  "Software Engineering",
  "Research",
  "Business",
  "Project Planning",
  "Data Analysis",
  "General Problem Solving",
];

const COMPLEXITIES: { value: TaskComplexity; label: string }[] = [
  { value: "auto", label: "Auto (Manager decides)" },
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

export const WorkspacePage: React.FC = () => {
  const navigate = useNavigate();
  const { tasks, setTasks, upsertTask, removeTask, resetActiveTask } = useWarroomStore();

  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [category, setCategory] = useState<TaskCategory>("Software Engineering");
  const [complexity, setComplexity] = useState<TaskComplexity>("auto");
  const [submitting, setSubmitting] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    fetchTasks()
      .then((data) => {
        if (active) setTasks(data);
      })
      .catch(() => {
        // Non-blocking: history panel handles empty state cleanly
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, [setTasks]);

  const stats = useMemo(() => {
    const total = tasks.length;
    const completed = tasks.filter(
      (t) => t.status === "completed" || t.status === "completed_with_warnings"
    ).length;
    const scores = tasks
      .map((t) => t.final_score)
      .filter((s): s is number => typeof s === "number");
    const avgScore =
      scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
    return { total, completed, avgScore };
  }, [tasks]);

  const handleReset = () => {
    setTitle("");
    setPrompt("");
    setCategory("Software Engineering");
    setComplexity("auto");
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleaned = prompt.trim();
    if (cleaned.length < 10) {
      setError("Please describe your problem in at least 10 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const created = await createTask({
        prompt: cleaned,
        title: title.trim() || undefined,
        category,
        complexity,
      });
      resetActiveTask(created.id);
      navigate(`/warroom/${created.id}`);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetry = async (task: TaskSummary) => {
    if (retryingId) return;
    setActionNotice(null);
    setRetryingId(task.id);
    try {
      const updated = await retryTask(task.id);
      upsertTask(updated);
      resetActiveTask(updated.id);
      navigate(`/warroom/${updated.id}`);
    } catch (err) {
      setActionNotice({ type: "error", message: extractApiError(err) });
    } finally {
      setRetryingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setActionNotice(null);
    try {
      await deleteTask(deleteTarget.id);
      removeTask(deleteTarget.id);
      setActionNotice({
        type: "success",
        message: `Deleted task "${deleteTarget.title}" and its execution history.`,
      });
      setDeleteTarget(null);
    } catch (err) {
      setActionNotice({ type: "error", message: extractApiError(err) });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell>
      <div className="workspace-page mx-auto max-w-[1480px] space-y-6 p-5 sm:p-7 xl:p-9">
        {/* Welcome Header */}
        <div
          data-scroll-reveal
          className="flex flex-wrap items-end justify-between gap-4 pb-1"
        >
          <div className="workspace-intro__copy relative z-10">
            <div className="workspace-eyebrow">
              <span>// WARROOM</span>
              <span className="text-zinc-600">/</span>
              <span>COMMAND CENTER</span>
            </div>
            <h1 className="mt-2.5 text-3xl font-bold tracking-tight text-white sm:text-4xl">Warroom Workspace</h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-6 text-zinc-400">
              Submit a complex problem to launch five autonomous AI agents in coordinated execution.
            </p>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="glass-panel inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-zinc-200 transition hover:border-white/40 hover:text-white"
          >
            <span aria-hidden="true" className="text-base leading-none">+</span> New Task Draft
          </button>
        </div>

        {/* Statistics */}
        <div className="workspace-metrics grid gap-4 sm:grid-cols-3">
          <div
            data-scroll-reveal
            className="workspace-metric dashboard-widget glass-panel rounded-2xl p-5"
          >
            <div className="flex items-center justify-between text-xs text-zinc-300">
              <span>Total Submitted Tasks</span>
              <Layers className="h-4 w-4 text-white" />
            </div>
            <div className="mt-3 text-2xl font-bold text-white">{stats.total}</div>
          </div>
          <div
            data-scroll-reveal
            data-reveal-delay="70ms"
            className="workspace-metric dashboard-widget glass-panel rounded-2xl p-5"
          >
            <div className="flex items-center justify-between text-xs text-zinc-300">
              <span>Completed Runs</span>
              <Clock className="h-4 w-4 text-zinc-300" />
            </div>
            <div className="mt-3 text-2xl font-bold text-white">{stats.completed}</div>
          </div>
          <div
            data-scroll-reveal
            data-reveal-delay="140ms"
            className="workspace-metric dashboard-widget glass-panel rounded-2xl p-5"
          >
            <div className="flex items-center justify-between text-xs text-zinc-300">
              <span>Average Critic Score</span>
              <TrendingUp className="h-4 w-4 text-white" />
            </div>
            <div className="mt-3 text-2xl font-bold text-white">
              {stats.avgScore !== null ? `${stats.avgScore}/100` : "—"}
            </div>
          </div>
        </div>

        <div className="workspace-layout grid items-start gap-5 xl:grid-cols-[minmax(0,1.42fr)_minmax(340px,.88fr)]">
          {/* Submission Form */}
          <form
            data-scroll-reveal
            onSubmit={handleSubmit}
            className="workspace-composer dashboard-widget glass-panel space-y-5 rounded-2xl p-5 sm:p-7"
          >
            <div>
              <label htmlFor="task-title" className="block font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-300">
                Task Title (Optional)
              </label>
              <input
                id="task-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Auto-generated by Manager if left blank"
                className="mt-2 w-full rounded-xl border border-white/15 bg-black/70 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-white focus:outline-none"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="task-category" className="block font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-300">
                  Problem Category
                </label>
                <select
                  id="task-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as TaskCategory)}
                  className="mt-2 w-full rounded-xl border border-white/15 bg-black/70 px-3.5 py-2.5 text-sm text-white focus:border-white focus:outline-none"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="task-complexity" className="block font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-300">
                  Complexity Level
                </label>
                <select
                  id="task-complexity"
                  value={complexity}
                  onChange={(e) => setComplexity(e.target.value as TaskComplexity)}
                  className="mt-2 w-full rounded-xl border border-white/15 bg-black/70 px-3.5 py-2.5 text-sm text-white focus:border-white focus:outline-none"
                >
                  {COMPLEXITIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="task-prompt" className="block font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-300">
                Problem Statement
              </label>
              <textarea
                id="task-prompt"
                rows={6}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe the system, research problem, business decision, or technical challenge in detail..."
                className="mt-2 w-full rounded-xl border border-white/15 bg-black/70 p-3.5 text-sm leading-relaxed text-white placeholder-zinc-500 focus:border-white focus:outline-none"
              />
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-zinc-400">
                <span>Minimum 10 characters • Treated strictly as untrusted problem data</span>
                <span>{prompt.trim().length} chars</span>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-white/30 bg-white/10 p-3 text-xs text-white">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-white" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-3">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-semibold text-black shadow-lg shadow-white/10 transition hover:bg-zinc-200 disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Initializing Warroom...
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" /> Launch Warroom Agents
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Example Prompts & Recent History */}
          <div className="space-y-6">
            <div
              data-scroll-reveal
              data-reveal-delay="80ms"
              className="dashboard-widget glass-panel rounded-2xl p-5"
            >
              <div className="mb-3 flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-white">
                <Sparkles className="h-4 w-4" /> Example Prompts
              </div>
              <div className="space-y-2.5">
                {EXAMPLE_PROMPTS.map((ex) => (
                  <button
                    key={ex.title}
                    type="button"
                    onClick={() => {
                      setTitle(ex.title);
                      setPrompt(ex.prompt);
                      setCategory(ex.category);
                      setComplexity(ex.complexity);
                      setError(null);
                    }}
                    className="w-full rounded-xl border border-white/12 bg-black/60 p-3 text-left transition hover:border-white/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">{ex.title}</span>
                      <span className="rounded border border-white/15 bg-white/10 px-1.5 py-0.5 text-[10px] text-zinc-200">
                        {ex.category}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] text-zinc-400">{ex.prompt}</p>
                  </button>
                ))}
              </div>
            </div>

            <div
              data-scroll-reveal
              data-reveal-delay="140ms"
              className="dashboard-widget glass-panel rounded-2xl p-5"
            >
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-zinc-200">
                  Recent Tasks
                </h3>
                <Link to="/history" className="text-xs font-medium text-white hover:underline">
                  View all
                </Link>
              </div>
              {loadingHistory ? (
                <p className="text-xs text-zinc-400">Loading recent tasks...</p>
              ) : tasks.length === 0 ? (
                <p className="text-xs text-zinc-500">No tasks executed yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {actionNotice && (
                    <div className="flex items-start gap-2 rounded-xl border border-white/25 bg-white/10 p-2.5 text-[11px] text-white">
                      {actionNotice.type === "success" ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white" />
                      ) : (
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white" />
                      )}
                      <span>{actionNotice.message}</span>
                    </div>
                  )}
                  {tasks.slice(0, 4).map((t) => (
                    <div
                      key={t.id}
                      data-testid={`recent-task-card-${t.id}`}
                      className="rounded-xl border border-white/12 bg-black/60 p-3 transition hover:border-white/35"
                    >
                      <Link
                        to={
                          t.status === "completed" || t.status === "completed_with_warnings"
                            ? `/results/${t.id}`
                            : `/warroom/${t.id}`
                        }
                        className="block"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="line-clamp-1 text-xs font-semibold text-white">
                            {t.title}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[11px]">
                          <StatusBadge status={t.status} />
                          {typeof t.final_score === "number" && (
                            <span className="font-mono text-zinc-300">{t.final_score}/100</span>
                          )}
                        </div>
                      </Link>
                      <div className="mt-2.5 flex justify-end border-t border-white/10 pt-2">
                        <TaskActionButtons
                          status={t.status}
                          compact
                          retrying={retryingId === t.id}
                          deleting={deleting && deleteTarget?.id === t.id}
                          onRetry={() => handleRetry(t)}
                          onDelete={() => setDeleteTarget(t)}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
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
