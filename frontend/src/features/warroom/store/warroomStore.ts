import { create } from "zustand";
import type {
  AgentExecution,
  AgentName,
  AgentStatus,
  CriticReview,
  HealthStatus,
  RevisionRecord,
  TaskResult,
  TaskStatus,
  TaskStatusSnapshot,
  TaskSummary,
  WarroomEvent,
} from "@/shared/types/warroom";

export interface AgentLiveState {
  name: AgentName;
  role: string;
  status: AgentStatus;
  currentActivity: string;
  startedAt?: string | null;
  completedAt?: string | null;
  executionTime?: number | null;
  hasOutput: boolean;
  inputData?: Record<string, unknown> | null;
  outputData?: Record<string, unknown> | null;
  iteration: number;
}

export const AGENT_METADATA: Record<AgentName, { role: string; description: string }> = {
  Manager: {
    role: "Chief Orchestrator",
    description: "Decomposes tasks, delegates subtasks, coordinates revisions, and consolidates final reports.",
  },
  Researcher: {
    role: "Research & Intelligence Specialist",
    description: "Separates verified facts from assumptions, maps constraints, technologies, and risks.",
  },
  Planner: {
    role: "Strategy & Planning Specialist",
    description: "Builds phased execution roadmaps, dependencies, priorities, and measurable criteria.",
  },
  Developer: {
    role: "Technical Solution Specialist",
    description: "Produces architecture, DB schemas, API specs, code artifacts, and targeted revisions.",
  },
  Critic: {
    role: "Independent Quality Assurance Specialist",
    description: "Audits requirements, security, correctness, and enforces bounded revision quality.",
  },
};

const ALL_AGENTS: AgentName[] = ["Manager", "Researcher", "Planner", "Developer", "Critic"];

export function createInitialAgents(): Record<AgentName, AgentLiveState> {
  return {
    Manager: { name: "Manager", role: AGENT_METADATA.Manager.role, status: "idle", currentActivity: "Waiting for task", hasOutput: false, iteration: 0 },
    Researcher: { name: "Researcher", role: AGENT_METADATA.Researcher.role, status: "idle", currentActivity: "Waiting for delegation", hasOutput: false, iteration: 0 },
    Planner: { name: "Planner", role: AGENT_METADATA.Planner.role, status: "idle", currentActivity: "Waiting for research", hasOutput: false, iteration: 0 },
    Developer: { name: "Developer", role: AGENT_METADATA.Developer.role, status: "idle", currentActivity: "Waiting for strategy", hasOutput: false, iteration: 0 },
    Critic: { name: "Critic", role: AGENT_METADATA.Critic.role, status: "idle", currentActivity: "Waiting for solution", hasOutput: false, iteration: 0 },
  };
}

interface WarroomStore {
  health: HealthStatus | null;
  tasks: TaskSummary[];
  activeTaskId: string | null;
  taskStatus: TaskStatus;
  taskTitle: string;
  originalPrompt: string;
  revisionCount: number;
  approved: boolean | null;
  finalScore: number | null;
  errorMessage: string | null;
  durationSeconds: number | null;
  connectionState: "connected" | "reconnecting" | "disconnected";
  agents: Record<AgentName, AgentLiveState>;
  events: WarroomEvent[];
  seenEventIds: Set<string>;
  criticReviews: CriticReview[];
  revisions: RevisionRecord[];
  executions: AgentExecution[];
  sharedContext: {
    manager_analysis: Record<string, unknown> | null;
    research_output: Record<string, unknown> | null;
    planning_output: Record<string, unknown> | null;
    developer_output: Record<string, unknown> | null;
    critic_output: Record<string, unknown> | null;
  };

  setHealth: (health: HealthStatus | null) => void;
  setTasks: (tasks: TaskSummary[]) => void;
  upsertTask: (task: TaskSummary) => void;
  removeTask: (taskId: string) => void;
  resetActiveTask: (taskId: string) => void;
  setConnectionState: (state: "connected" | "reconnecting" | "disconnected") => void;
  applyStatusSnapshot: (snapshot: TaskStatusSnapshot) => void;
  applyTaskResultSnapshot: (result: TaskResult) => void;
  ingestEvent: (event: WarroomEvent) => void;
}

