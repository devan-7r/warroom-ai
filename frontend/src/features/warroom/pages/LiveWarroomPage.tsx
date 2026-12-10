import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  FileText,
  Radio,
  RotateCcw,
  StopCircle,
} from "lucide-react";
import { extractApiError } from "@/shared/api/client";
import {
  cancelTask,
  deleteTask,
  fetchTaskResult,
  fetchTaskStatus,
  retryFinalization,
  retryTask,
  subscribeTaskStream,
} from "@/shared/api/tasksApi";
import { ConfirmDialog } from "@/shared/components/ConfirmDialog";
import { StatusBadge } from "@/shared/components/StatusBadge";
import { TaskActionButtons } from "@/shared/components/TaskActionButtons";
import { AppShell } from "@/shared/layout/AppShell";
import { AgentCard } from "@/features/warroom/components/AgentCard";
import { CriticPanel } from "@/features/warroom/components/CriticPanel";
import { SharedContextViewer } from "@/features/warroom/components/SharedContextViewer";
import { TimelineFeed } from "@/features/warroom/components/TimelineFeed";
import { WorkflowGraph } from "@/features/warroom/components/WorkflowGraph";
import { useWarroomStore } from "@/features/warroom/store/warroomStore";
import type { AgentName } from "@/shared/types/warroom";

const AGENT_ORDER: AgentName[] = ["Manager", "Researcher", "Planner", "Developer", "Critic"];
const TERMINAL_STATUSES = new Set([
  "completed",
  "completed_with_warnings",
  "partially_completed",
  "failed",
  "cancelled",
]);

