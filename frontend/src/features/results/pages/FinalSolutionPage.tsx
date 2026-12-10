import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  FileText,
  History,
  Loader2,
  Printer,
  RotateCcw,
  ScrollText,
  ShieldAlert,
} from "lucide-react";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";
import { extractApiError } from "@/shared/api/client";
import { deleteTask, fetchTaskLogs, fetchTaskResult, retryFinalization, retryTask } from "@/shared/api/tasksApi";
import { ConfirmDialog } from "@/shared/components/ConfirmDialog";
import { StatusBadge } from "@/shared/components/StatusBadge";
import { TaskActionButtons } from "@/shared/components/TaskActionButtons";
import { AppShell } from "@/shared/layout/AppShell";
import { MarkdownRenderer } from "@/features/results/components/MarkdownRenderer";
import { useWarroomStore } from "@/features/warroom/store/warroomStore";
import type { AgentLog, TaskResult } from "@/shared/types/warroom";

export const FinalSolutionPage: React.FC = () => {
  const { taskId } = useParams<{ taskId: string }>();
  const navigate = useNavigate();
  const { upsertTask, removeTask, resetActiveTask } = useWarroomStore();
  const [result, setResult] = useState<TaskResult | null>(null);
  const [logs, setLogs] = useState<AgentLog[]>([]);
  const [showLogs, setShowLogs] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [retryingTask, setRetryingTask] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!taskId) return;
    let active = true;
    setLoading(true);
    setError(null);

    Promise.all([fetchTaskResult(taskId), fetchTaskLogs(taskId)])
      .then(([resData, logData]) => {
        if (!active) return;
        setResult(resData);
        setLogs(logData);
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
  }, [taskId]);

  const buildMarkdownExport = (res: TaskResult): string => {
    const sections: string[] = [
      `# ${res.final_result?.title || res.title}`,
      `**Status:** ${res.status} | **Critic Approved:** ${res.approved ? "Yes" : "No"} | **Score:** ${res.final_score ?? "N/A"}/100 | **Revisions:** ${res.revision_count}`,
      `## Original Problem\n${res.original_prompt}`,
    ];
    if (res.final_result?.executive_summary) {
      sections.push(`## Executive Summary\n${res.final_result.executive_summary}`);
    }
    if (res.final_result?.consolidated_markdown) {
      sections.push(res.final_result.consolidated_markdown);
    }
    if (res.developer_output?.database_schema) {
      sections.push(`## Database Schema\n\`\`\`sql\n${res.developer_output.database_schema}\n\`\`\``);
    }
    if (res.developer_output?.code_artifacts?.length) {
      sections.push(
        "## Code Artifacts\n" +
          res.developer_output.code_artifacts
            .map((a) => `### ${a.filename}\n${a.purpose}\n\`\`\`${a.language}\n${a.code}\n\`\`\``)
            .join("\n\n")
      );
    }
    return sections.join("\n\n");
  };

  const handleCopy = async () => {
    if (!result) return;
    const text = buildMarkdownExport(result);
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadMarkdown = () => {
    if (!result) return;
    const md = buildMarkdownExport(result);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `warroom-${result.task_id.slice(0, 8)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPdf = () => {
    window.print();
  };

  if (loading) {
    return (
      <AppShell>
        <div className="flex h-96 items-center justify-center gap-3 text-sm text-zinc-300">
          <Loader2 className="h-5 w-5 animate-spin text-white" />
          Loading final Warroom report...
        </div>
      </AppShell>
    );
  }

  if (error || !result) {
    return (
      <AppShell>
        <div className="mx-auto max-w-3xl p-8">
          <div className="glass-panel rounded-2xl p-6 text-sm text-zinc-200">
            <div className="font-semibold text-white">Could not load task report</div>
            <p className="mt-1">{error || "Task result unavailable."}</p>
            <Link
              to="/workspace"
              className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-white hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Return to Workspace
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  const research = result.research_output as Record<string, unknown> | null;
  const plan = result.planning_output as Record<string, unknown> | null;
  const dev = result.developer_output;
  const isUnapproved = result.approved === false || result.status === "completed_with_warnings";

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6 p-6 lg:p-8">
        {/* Action Header */}
        <div data-scroll-reveal className="no-print flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              to="/workspace"
              className="glass-panel inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-white/50"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Return to Workspace
            </Link>
            <Link
              to={`/warroom/${result.task_id}`}
              className="glass-panel inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-white/50"
            >
              Live Warroom View
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="glass-panel inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:border-white/50"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-white" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy Result"}
            </button>
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="glass-panel inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:border-white/50"
            >
              <Download className="h-3.5 w-3.5" /> Download Markdown
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-zinc-200"
            >
              <Printer className="h-3.5 w-3.5" /> Download PDF
            </button>
            <button
              type="button"
              onClick={() => setShowLogs((prev) => !prev)}
              className="glass-panel inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:border-white/50"
            >
              <ScrollText className="h-3.5 w-3.5" /> {showLogs ? "Hide Logs" : `View Logs (${logs.length})`}
            </button>
            <TaskActionButtons
              status={result.status}
              retrying={retryingTask}
              deleting={deleting}
              onRetry={async () => {
                if (!taskId || retryingTask) return;
                setRetryingTask(true);
                try {
                  const updated = await retryTask(taskId);
                  upsertTask(updated);
                  resetActiveTask(taskId);
                  navigate(`/warroom/${taskId}`);
                } catch (err) {
                  setError(extractApiError(err));
                  setRetryingTask(false);
                }
              }}
              onDelete={() => setConfirmDeleteOpen(true)}
            />
          </div>
        </div>

        {/* Partial Completion / Finalization Retry Banner */}
        {result.status === "partially_completed" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/50 bg-amber-500/10 p-4 text-xs text-amber-200">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              <div>
                <div className="font-bold text-amber-300">
                  Partially Completed — Finalization Failed (Upstream Agent Outputs Preserved)
                </div>
                <p className="mt-1">
                  Researcher, Planner, Developer, and Critic outputs below are intact. You can retry
                  only Manager finalization without rerunning all five agents.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={retrying}
              onClick={async () => {
                if (!taskId) return;
                setRetrying(true);
                try {
                  await retryFinalization(taskId);
                  navigate(`/warroom/${taskId}`);
                } catch (err) {
                  setError(extractApiError(err));
                  setRetrying(false);
                }
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {retrying ? "Starting Retry..." : "Retry Finalization"}
            </button>
          </div>
        )}

        {/* Unapproved Warning Banner */}
        {isUnapproved && result.status !== "partially_completed" && (
          <div className="flex items-start gap-3 rounded-2xl border border-amber-500/50 bg-amber-500/10 p-4 text-xs text-amber-200">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div>
              <div className="font-bold text-amber-300">
                Completed With Warnings — Not Approved by Critic
              </div>
              <p className="mt-1">
                The maximum limit of 2 revision attempts was reached without Critic approval. Review
                remaining issues carefully before implementing.
              </p>
              {result.final_result?.warnings?.map((w, i) => (
                <p key={i} className="mt-1 text-amber-100">
                  • {w}
                </p>
              ))}
            </div>
          </div>
        )}

        {/* Title & Execution Metrics */}
        <section
          data-scroll-reveal
          data-reveal-delay="60ms"
          className="dashboard-widget glass-panel rounded-2xl p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg border border-white/25 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white">
                {result.category}
              </span>
              <StatusBadge status={result.status} />
            </div>
            <span className="font-mono text-xs text-zinc-400">
              {new Date(result.created_at).toLocaleString()}
            </span>
          </div>
          <h1 className="mt-3 text-2xl font-bold text-white">
            {result.final_result?.title || result.title}
          </h1>

          <div className="mt-4 rounded-xl border border-white/12 bg-black/65 p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Original Problem
            </div>
            <p className="mt-1.5 whitespace-pre-wrap text-sm text-zinc-200">
              {result.original_prompt}
            </p>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-white/12 bg-black/65 p-3">
              <div className="text-[11px] text-zinc-400">Critic Score</div>
              <div className="mt-1 text-lg font-bold text-white">
                {result.final_score !== null && result.final_score !== undefined
                  ? `${result.final_score}/100`
                  : "—"}
              </div>
            </div>
            <div className="rounded-xl border border-white/12 bg-black/65 p-3">
              <div className="text-[11px] text-zinc-400">Revision Loops</div>
              <div className="mt-1 text-lg font-bold text-white">{result.revision_count} / 2</div>
            </div>
            <div className="rounded-xl border border-white/12 bg-black/65 p-3">
              <div className="text-[11px] text-zinc-400">Duration</div>
              <div className="mt-1 text-lg font-bold text-white">
                {typeof result.duration_seconds === "number"
                  ? `${result.duration_seconds.toFixed(1)}s`
                  : "—"}
              </div>
            </div>
            <div className="rounded-xl border border-white/12 bg-black/65 p-3">
              <div className="text-[11px] text-zinc-400">Token Consumption</div>
              <div className="mt-1 text-lg font-bold text-white">
                {result.token_usage?.total_tokens
                  ? result.token_usage.total_tokens.toLocaleString()
                  : "—"}
              </div>
            </div>
          </div>
        </section>

        {/* Executive Summary & Final Consolidated Solution */}
        {result.final_result && (
          <section
            data-scroll-reveal
            data-reveal-delay="100ms"
            className="dashboard-widget glass-panel space-y-4 rounded-2xl p-6"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <FileText className="h-4 w-4" /> Executive Summary & Consolidated Solution
            </div>
            {result.final_result.executive_summary && (
              <p className="rounded-xl border border-white/12 bg-black/65 p-4 text-sm leading-relaxed text-zinc-200">
                {result.final_result.executive_summary}
              </p>
            )}
            {(result.final_result.problem_analysis || result.final_result.proposed_solution) && (
              <div className="grid gap-4 md:grid-cols-2">
                {result.final_result.problem_analysis && (
                  <div className="rounded-xl border border-white/12 bg-black/65 p-4 text-xs">
                    <div className="font-semibold text-white">Problem Analysis</div>
                    <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-zinc-300">
                      {result.final_result.problem_analysis}
                    </p>
                  </div>
                )}
                {result.final_result.proposed_solution && (
                  <div className="rounded-xl border border-white/12 bg-black/65 p-4 text-xs">
                    <div className="font-semibold text-white">Proposed Solution</div>
                    <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-zinc-300">
                      {result.final_result.proposed_solution}
                    </p>
                  </div>
                )}
              </div>
            )}
            {result.final_result.remaining_recommendations &&
              result.final_result.remaining_recommendations.length > 0 && (
                <div className="rounded-xl border border-white/12 bg-black/65 p-4 text-xs">
                  <div className="font-semibold text-zinc-200">Remaining Recommendations</div>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-300">
                    {result.final_result.remaining_recommendations.map((rec, idx) => (
                      <li key={idx}>{rec}</li>
                    ))}
                  </ul>
                </div>
              )}
            {result.final_result.consolidated_markdown && (
              <MarkdownRenderer content={result.final_result.consolidated_markdown} />
            )}
          </section>
        )}

        {/* Research & Implementation Plan */}
        <div className="grid gap-6 lg:grid-cols-2">
          {research && (
            <section
              data-scroll-reveal
              data-reveal-delay="120ms"
              className="dashboard-widget glass-panel rounded-2xl p-6"
            >
              <h2 className="text-base font-bold text-white">Research Findings</h2>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                {String(research.domain_overview || "")}
              </p>
              {Array.isArray(research.verified_facts) && research.verified_facts.length > 0 && (
                <div className="mt-4">
                  <div className="text-xs font-semibold text-emerald-400">Verified Facts</div>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-slate-300">
                    {(research.verified_facts as string[]).map((f, idx) => (
                      <li key={idx}>{f}</li>
                    ))}
                  </ul>
                </div>
              )}
              {Array.isArray(research.assumptions) && research.assumptions.length > 0 && (
                <div className="mt-4">
                  <div className="text-xs font-semibold text-amber-400">Explicit Assumptions</div>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-slate-300">
                    {(research.assumptions as string[]).map((a, idx) => (
                      <li key={idx}>{a}</li>
                    ))}
                  </ul>
                </div>
              )}
              {Array.isArray(research.risks) && research.risks.length > 0 && (
                <div className="mt-4">
                  <div className="text-xs font-semibold text-rose-400">Identified Risks</div>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-slate-300">
                    {(research.risks as string[]).map((r, idx) => (
                      <li key={idx}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          {plan && (
            <section
              data-scroll-reveal
              data-reveal-delay="160ms"
              className="dashboard-widget glass-panel rounded-2xl p-6"
            >
              <h2 className="text-base font-bold text-white">Implementation Plan</h2>
              <p className="mt-2 text-xs leading-relaxed text-zinc-300">
                {String(plan.strategy_summary || "")}
              </p>
              {Array.isArray(plan.phases) && (
                <div className="mt-4 space-y-3">
                  {(plan.phases as Array<Record<string, unknown>>).map((phase, idx) => (
                    <div key={idx} className="rounded-xl border border-white/12 bg-black/65 p-3">
                      <div className="text-xs font-semibold text-white">
                        Phase {String(phase.phase_number ?? idx + 1)}: {String(phase.name || "")}
                      </div>
                      <p className="mt-1 text-xs text-zinc-300">{String(phase.objective || "")}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Technical Solution, Database Design & Code Artifacts */}
        {dev && (
          <section
            data-scroll-reveal
            className="dashboard-widget glass-panel space-y-5 rounded-2xl p-6"
          >
            <h2 className="text-base font-bold text-white">Technical Solution & Artifacts</h2>
            {dev.architecture_design && (
              <div className="rounded-xl border border-white/12 bg-black/65 p-4">
                <div className="text-xs font-semibold text-white">Architecture Design</div>
                <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-zinc-200">
                  {dev.architecture_design}
                </p>
              </div>
            )}

            {dev.database_schema && (
              <div>
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-white">
                  <Database className="h-4 w-4 text-white" /> Database Schema
                </div>
                <SyntaxHighlighter
                  style={oneDark}
                  language="sql"
                  customStyle={{ borderRadius: "0.75rem", background: "#09090B", fontSize: "0.78rem" }}
                >
                  {dev.database_schema}
                </SyntaxHighlighter>
              </div>
            )}

            {dev.api_specifications && dev.api_specifications.length > 0 && (
              <div>
                <div className="mb-2 text-xs font-semibold text-white">API Specifications</div>
                <div className="space-y-2">
                  {dev.api_specifications.map((ep, i) => (
                    <div key={i} className="rounded-xl border border-white/12 bg-black/65 p-3 text-xs">
                      <span className="mr-2 rounded border border-white/20 bg-white/10 px-2 py-0.5 font-mono font-bold text-white">
                        {ep.method}
                      </span>
                      <span className="font-mono text-zinc-200">{ep.path}</span>
                      <p className="mt-1 text-zinc-300">{ep.purpose}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {dev.code_artifacts && dev.code_artifacts.length > 0 && (
              <div className="space-y-4">
                <div className="text-xs font-semibold text-white">Generated Code Artifacts</div>
                {dev.code_artifacts.map((art, idx) => (
                  <div key={idx} className="rounded-xl border border-white/12 bg-black/65 p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-white">
                        {art.filename}
                      </span>
                      <span className="text-[11px] text-zinc-400">{art.purpose}</span>
                    </div>
                    <SyntaxHighlighter
                      style={oneDark}
                      language={art.language || "text"}
                      customStyle={{ borderRadius: "0.5rem", background: "#050507", fontSize: "0.78rem" }}
                    >
                      {art.code}
                    </SyntaxHighlighter>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Critic Evaluations & Revision History */}
        <div className="grid gap-6 lg:grid-cols-2">
          <section
            data-scroll-reveal
            className="dashboard-widget glass-panel rounded-2xl p-6"
          >
            <h2 className="text-base font-bold text-white">Critic Evaluation History</h2>
            <div className="mt-3 space-y-3">
              {result.critic_reviews.map((rev) => (
                <div key={rev.id} className="rounded-xl border border-white/12 bg-black/65 p-4 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">Pass #{rev.iteration + 1}</span>
                    <span
                      className={`inline-flex items-center gap-1 font-bold ${
                        rev.approved ? "text-white" : "text-zinc-300"
                      }`}
                    >
                      {rev.approved ? <CheckCircle2 className="h-3.5 w-3.5" /> : <ShieldAlert className="h-3.5 w-3.5" />}
                      {rev.score}/100 ({rev.approved ? "Approved" : "Rejected"})
                    </span>
                  </div>
                  <p className="mt-2 text-zinc-300">{rev.summary}</p>
                  {rev.issues.length > 0 && (
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-zinc-300">
                      {rev.issues.map((iss, i) => (
                        <li key={i}>{iss}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section
            data-scroll-reveal
            data-reveal-delay="80ms"
            className="dashboard-widget glass-panel rounded-2xl p-6"
          >
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-white" />
              <h2 className="text-base font-bold text-white">Revision History</h2>
            </div>
            {result.revisions.length === 0 ? (
              <p className="mt-3 text-xs text-zinc-400">
                No revisions were required — approved on the initial pass.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {result.revisions.map((rev) => (
                  <div key={rev.id} className="rounded-xl border border-white/12 bg-black/65 p-4 text-xs">
                    <div className="font-semibold text-white">Revision #{rev.iteration}</div>
                    <div className="mt-1.5 text-zinc-400">
                      <strong className="text-zinc-200">Feedback:</strong> {rev.feedback}
                    </div>
                    {rev.changes_summary && (
                      <div className="mt-1.5 text-zinc-200">
                        <strong>Changes Applied:</strong> {rev.changes_summary}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {result.final_result?.agent_contributions && (
              <div className="mt-5 border-t border-white/10 pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Agent Contribution Summary
                </h3>
                <div className="mt-2 space-y-1.5 text-xs">
                  {Object.entries(result.final_result.agent_contributions).map(([agent, note]) => (
                    <div key={agent} className="text-zinc-300">
                      <strong className="text-white">{agent}:</strong> {note}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Agent Logs Drawer */}
        {showLogs && (
          <section className="dashboard-widget glass-panel rounded-2xl p-6">
            <h2 className="mb-3 text-base font-bold text-white">Complete Execution Logs</h2>
            <div className="max-h-96 space-y-2 overflow-y-auto">
              {logs.map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/12 bg-black/65 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-white">{entry.agent_name}</span>{" "}
                    <span className="font-mono text-[10px] text-zinc-500">[{entry.event_type}]</span>{" "}
                    <span className="text-zinc-200">{entry.message}</span>
                  </div>
                  <span className="font-mono text-[10px] text-zinc-500">
                    {new Date(entry.created_at).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete Task?"
        taskTitle={result.final_result?.title || result.title}
        loading={deleting}
        onCancel={() => !deleting && setConfirmDeleteOpen(false)}
        onConfirm={async () => {
          if (!taskId) return;
          setDeleting(true);
          try {
            await deleteTask(taskId);
            removeTask(taskId);
            setConfirmDeleteOpen(false);
            navigate("/history");
          } catch (err) {
            setError(extractApiError(err));
            setConfirmDeleteOpen(false);
          } finally {
            setDeleting(false);
          }
        }}
      />
    </AppShell>
  );
};
