export type TaskCategory =
  | "Software Engineering"
  | "Research"
  | "Business"
  | "Project Planning"
  | "Data Analysis"
  | "General Problem Solving";

export type TaskComplexity = "auto" | "low" | "medium" | "high";

export type AgentName = "Manager" | "Researcher" | "Planner" | "Developer" | "Critic";

export type AgentStatus =
  | "idle"
  | "pending"
  | "running"
  | "completed"
  | "failed"
  | "reviewing"
  | "revising";

export type TaskStatus =
  | "pending"
  | "running"
  | "completed"
  | "completed_with_warnings"
  | "partially_completed"
  | "failed"
  | "cancelled";

export interface WarroomEvent {
  event_id: string;
  task_id: string;
  agent_name: AgentName | "System";
  event_type: string;
  status: AgentStatus;
  message: string;
  timestamp: string;
  output?: Record<string, unknown> | null;
}

export interface AgentExecution {
  id: string;
  task_id: string;
  agent_name: string;
  iteration: number;
  status: AgentStatus;
  current_activity?: string | null;
  input_data?: Record<string, unknown> | null;
  output_data?: Record<string, unknown> | null;
  started_at?: string | null;
  completed_at?: string | null;
  execution_time?: number | null;
  token_usage?: Record<string, number> | null;
  error_message?: string | null;
}

export interface AgentLog {
  id: number;
  event_id: string;
  task_id: string;
  agent_name: string;
  event_type: string;
  status: string;
  message: string;
  payload?: Record<string, unknown> | null;
  created_at: string;
}

export interface CriticReview {
  id: number;
  task_id: string;
  iteration: number;
  score: number;
  approved: boolean;
  issues: string[];
  suggestions: string[];
  summary: string;
  created_at: string;
}

export interface RevisionRecord {
  id: number;
  task_id: string;
  iteration: number;
  previous_output: Record<string, unknown>;
  feedback: string;
  revised_output?: Record<string, unknown> | null;
  changes_summary?: string | null;
  created_at: string;
}

export interface TaskSummary {
  id: string;
  title: string;
  original_prompt: string;
  category: string;
  complexity: string;
  status: TaskStatus;
  revision_count: number;
  final_score?: number | null;
  approved?: boolean | null;
  created_at: string;
  started_at?: string | null;
  completed_at?: string | null;
  duration_seconds?: number | null;
}

export interface TaskStatusSnapshot {
  task_id: string;
  status: TaskStatus;
  revision_count: number;
  approved?: boolean | null;
  final_score?: number | null;
  error_message?: string | null;
  agents: Record<string, AgentExecution>;
  duration_seconds?: number | null;
}

export interface CodeArtifact {
  filename: string;
  language: string;
  purpose: string;
  code: string;
}

export interface ApiEndpointSpec {
  method: string;
  path: string;
  purpose: string;
  request_summary?: string;
  response_summary?: string;
}

export interface TaskResult {
  task_id: string;
  title: string;
  original_prompt: string;
  category: string;
  complexity: string;
  status: TaskStatus;
  approved?: boolean | null;
  final_score?: number | null;
  revision_count: number;
  created_at: string;
  completed_at?: string | null;
  duration_seconds?: number | null;
  token_usage?: {
    input_tokens?: number;
    output_tokens?: number;
    total_tokens?: number;
  } | null;
  final_result?: {
    title?: string;
    executive_summary?: string;
    problem_analysis?: string;
    proposed_solution?: string;
    architecture?: string;
    implementation_details?: string;
    critic_evaluation?: string;
    revision_history_summary?: string;
    final_score?: number;
    approval_status?: "approved" | "approved_with_revisions" | "not_approved";
    remaining_recommendations?: string[];
    consolidated_markdown?: string;
    key_decisions?: string[];
    agent_contributions?: Record<string, string>;
    quality_verdict?: string;
    warnings?: string[];
  } | null;
  manager_analysis?: Record<string, unknown> | null;
  research_output?: Record<string, unknown> | null;
  planning_output?: Record<string, unknown> | null;
  developer_output?: {
    solution_overview?: string;
    architecture_design?: string;
    components?: string[];
    database_schema?: string;
    api_specifications?: ApiEndpointSpec[];
    code_artifacts?: CodeArtifact[];
    implementation_steps?: string[];
    security_and_reliability?: string[];
    changes_addressed?: string[];
  } | null;
  critic_reviews: CriticReview[];
  revisions: RevisionRecord[];
  executions: AgentExecution[];
}

export interface HealthStatus {
  status: "healthy" | "degraded";
  database: "connected" | "error";
  gemini_configured: boolean;
  gemini_model: string;
  active_tasks: number;
}

export interface AuthUser {
  id: string;
  full_name: string;
  email: string;
  auth_provider: string;
  picture_url?: string | null;
  created_at: string;
  last_login_at?: string | null;
}

export interface AuthConfig {
  google_enabled: boolean;
  google_client_id: string | null;
  email_reset_enabled: boolean;
}

export interface AuthResponse {
  user: AuthUser;
  csrf_token: string;
  message: string;
}