export const useWarroomStore = create<WarroomStore>((set) => ({
  health: null,
  tasks: [],
  activeTaskId: null,
  taskStatus: "pending",
  taskTitle: "",
  originalPrompt: "",
  revisionCount: 0,
  approved: null,
  finalScore: null,
  errorMessage: null,
  durationSeconds: null,
  connectionState: "disconnected",
  agents: createInitialAgents(),
  events: [],
  seenEventIds: new Set<string>(),
  criticReviews: [],
  revisions: [],
  executions: [],
  sharedContext: {
    manager_analysis: null,
    research_output: null,
    planning_output: null,
    developer_output: null,
    critic_output: null,
  },

  setHealth: (health) => set({ health }),
  setTasks: (tasks) => set({ tasks }),
  upsertTask: (task) =>
    set((state) => {
      const exists = state.tasks.some((t) => t.id === task.id);
      return {
        tasks: exists
          ? state.tasks.map((t) => (t.id === task.id ? task : t))
          : [task, ...state.tasks],
      };
    }),
  removeTask: (taskId) =>
    set((state) => ({
      tasks: state.tasks.filter((t) => t.id !== taskId),
      activeTaskId: state.activeTaskId === taskId ? null : state.activeTaskId,
    })),

  resetActiveTask: (taskId) =>
    set({
      activeTaskId: taskId,
      taskStatus: "pending",
      taskTitle: "",
      originalPrompt: "",
      revisionCount: 0,
      approved: null,
      finalScore: null,
      errorMessage: null,
      durationSeconds: null,
      agents: createInitialAgents(),
      events: [],
      seenEventIds: new Set<string>(),
      criticReviews: [],
      revisions: [],
      executions: [],
      sharedContext: {
        manager_analysis: null,
        research_output: null,
        planning_output: null,
        developer_output: null,
        critic_output: null,
      },
    }),

  setConnectionState: (connectionState) => set({ connectionState }),

  applyStatusSnapshot: (snapshot) =>
    set((state) => {
      const nextAgents = { ...state.agents };
      for (const name of ALL_AGENTS) {
        const exec = snapshot.agents[name];
        if (exec) {
          nextAgents[name] = {
            ...nextAgents[name],
            status: exec.status,
            currentActivity: exec.current_activity || nextAgents[name].currentActivity,
            startedAt: exec.started_at,
            completedAt: exec.completed_at,
            executionTime: exec.execution_time,
            hasOutput: Boolean(exec.output_data),
            inputData: exec.input_data ?? nextAgents[name].inputData,
            outputData: exec.output_data ?? nextAgents[name].outputData,
            iteration: exec.iteration,
          };
        }
      }
      return {
        activeTaskId: snapshot.task_id,
        taskStatus: snapshot.status,
        revisionCount: snapshot.revision_count,
        approved: snapshot.approved ?? state.approved,
        finalScore: snapshot.final_score ?? state.finalScore,
        errorMessage: snapshot.error_message ?? state.errorMessage,
        durationSeconds: snapshot.duration_seconds ?? state.durationSeconds,
        agents: nextAgents,
      };
    }),

  applyTaskResultSnapshot: (result) =>
    set((state) => {
      const nextAgents = { ...state.agents };
      for (const ex of result.executions) {
        const name = ex.agent_name as AgentName;
        if (ALL_AGENTS.includes(name)) {
          nextAgents[name] = {
            ...nextAgents[name],
            status: ex.status,
            currentActivity: ex.current_activity || nextAgents[name].currentActivity,
            startedAt: ex.started_at,
            completedAt: ex.completed_at,
            executionTime: ex.execution_time,
            hasOutput: Boolean(ex.output_data),
            inputData: ex.input_data ?? nextAgents[name].inputData,
            outputData: ex.output_data ?? nextAgents[name].outputData,
            iteration: ex.iteration,
          };
        }
      }
      return {
        activeTaskId: result.task_id,
        taskTitle: result.title,
        originalPrompt: result.original_prompt,
        taskStatus: result.status,
        revisionCount: result.revision_count,
        approved: result.approved ?? null,
        finalScore: result.final_score ?? null,
        durationSeconds: result.duration_seconds ?? state.durationSeconds,
        criticReviews: result.critic_reviews,
        revisions: result.revisions,
        executions: result.executions,
        agents: nextAgents,
        sharedContext: {
          manager_analysis: result.manager_analysis ?? null,
          research_output: result.research_output ?? null,
          planning_output: result.planning_output ?? null,
          developer_output: (result.developer_output as Record<string, unknown> | null) ?? null,
          critic_output:
            result.critic_reviews.length > 0
              ? (result.critic_reviews[result.critic_reviews.length - 1] as unknown as Record<string, unknown>)
              : null,
        },
      };
    }),

  ingestEvent: (event) =>
    set((state) => {
      if (state.seenEventIds.has(event.event_id)) {
        return state;
      }
      const nextSeen = new Set(state.seenEventIds);
      nextSeen.add(event.event_id);

      const nextAgents = { ...state.agents };
      const nextContext = { ...state.sharedContext };
      let nextTaskStatus = state.taskStatus;
      let nextRevisionCount = state.revisionCount;
      let nextApproved = state.approved;
      let nextScore = state.finalScore;
      let nextError = state.errorMessage;

      if (event.agent_name !== "System" && ALL_AGENTS.includes(event.agent_name as AgentName)) {
        const agentKey = event.agent_name as AgentName;
        const current = nextAgents[agentKey];
        const outputPayload = event.output as Record<string, unknown> | undefined;
        const dataField =
          outputPayload && "data" in outputPayload
            ? (outputPayload.data as Record<string, unknown>)
            : outputPayload;

        const iteration =
          outputPayload && typeof outputPayload.iteration === "number"
            ? outputPayload.iteration
            : current.iteration;

        nextAgents[agentKey] = {
          ...current,
          status: event.status,
          currentActivity: event.message,
          iteration,
          startedAt:
            event.event_type === "agent_started" ? event.timestamp : current.startedAt,
          completedAt:
            event.event_type === "agent_completed" ? event.timestamp : current.completedAt,
          executionTime:
            outputPayload && typeof outputPayload.execution_time === "number"
              ? outputPayload.execution_time
              : current.executionTime,
          hasOutput:
            event.event_type === "agent_output" ||
            event.event_type === "critic_approved" ||
            event.event_type === "critic_rejected"
              ? true
              : current.hasOutput,
          outputData:
            event.event_type === "agent_output" && dataField
              ? dataField
              : current.outputData,
        };

        if (event.event_type === "agent_output" && dataField) {
          if (agentKey === "Manager" && iteration === 0) nextContext.manager_analysis = dataField;
          if (agentKey === "Researcher") nextContext.research_output = dataField;
          if (agentKey === "Planner") nextContext.planning_output = dataField;
          if (agentKey === "Developer") nextContext.developer_output = dataField;
          if (agentKey === "Critic") nextContext.critic_output = dataField;
        }

        if (event.event_type === "revision_started" && outputPayload && typeof outputPayload.iteration === "number") {
          nextRevisionCount = Math.max(nextRevisionCount, outputPayload.iteration);
        }

        if (event.event_type === "critic_approved" || event.event_type === "critic_rejected") {
          const evalObj = outputPayload?.evaluation as Record<string, unknown> | undefined;
          if (evalObj) {
            nextContext.critic_output = evalObj;
            if (typeof evalObj.approved === "boolean") nextApproved = evalObj.approved;
            if (typeof evalObj.score === "number") nextScore = evalObj.score;
          }
        }
      }

      if (
        event.event_type === "task_retry_started"
      ) {
        nextTaskStatus = "pending";
        nextError = null;
        nextRevisionCount = 0;
        nextApproved = null;
        nextScore = null;
      } else if (
        (event.event_type === "agent_started" || event.event_type === "finalization_retry_started") &&
        (state.taskStatus === "pending" || state.taskStatus === "partially_completed")
      ) {
        nextTaskStatus = "running";
        nextError = null;
      } else if (event.event_type === "final_result") {
        const out = event.output as Record<string, unknown> | undefined;
        nextTaskStatus =
          out?.status === "completed_with_warnings" ? "completed_with_warnings" : "completed";
        nextError = null;
        if (typeof out?.approved === "boolean") nextApproved = out.approved;
        if (typeof out?.score === "number") nextScore = out.score;
      } else if (event.event_type === "finalization_failed") {
        nextTaskStatus = "partially_completed";
        nextError = event.message;
      } else if (event.event_type === "task_failed") {
        nextTaskStatus = "failed";
        nextError = event.message;
      } else if (event.event_type === "task_cancelled") {
        nextTaskStatus = "cancelled";
        nextError = event.message;
      }

      return {
        seenEventIds: nextSeen,
        events: [...state.events, event],
        agents: nextAgents,
        sharedContext: nextContext,
        taskStatus: nextTaskStatus,
        revisionCount: nextRevisionCount,
        approved: nextApproved,
        finalScore: nextScore,
        errorMessage: nextError,
      };
    }),
}));
