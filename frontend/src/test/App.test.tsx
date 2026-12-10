import "@testing-library/jest-dom/vitest";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AppRoutes } from "@/App";
import { computeScrollReadYaw } from "@/features/landing/components/WarroomRobotCanvas";
import * as authApi from "@/features/auth/api/authApi";
import * as tasksApi from "@/shared/api/tasksApi";
import { useAuthStore } from "@/features/auth/store/authStore";
import type { AuthUser, TaskResult, TaskStatusSnapshot, TaskSummary } from "@/shared/types/warroom";

vi.mock("@/features/auth/api/authApi", async () => {
  const actual = await vi.importActual<typeof import("@/features/auth/api/authApi")>("@/features/auth/api/authApi");
  return {
    ...actual,
    fetchAuthConfig: vi.fn(),
    fetchCurrentUser: vi.fn(),
    registerWithEmail: vi.fn(),
    loginWithEmail: vi.fn(),
    loginWithGoogle: vi.fn(),
    logoutSession: vi.fn(),
    requestPasswordReset: vi.fn(),
    confirmPasswordReset: vi.fn(),
  };
});

vi.mock("@/shared/api/tasksApi", async () => {
  const actual = await vi.importActual<typeof import("@/shared/api/tasksApi")>("@/shared/api/tasksApi");
  return {
    ...actual,
    fetchHealth: vi.fn(),
    fetchTasks: vi.fn(),
    createTask: vi.fn(),
    fetchTaskStatus: vi.fn(),
    fetchTaskResult: vi.fn(),
    fetchTaskLogs: vi.fn(),
    cancelTask: vi.fn(),
    retryTask: vi.fn(),
    deleteTask: vi.fn(),
    subscribeTaskStream: vi.fn(),
  };
});

const SAMPLE_USER: AuthUser = {
  id: "user-123",
  full_name: "Ada Lovelace",
  email: "ada@warroom.ai",
  auth_provider: "email",
  picture_url: null,
  created_at: "2026-12-01T00:00:00Z",
  last_login_at: "2026-12-02T00:00:00Z",
};

const SAMPLE_TASK: TaskSummary = {
  id: "task-123",
  title: "Student Management System",
  original_prompt: "Design a complete student management system with auth and APIs.",
  category: "Software Engineering",
  complexity: "high",
  status: "completed",
  revision_count: 1,
  final_score: 91,
  approved: true,
  created_at: "2026-12-01T05:00:00Z",
  duration_seconds: 12.4,
};