export const LiveWarroomPage: React.FC = () => {
  const { taskId } = useParams<{ taskId: string }>();
  const navigate = useNavigate();
  const {
    taskStatus,
    taskTitle,
    revisionCount,
    approved,
    errorMessage,
    durationSeconds,
    connectionState,
    agents,
    events,
    sharedContext,
    resetActiveTask,
    upsertTask,
    removeTask,
    setConnectionState,
    applyStatusSnapshot,
    applyTaskResultSnapshot,
    ingestEvent,
  } = useWarroomStore();

  const [loadError, setLoadError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryingTask, setRetryingTask] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [runEpoch, setRunEpoch] = useState(0);

  useEffect(() => {
    if (!taskId) return;
    resetActiveTask(taskId);
    setLoadError(null);

    let active = true;
    let pollTimer: number | null = null;

    const syncSnapshot = async () => {
      try {
        const snapshot = await fetchTaskStatus(taskId);
        if (!active) return;
        applyStatusSnapshot(snapshot);
        if (TERMINAL_STATUSES.has(snapshot.status)) {
          const full = await fetchTaskResult(taskId);
          if (active) applyTaskResultSnapshot(full);
        }
      } catch (err) {
        if (active) setLoadError(extractApiError(err));
      }
    };

    syncSnapshot();

    const unsubscribe = subscribeTaskStream(taskId, {
      onEvent: (evt) => {
        if (!active) return;
        ingestEvent(evt);
        if (evt.event_type === "final_result") {
          fetchTaskResult(taskId)
            .then((full) => {
              if (active) applyTaskResultSnapshot(full);
            })
            .catch(() => {});
        }
      },
      onConnectionChange: (state) => {
        if (active) setConnectionState(state);
      },
      onError: (msg) => {
        if (!active) return;
        setLoadError(msg);
        if (pollTimer === null) {
          pollTimer = window.setInterval(syncSnapshot, 3000);
        }
      },
    });

    return () => {
      active = false;
      unsubscribe();
      if (pollTimer !== null) window.clearInterval(pollTimer);
    };
  }, [
    taskId,
    runEpoch,
    resetActiveTask,
    applyStatusSnapshot,
    applyTaskResultSnapshot,
    ingestEvent,
    setConnectionState,
  ]);

  const completedAgentsCount = useMemo(
    () => AGENT_ORDER.filter((name) => agents[name].status === "completed").length,
    [agents]
  );

  const progressPct = useMemo(() => {
    if (taskStatus === "completed" || taskStatus === "completed_with_warnings") return 100;
    return Math.round((completedAgentsCount / AGENT_ORDER.length) * 100);
  }, [completedAgentsCount, taskStatus]);

  const isFinished = TERMINAL_STATUSES.has(taskStatus);

  const handleCancel = async () => {
    if (!taskId) return;
    setCancelling(true);
    try {
      await cancelTask(taskId);
    } catch (err) {
      setLoadError(extractApiError(err));
    } finally {
      setCancelling(false);
    }
  };

  const handleRetryFinalization = async () => {
    if (!taskId) return;
    setRetrying(true);
    setLoadError(null);
    try {
      await retryFinalization(taskId);
      const snapshot = await fetchTaskStatus(taskId);
      applyStatusSnapshot(snapshot);
      subscribeTaskStream(taskId, {
        onEvent: (evt) => {
          ingestEvent(evt);
          if (evt.event_type === "final_result") {
            fetchTaskResult(taskId).then(applyTaskResultSnapshot).catch(() => {});
          }
        },
        onConnectionChange: setConnectionState,
      });
    } catch (err) {
      setLoadError(extractApiError(err));
    } finally {
      setRetrying(false);
    }
  };

  const handleRetryTask = async () => {
    if (!taskId || retryingTask) return;
    setRetryingTask(true);
    setLoadError(null);
    try {
      const updated = await retryTask(taskId);
      upsertTask(updated);
      resetActiveTask(taskId);
      setRunEpoch((prev) => prev + 1);
    } catch (err) {
      setLoadError(extractApiError(err));
    } finally {
      setRetryingTask(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!taskId) return;
    setDeleting(true);
    setLoadError(null);
    try {
      await deleteTask(taskId);
      removeTask(taskId);
      setConfirmDeleteOpen(false);
      navigate("/history");
    } catch (err) {
      setLoadError(extractApiError(err));
      setConfirmDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6 p-6 lg:p-8">
        {/* Top Bar */}
        <div
          data-scroll-reveal
          className="dashboard-widget glass-panel flex flex-wrap items-start justify-between gap-4 rounded-2xl p-5"
        >
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-xs text-zinc-300">TASK {taskId?.slice(0, 8)}</span>
              <StatusBadge status={taskStatus} />
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/70 px-2.5 py-0.5 text-[11px] text-zinc-300">
                <Radio
                  className={`h-3 w-3 ${
                    connectionState === "connected"
                      ? "text-white"
                      : connectionState === "reconnecting"
                      ? "animate-pulse text-zinc-300"
                      : "text-zinc-500"
                  }`}
                />
                SSE: {connectionState}
              </span>
            </div>
            <h1 className="text-xl font-bold text-white">
              {taskTitle || "Live Multi-Agent Warroom"}
            </h1>
            <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-400">
              <span>
                Agents Completed: <strong className="text-white">{completedAgentsCount}/5</strong>
              </span>
              <span>
                Revisions: <strong className="text-white">{revisionCount}/2</strong>
              </span>
              {typeof durationSeconds === "number" && (
                <span>
                  Duration: <strong className="text-white">{durationSeconds.toFixed(1)}s</strong>
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {!isFinished && (
              <button
                type="button"
                onClick={handleCancel}
                disabled={cancelling}
                className="inline-flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-60"
              >
                <StopCircle className="h-4 w-4" />
                {cancelling ? "Cancelling..." : "Cancel Execution"}
              </button>
            )}
            {taskStatus === "partially_completed" && (
              <>
                <button
                  type="button"
                  onClick={handleRetryFinalization}
                  disabled={retrying}
                  className="inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20 disabled:opacity-60"
                >
                  <RotateCcw className="h-4 w-4" />
                  {retrying ? "Retrying Finalization..." : "Retry Finalization"}
                </button>
                <Link
                  to={`/results/${taskId}`}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#08080D] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-500"
                >
                  Inspect Preserved Outputs <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </>
            )}
            {(taskStatus === "completed" || taskStatus === "completed_with_warnings") && (
              <Link
                to={`/results/${taskId}`}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black shadow-lg shadow-white/10 transition hover:bg-zinc-200"
              >
                <FileText className="h-4 w-4" />
                Open Final Report <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
            <TaskActionButtons
              status={taskStatus}
              retrying={retryingTask}
              deleting={deleting}
              onRetry={handleRetryTask}
              onDelete={() => setConfirmDeleteOpen(true)}
            />
          </div>
        </div>

        {/* Real Progress Bar */}
        <div
          data-scroll-reveal
          data-reveal-delay="60ms"
          className="dashboard-widget glass-panel rounded-2xl p-4"
        >
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-medium text-zinc-300">Pipeline Completion (from backend state)</span>
            <span className="font-mono font-semibold text-white">{progressPct}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-black/70">
            <div
              className="h-full rounded-full bg-gradient-to-r from-zinc-400 to-white transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {(errorMessage || loadError) && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <div>
              <div className="font-semibold text-rose-300">Execution Notice</div>
              <p className="mt-0.5">{errorMessage || loadError}</p>
            </div>
          </div>
        )}

        {/* Interactive LangGraph Workflow Diagram */}
        <section data-scroll-reveal data-reveal-delay="100ms" className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Interactive Agent Workflow Graph</h2>
            <span className="text-xs text-[#94A3B8]">
              Synchronized directly with LangGraph node transitions
            </span>
          </div>
          <WorkflowGraph agents={agents} revisionCount={revisionCount} approved={approved} />
        </section>

        {/* 5 Agent Cards */}
        <section data-scroll-reveal data-reveal-delay="140ms" className="space-y-3">
          <h2 className="text-sm font-semibold text-white">Specialized Agent Status Cards</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {AGENT_ORDER.map((name) => (
              <AgentCard key={name} agent={agents[name]} />
            ))}
          </div>
        </section>

        {/* Critic & Timeline */}
        <div data-scroll-reveal data-reveal-delay="180ms" className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-6">
            <CriticPanel criticOutput={sharedContext.critic_output} revisionCount={revisionCount} />
            <SharedContextViewer context={sharedContext} />
          </div>

          <div className="dashboard-widget glass-panel rounded-2xl p-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Execution Timeline & Communication Logs
                </h3>
                <p className="text-xs text-zinc-400">
                  Real-time audit stream ({events.length} events)
                </p>
              </div>
            </div>
            <TimelineFeed events={events} />
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete Task?"
        taskTitle={taskTitle || taskId}
        loading={deleting}
        onCancel={() => !deleting && setConfirmDeleteOpen(false)}
        onConfirm={handleConfirmDelete}
      />
    </AppShell>
  );
};
