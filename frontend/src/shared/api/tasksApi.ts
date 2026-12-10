import { API_BASE_URL, apiClient } from "@/shared/api/client";
import type {
  AgentLog,
  HealthStatus,
  TaskCategory,
  TaskComplexity,
  TaskResult,
  TaskStatusSnapshot,
  TaskSummary,
  WarroomEvent,
} from "@/shared/types/warroom";

export interface CreateTaskPayload {
  prompt: string;
  title?: string;
  category: TaskCategory;
  complexity: TaskComplexity;
}

export async function fetchHealth(): Promise<HealthStatus> {
  const { data } = await apiClient.get<HealthStatus>("/api/health");
  return data;
}

export async function createTask(payload: CreateTaskPayload): Promise<TaskSummary> {
  const { data } = await apiClient.post<TaskSummary>("/api/tasks", payload);
  return data;
}

export async function fetchTasks(params?: {
  category?: string;
  status?: string;
  search?: string;
}): Promise<TaskSummary[]> {
  const { data } = await apiClient.get<TaskSummary[]>("/api/tasks", { params });
  return data;
}

export async function fetchTaskStatus(taskId: string): Promise<TaskStatusSnapshot> {
  const { data } = await apiClient.get<TaskStatusSnapshot>(`/api/tasks/${taskId}/status`);
  return data;
}

export async function fetchTaskLogs(taskId: string): Promise<AgentLog[]> {
  const { data } = await apiClient.get<AgentLog[]>(`/api/tasks/${taskId}/logs`);
  return data;
}

export async function fetchTaskResult(taskId: string): Promise<TaskResult> {
  const { data } = await apiClient.get<TaskResult>(`/api/tasks/${taskId}/result`);
  return data;
}

export async function cancelTask(taskId: string): Promise<{ task_id: string; status: string; message: string }> {
  const { data } = await apiClient.post(`/api/tasks/${taskId}/cancel`);
  return data;
}

export async function retryFinalization(taskId: string): Promise<{ task_id: string; status: string; message: string }> {
  const { data } = await apiClient.post(`/api/tasks/${taskId}/retry-finalization`);
  return data;
}

export async function retryTask(taskId: string): Promise<TaskSummary> {
  const { data } = await apiClient.post<TaskSummary>(`/api/tasks/${taskId}/retry`);
  return data;
}

export async function deleteTask(
  taskId: string
): Promise<{ task_id: string; deleted: boolean; message: string }> {
  const { data } = await apiClient.delete(`/api/tasks/${taskId}`);
  return data;
}

export interface StreamHandlers {
  onEvent: (event: WarroomEvent) => void;
  onConnectionChange?: (state: "connected" | "reconnecting" | "disconnected") => void;
  onError?: (message: string) => void;
}

const STREAM_EVENT_TYPES = [
  "task_retry_started",
  "agent_started",
  "agent_output",
  "agent_completed",
  "critic_approved",
  "critic_rejected",
  "revision_started",
  "finalization_started",
  "finalization_retrying",
  "finalization_retry_started",
  "finalization_failed",
  "final_result",
  "task_failed",
  "task_cancelled",
];

const TERMINAL_EVENTS = new Set(["final_result", "finalization_failed", "task_failed", "task_cancelled"]);

export function subscribeTaskStream(taskId: string, handlers: StreamHandlers): () => void {
  let closed = false;
  let source: EventSource | null = null;
  let reconnectTimer: number | null = null;
  let retryAttempt = 0;

  const connect = () => {
    if (closed) return;
    const url = `${API_BASE_URL}/api/tasks/${taskId}/stream`;
    source = new EventSource(url, { withCredentials: true });

    source.onopen = () => {
      retryAttempt = 0;
      handlers.onConnectionChange?.("connected");
    };

    const handlePayload = (rawEvent: MessageEvent) => {
      try {
        const parsed = JSON.parse(rawEvent.data) as WarroomEvent;
        handlers.onEvent(parsed);
        if (TERMINAL_EVENTS.has(parsed.event_type)) {
          closed = true;
          source?.close();
          handlers.onConnectionChange?.("disconnected");
        }
      } catch {
        // Ignore malformed frame
      }
    };

    for (const evtType of STREAM_EVENT_TYPES) {
      source.addEventListener(evtType, handlePayload);
    }
    source.onmessage = handlePayload;

    source.onerror = () => {
      if (closed) return;
      source?.close();
      retryAttempt += 1;
      if (retryAttempt > 6) {
        handlers.onConnectionChange?.("disconnected");
        handlers.onError?.("Lost connection to live event stream. Falling back to status polling.");
        return;
      }
      handlers.onConnectionChange?.("reconnecting");
      const delay = Math.min(1000 * Math.pow(1.6, retryAttempt), 8000);
      reconnectTimer = window.setTimeout(connect, delay);
    };
  };

  connect();

  return () => {
    closed = true;
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
    }
    source?.close();
  };
}