describe("WARROOM AI Frontend Suite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(authApi.fetchAuthConfig).mockResolvedValue({
      google_enabled: false,
      google_client_id: null,
      email_reset_enabled: false,
    });
    vi.mocked(authApi.fetchCurrentUser).mockResolvedValue(SAMPLE_USER);
    vi.mocked(authApi.logoutSession).mockResolvedValue();
    useAuthStore.setState({
      user: SAMPLE_USER,
      authStatus: "authenticated",
      initialized: true,
      authConfig: {
        google_enabled: false,
        google_client_id: null,
        email_reset_enabled: false,
      },
    });
    vi.mocked(tasksApi.fetchHealth).mockResolvedValue({
      status: "healthy",
      database: "connected",
      gemini_configured: false,
      gemini_model: "gemini-2.5-flash",
      active_tasks: 0,
    });
    vi.mocked(tasksApi.fetchTasks).mockResolvedValue([SAMPLE_TASK]);
  });

  it("renders landing page with required tagline, CTA, and 5 agents", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>
    );
    expect(document.title).toBe("WARROOM AI — One Problem. Multiple Minds. One Solution.");
    expect(document.head.querySelector('meta[name="description"]')?.getAttribute("content")).toBe(
      "Five specialized AI agents collaborate, critique and refine solutions to complex problems."
    );
    expect(document.head.querySelector('meta[property="og:title"]')?.getAttribute("content")).toBe(
      "WARROOM AI — Autonomous Multi-Agent Problem Solving"
    );
    const heroHeading = screen.getByRole("heading", { level: 1 });
    expect(heroHeading).toHaveTextContent(/One Problem\.\s*Multiple Minds\./i);
    expect(screen.getAllByText(/Enter Warroom/i).length).toBeGreaterThan(0);
    expect(screen.getByText("Manager Agent")).toBeInTheDocument();
    expect(screen.getByText("Research Agent")).toBeInTheDocument();
    expect(screen.getByText("Planner Agent")).toBeInTheDocument();
    expect(screen.getByText("Developer Agent")).toBeInTheDocument();
    expect(screen.getByText("Critic Agent")).toBeInTheDocument();
  });

  it("validates workspace submission and submits valid task", async () => {
    vi.mocked(tasksApi.createTask).mockResolvedValue({
      ...SAMPLE_TASK,
      id: "new-task-999",
      status: "pending",
    });
    vi.mocked(tasksApi.fetchTaskStatus).mockResolvedValue({
      task_id: "new-task-999",
      status: "running",
      revision_count: 0,
      agents: {},
    });
    vi.mocked(tasksApi.subscribeTaskStream).mockReturnValue(() => {});

    render(
      <MemoryRouter initialEntries={["/workspace"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    const submitBtn = screen.getByRole("button", { name: /Launch Warroom Agents/i });
    fireEvent.click(submitBtn);
    expect(await screen.findByText(/at least 10 characters/i)).toBeInTheDocument();

    const textarea = screen.getByLabelText(/Problem Statement/i);
    fireEvent.change(textarea, {
      target: { value: "Build a multi-tenant inventory tracker with audit logs." },
    });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(tasksApi.createTask).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText(/Live Multi-Agent Warroom/i)).toBeInTheDocument();
  });

  it("updates Live Warroom agent cards from real-time SSE events", async () => {
    const statusSnapshot: TaskStatusSnapshot = {
      task_id: "task-live",
      status: "running",
      revision_count: 0,
      agents: {},
    };
    vi.mocked(tasksApi.fetchTaskStatus).mockResolvedValue(statusSnapshot);

    let capturedOnEvent: ((evt: any) => void) | null = null;
    vi.mocked(tasksApi.subscribeTaskStream).mockImplementation((_id, handlers) => {
      capturedOnEvent = handlers.onEvent;
      handlers.onConnectionChange?.("connected");
      return () => {};
    });

    render(
      <MemoryRouter initialEntries={["/warroom/task-live"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(capturedOnEvent).not.toBeNull();
    });

    await act(async () => {
      capturedOnEvent!({
        event_id: "e1",
        task_id: "task-live",
        agent_name: "Researcher",
        event_type: "agent_started",
        status: "running",
        message: "Investigating system constraints",
        timestamp: "2026-12-01T05:00:01Z",
      });
    });

    const researcherCard = screen.getByTestId("agent-card-Researcher");
    expect(within(researcherCard).getByText("Investigating system constraints")).toBeInTheDocument();

    await act(async () => {
      capturedOnEvent!({
        event_id: "e2",
        task_id: "task-live",
        agent_name: "Critic",
        event_type: "critic_rejected",
        status: "reviewing",
        message: "Critic REJECTED solution (score 65/100)",
        timestamp: "2026-12-01T05:00:02Z",
        output: {
          iteration: 0,
          evaluation: {
            approved: false,
            score: 65,
            issues: ["Missing rate limiting"],
            suggestions: ["Add Redis rate limiter"],
            summary: "Needs hardening.",
          },
        },
      });
    });

    expect(await screen.findByText(/Score: 65\/100 \(Rejected\)/i)).toBeInTheDocument();
    expect(screen.getByText("Missing rate limiting")).toBeInTheDocument();
  });

  it("renders Final Solution page including unapproved warnings", async () => {
    const resultData: TaskResult = {
      task_id: "task-warn",
      title: "High Load Billing Engine",
      original_prompt: "Design a distributed billing engine.",
      category: "Software Engineering",
      complexity: "high",
      status: "completed_with_warnings",
      approved: false,
      final_score: 72,
      revision_count: 2,
      created_at: "2026-12-01T05:00:00Z",
      duration_seconds: 18.2,
      token_usage: { input_tokens: 500, output_tokens: 700, total_tokens: 1200 },
      final_result: {
        title: "High Load Billing Engine",
        executive_summary: "Event-driven billing architecture.",
        consolidated_markdown: "## Architecture Overview\nUses idempotent ledger writes.",
        agent_contributions: { Manager: "Coordinated workflow." },
        warnings: ["Max revision attempts reached without Critic approval."],
      },
      developer_output: {
        database_schema: "CREATE TABLE invoices (id UUID PRIMARY KEY);",
        code_artifacts: [
          {
            filename: "ledger.py",
            language: "python",
            purpose: "Idempotent debit",
            code: "def post_entry():\n    return True",
          },
        ],
      },
      critic_reviews: [
        {
          id: 1,
          task_id: "task-warn",
          iteration: 2,
          score: 72,
          approved: false,
          issues: ["Needs multi-region failover"],
          suggestions: ["Add active-active replication"],
          summary: "Solid core, regional failover incomplete.",
          created_at: "2026-12-01T05:02:00Z",
        },
      ],
      revisions: [
        {
          id: 1,
          task_id: "task-warn",
          iteration: 1,
          previous_output: {},
          feedback: "Add idempotency key",
          changes_summary: "Added idempotency key index",
          created_at: "2026-12-01T05:01:00Z",
        },
      ],
      executions: [],
    };

    vi.mocked(tasksApi.fetchTaskResult).mockResolvedValue(resultData);
    vi.mocked(tasksApi.fetchTaskLogs).mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={["/results/task-warn"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Completed With Warnings — Not Approved by Critic/i)).toBeInTheDocument();
    expect(screen.getByText(/Event-driven billing architecture\./i)).toBeInTheDocument();
    expect(screen.getByText(/ledger\.py/i)).toBeInTheDocument();
    expect(screen.getByText(/Added idempotency key index/i)).toBeInTheDocument();
  });

  it("renders Execution History and error state cleanly", async () => {
    render(
      <MemoryRouter initialEntries={["/history"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(await screen.findByText("Student Management System")).toBeInTheDocument();
    expect(screen.getByText("91/100")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open Report/i })).toHaveAttribute(
      "href",
      "/results/task-123"
    );
  });

  it("displays API error state when history fetch fails", async () => {
    vi.mocked(tasksApi.fetchTasks).mockRejectedValueOnce(new Error("Backend unreachable"));
    render(
      <MemoryRouter initialEntries={["/history"]}>
        <AppRoutes />
      </MemoryRouter>
    );
    expect(await screen.findByText("Backend unreachable")).toBeInTheDocument();
  });

  it("displays Online when backend health succeeds and Offline when it fails", async () => {
    const first = render(
      <MemoryRouter initialEntries={["/workspace"]}>
        <AppRoutes />
      </MemoryRouter>
    );
    expect(await screen.findByText("Online")).toBeInTheDocument();
    first.unmount();

    vi.mocked(tasksApi.fetchHealth).mockRejectedValueOnce(new Error("ECONNREFUSED"));
    render(
      <MemoryRouter initialEntries={["/workspace"]}>
        <AppRoutes />
      </MemoryRouter>
    );
    expect(await screen.findByText("Offline")).toBeInTheDocument();
    expect(screen.getByText(/retrying automatically/i)).toBeInTheDocument();
  });

  it("shows Retry and Delete buttons by task status, confirms deletion, and refreshes stats", async () => {
    const failedTask: TaskSummary = {
      ...SAMPLE_TASK,
      id: "task-failed",
      title: "Failed Migration Plan",
      status: "failed",
      approved: false,
      final_score: null,
    };
    const runningTask: TaskSummary = {
      ...SAMPLE_TASK,
      id: "task-running",
      title: "Running Analysis",
      status: "running",
      approved: null,
      final_score: null,
    };

    vi.mocked(tasksApi.fetchTasks).mockResolvedValue([failedTask, SAMPLE_TASK, runningTask]);
    vi.mocked(tasksApi.deleteTask).mockResolvedValue({
      task_id: "task-failed",
      deleted: true,
      message: "Deleted",
    });

    render(
      <MemoryRouter initialEntries={["/workspace"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    const failedCard = await screen.findByTestId("recent-task-card-task-failed");
    const completedCard = screen.getByTestId("recent-task-card-task-123");
    const runningCard = screen.getByTestId("recent-task-card-task-running");

    // Failed shows both Retry & Delete
    expect(within(failedCard).getByRole("button", { name: /Retry/i })).toBeInTheDocument();
    expect(within(failedCard).getByRole("button", { name: /Delete/i })).toBeInTheDocument();

    // Completed shows Delete only, no Retry
    expect(within(completedCard).queryByRole("button", { name: /Retry/i })).not.toBeInTheDocument();
    expect(within(completedCard).getByRole("button", { name: /Delete/i })).toBeInTheDocument();

    // Running shows neither Retry nor Delete
    expect(within(runningCard).queryByRole("button", { name: /Retry/i })).not.toBeInTheDocument();
    expect(within(runningCard).queryByRole("button", { name: /Delete/i })).not.toBeInTheDocument();

    // Cancel leaves task untouched
    fireEvent.click(within(failedCard).getByRole("button", { name: /Delete/i }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText(/permanently deleted/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));
    expect(tasksApi.deleteTask).not.toHaveBeenCalled();
    expect(screen.getByTestId("recent-task-card-task-failed")).toBeInTheDocument();

    // Confirm removes task & updates dashboard Total Submitted Tasks count (3 -> 2)
    fireEvent.click(within(failedCard).getByRole("button", { name: /Delete/i }));
    fireEvent.click(screen.getByRole("button", { name: /Delete Permanently/i }));

    await waitFor(() => {
      expect(tasksApi.deleteTask).toHaveBeenCalledWith("task-failed");
    });
    await waitFor(() => {
      expect(screen.queryByTestId("recent-task-card-task-failed")).not.toBeInTheDocument();
    });
    expect(screen.getByText(/Deleted task "Failed Migration Plan"/i)).toBeInTheDocument();
  });

  it("retries failed task from History and surfaces API errors clearly", async () => {
    const failedTask: TaskSummary = {
      ...SAMPLE_TASK,
      id: "task-failed-hist",
      title: "Failed History Task",
      status: "failed",
      approved: false,
      final_score: null,
    };

    vi.mocked(tasksApi.fetchTasks).mockResolvedValue([failedTask]);
    vi.mocked(tasksApi.retryTask).mockRejectedValueOnce(new Error("Retry conflict: already running"));

    render(
      <MemoryRouter initialEntries={["/history"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    const retryBtn = await screen.findByRole("button", { name: /Retry/i });
    fireEvent.click(retryBtn);
    expect(await screen.findByText(/Retry conflict: already running/i)).toBeInTheDocument();

    vi.mocked(tasksApi.retryTask).mockResolvedValueOnce({
      ...failedTask,
      status: "pending",
    });
    vi.mocked(tasksApi.fetchTaskStatus).mockResolvedValue({
      task_id: "task-failed-hist",
      status: "running",
      revision_count: 0,
      agents: {},
    });
    vi.mocked(tasksApi.subscribeTaskStream).mockReturnValue(() => {});

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    expect(await screen.findByText(/Live Multi-Agent Warroom/i)).toBeInTheDocument();
  });

  it("renders Three.js 3D robot canvas on landing page and global scroll reveal across routes", async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(document.documentElement.dataset.scrollReady).toBe("true");
    expect(screen.getByTestId("warroom-robot-canvas")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-scroll-reveal]").length).toBeGreaterThan(0);
    expect(screen.queryByTestId("landing-top-bar")).not.toBeInTheDocument();

    unmount();
    delete document.documentElement.dataset.scrollReady;

    render(
      <MemoryRouter initialEntries={["/workspace"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(document.documentElement.dataset.scrollReady).toBe("true");
    });
    expect(document.querySelectorAll("[data-scroll-reveal]").length).toBeGreaterThan(0);
  });

  it("renders standalone ribbon W emblem before WARROOM AI wordmark without processor container", async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    const landingLogo = screen.getByRole("img", { name: /WARROOM AI emblem/i });
    expect(landingLogo).toHaveAttribute("src", "/assets/warroom-emblem.png");
    expect(landingLogo.closest("a")?.textContent).toContain("WARROOM AI");
    expect(landingLogo.parentElement?.tagName).toBe("A");
    expect(screen.getByRole("link", { name: "How It Works" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Agents" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Capabilities" })).toBeInTheDocument();

    unmount();

    render(
      <MemoryRouter initialEntries={["/workspace"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    const shellLogos = await screen.findAllByRole("img", { name: /WARROOM AI emblem/i });
    expect(shellLogos.length).toBeGreaterThanOrEqual(2);
    shellLogos.forEach((img) => {
      expect(img).toHaveAttribute("src", "/assets/warroom-emblem.png");
      expect(img.parentElement?.tagName).toBe("A");
    });
  });

  it("renders intro prompt box, pipeline tab carousel, and interactive reviews switcher", async () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(screen.getByTestId("intro-prompt-box")).toBeInTheDocument();
    expect(screen.getByTestId("pipeline-section")).toBeInTheDocument();

    const criticAuditTab = screen.getByRole("button", { name: /07\s*Critic Security Audit/i });
    fireEvent.click(criticAuditTab);
    expect(criticAuditTab).toHaveAttribute("data-active", "true");

    const reviewsSection = screen.getByTestId("reviews-section");
    expect(within(reviewsSection).getByText("Ilan Brooks")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Next review/i }));
    await waitFor(() => {
      expect(within(reviewsSection).getByText("Rhea Okafor")).toBeInTheDocument();
    });
  });

  it("updates right scroll rail indicator across intro, product, and reviews sections", async () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    const rail = screen.getByTestId("landing-scroll-rail");
    expect(rail).toHaveAttribute("data-active-section", "intro");
    expect(within(rail).getByText("INTRO")).toBeInTheDocument();

    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    Object.defineProperty(window, "scrollY", { value: 600, configurable: true });
    fireEvent.scroll(window);

    await waitFor(() => {
      expect(rail).toHaveAttribute("data-active-section", "pipeline");
      expect(within(rail).getByText("PRODUCT")).toBeInTheDocument();
    });

    Object.defineProperty(window, "scrollY", { value: 1400, configurable: true });
    fireEvent.scroll(window);

    await waitFor(() => {
      expect(rail).toHaveAttribute("data-active-section", "reviews");
      expect(within(rail).getByText("REVIEWS")).toBeInTheDocument();
    });

    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
  });

  it("renders hero primary Enter Warroom CTA and emits warroom:cta-hover emotion events on hover", () => {
    const events: boolean[] = [];
    const listener = (e: Event) => {
      events.push(Boolean((e as CustomEvent<boolean>).detail));
    };
    window.addEventListener("warroom:cta-hover", listener);

    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    const ctaGroup = screen.getByTestId("hero-primary-cta-group");
    const heroCta = ctaGroup.querySelector('a[href="/workspace"]');
    expect(heroCta).toBeInTheDocument();
    expect(heroCta).toHaveTextContent(/Enter Warroom/i);

    fireEvent.mouseEnter(heroCta!);
    fireEvent.mouseLeave(heroCta!);
    expect(events).toEqual([true, false]);

    window.removeEventListener("warroom:cta-hover", listener);
  });

  it("animates elements cleanly in and out when scrolling with IntersectionObserver", async () => {
    const callbacks: Array<(entries: IntersectionObserverEntry[]) => void> = [];
    const OriginalIO = window.IntersectionObserver;
    window.IntersectionObserver = class {
      constructor(cb: (entries: IntersectionObserverEntry[]) => void) {
        callbacks.push(cb);
      }
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
      root = null;
      rootMargin = "";
      thresholds = [];
      takeRecords = () => [];
    } as unknown as typeof IntersectionObserver;

    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    const target = document.querySelector("[data-scroll-reveal]") as HTMLElement;
    expect(target).not.toBeNull();
    expect(callbacks.length).toBeGreaterThan(0);

    await act(async () => {
      callbacks.forEach((cb) =>
        cb([{ target, isIntersecting: true, boundingClientRect: { top: 100 } } as unknown as IntersectionObserverEntry])
      );
    });
    expect(target.classList.contains("is-revealed")).toBe(true);

    await act(async () => {
      callbacks.forEach((cb) =>
        cb([{ target, isIntersecting: false, boundingClientRect: { top: -80 } } as unknown as IntersectionObserverEntry])
      );
    });
    expect(target.classList.contains("is-revealed")).toBe(false);
    expect(target.classList.contains("is-outview-top")).toBe(true);

    await act(async () => {
      callbacks.forEach((cb) =>
        cb([{ target, isIntersecting: false, boundingClientRect: { top: 920 } } as unknown as IntersectionObserverEntry])
      );
    });
    expect(target.classList.contains("is-outview-bottom")).toBe(true);

    window.IntersectionObserver = OriginalIO;
  });

  it("turns robot head alternating left and right across scroll bands to read page text", () => {
    expect(computeScrollReadYaw(0)).toBeCloseTo(0, 5);
    expect(computeScrollReadYaw(0.26)).toBeLessThan(-0.4);
    expect(computeScrollReadYaw(0.79)).toBeGreaterThan(0.4);
    expect(computeScrollReadYaw(1.32)).toBeLessThan(-0.4);
    expect(computeScrollReadYaw(1.84)).toBeGreaterThan(0.4);
  });

  it("shows loading screen before session check resolves and redirects unauthenticated users to Login", async () => {
    let rejectMe!: () => void;
    vi.mocked(authApi.fetchCurrentUser).mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectMe = () => reject(new Error("401 Unauthorized"));
        })
    );
    useAuthStore.setState({ user: null, authStatus: "checking", initialized: false });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(screen.getByTestId("auth-loading-screen")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /One Problem\./i })).not.toBeInTheDocument();

    await act(async () => {
      rejectMe();
    });

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Welcome back/i })).toBeInTheDocument();
    });
    expect(screen.queryByTestId("google-signin-button")).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
  });

  it("redirects authenticated users away from Login and Signup to Home and logs out cleanly", async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={["/login"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /One Problem\./i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByRole("button", { name: /Open profile menu/i })[0]);
    expect(screen.getByText(SAMPLE_USER.email)).toBeInTheDocument();
    const logoutBtns = screen.getAllByRole("menuitem", { name: /Log out/i });
    fireEvent.click(logoutBtns[0]);

    await waitFor(() => {
      expect(authApi.logoutSession).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("heading", { name: /Welcome back/i })).toBeInTheDocument();
    });

    unmount();

    useAuthStore.setState({ user: SAMPLE_USER, authStatus: "authenticated", initialized: true });
    render(
      <MemoryRouter initialEntries={["/signup"]}>
        <AppRoutes />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /One Problem\./i })).toBeInTheDocument();
    });
  });

  it("supports Login form validation, password toggle, Remember Me, and email Signup redirect", async () => {
    vi.mocked(authApi.fetchCurrentUser).mockRejectedValue(new Error("401"));
    vi.mocked(authApi.loginWithEmail).mockResolvedValue({
      user: SAMPLE_USER,
      csrf_token: "csrf-123",
      message: "Signed in successfully.",
    });
    vi.mocked(authApi.registerWithEmail).mockResolvedValue({
      user: SAMPLE_USER,
      csrf_token: "csrf-456",
      message: "Account created.",
    });
    useAuthStore.setState({ user: null, authStatus: "unauthenticated", initialized: true });

    const { unmount } = render(
      <MemoryRouter initialEntries={["/login"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    const pwdInput = screen.getByLabelText("Password") as HTMLInputElement;
    expect(pwdInput.type).toBe("password");
    fireEvent.click(screen.getByRole("button", { name: /Show password/i }));
    expect(pwdInput.type).toBe("text");

    fireEvent.click(screen.getByRole("button", { name: /Sign In/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Please enter a valid email address/i);

    fireEvent.change(screen.getByLabelText(/Email address/i), { target: { value: "ada@warroom.ai" } });
    fireEvent.change(pwdInput, { target: { value: "StrongPass123" } });
    fireEvent.click(screen.getByLabelText(/Remember me/i));
    fireEvent.click(screen.getByRole("button", { name: /Sign In/i }));

    await waitFor(() => {
      expect(authApi.loginWithEmail).toHaveBeenCalledWith({
        email: "ada@warroom.ai",
        password: "StrongPass123",
        remember_me: true,
      });
      expect(screen.getByRole("heading", { name: /One Problem\./i })).toBeInTheDocument();
    });

    unmount();
    useAuthStore.setState({ user: null, authStatus: "unauthenticated", initialized: true });

    render(
      <MemoryRouter initialEntries={["/signup"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: "Ada Lovelace" } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: "ada@warroom.ai" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "StrongPass123" } });
    fireEvent.change(screen.getByLabelText("Confirm Password"), { target: { value: "StrongPass123" } });
    fireEvent.click(screen.getByRole("button", { name: /Create Account/i }));

    await waitFor(() => {
      expect(authApi.registerWithEmail).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("heading", { name: /Welcome back/i })).toBeInTheDocument();
      expect(screen.getByText(/Account created successfully! Please sign in to continue\./i)).toBeInTheDocument();
    });
  });
});
