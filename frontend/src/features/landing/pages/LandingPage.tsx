import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Brain,
  CheckCircle2,
  Code2,
  Compass,
  GitBranch,
  Layers,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  Terminal,
  X,
} from "lucide-react";
import { CursorAmbient } from "@/shared/components/CursorAmbient";
import { WarroomRobotCanvas } from "@/features/landing/components/WarroomRobotCanvas";
import { useAuthStore } from "@/features/auth/store/authStore";
import { UserProfileMenu } from "@/features/auth/components/UserProfileMenu";

const PROMPTS = [
  "Create a distributed rate limiter with Redis clusters and automatic failover.",
  "Explain zero-trust microservice authentication flows in clear architecture terms.",
  "Audit this multi-tenant Postgres schema for isolation gaps and SQL injection paths.",
  "Design a high-throughput real-time fraud detection pipeline for 5,000 TPS.",
];

const FEATURE_ROWS = [
  { label: "DECOMPOSE OBJECTIVE", dim: false, href: "#how-it-works" },
  { label: "VERIFY CONSTRAINTS", dim: false, href: "#agents" },
  { label: "ARCHITECT + CODE", dim: false, href: "#agents" },
  { label: "SECURITY AUDIT", dim: false, href: "#reviews" },
  { label: "AND MUCH MORE", dim: true, href: "#features" },
];

const PIPELINE_TABS = [
  { num: "01", label: "Manager Decomposition" },
  { num: "02", label: "Research Verification" },
  { num: "03", label: "Phased Planning" },
  { num: "04", label: "System Architecture" },
  { num: "05", label: "SQL & REST APIs" },
  { num: "06", label: "Code Artifacts" },
  { num: "07", label: "Critic Security Audit" },
  { num: "08", label: "Markdown & PDF Reports" },
];

const AGENTS = [
  {
    name: "Manager Agent",
    role: "Chief Orchestrator",
    icon: Brain,
    summary:
      "Analyzes problem complexity, decomposes objectives into subtasks, governs conditional routing, and consolidates the final deliverable.",
  },
  {
    name: "Research Agent",
    role: "Research & Intelligence Specialist",
    icon: Search,
    summary:
      "Extracts requirements, separates verified engineering facts from assumptions, maps constraints, and evaluates technical trade-offs.",
  },
  {
    name: "Planner Agent",
    role: "Strategy & Planning Specialist",
    icon: Compass,
    summary:
      "Translates research into an actionable phased roadmap with explicit task dependencies, priorities, and measurable criteria.",
  },
  {
    name: "Developer Agent",
    role: "Technical Solution Specialist",
    icon: Code2,
    summary:
      "Engineers system architectures, normalized database schemas, REST API specs, code artifacts, and targeted Critic revisions.",
  },
  {
    name: "Critic Agent",
    role: "Independent Quality Assurance Specialist",
    icon: ShieldCheck,
    summary:
      "Independently audits completeness, technical accuracy, and security posture with structured scoring and bounded revision feedback.",
  },
];

const REVIEWS = [
  {
    num: "01",
    quote:
      "“Security and schema auditing used to bottleneck every sprint. WARROOM AI lets five specialized agents verify constraints and produce deployable specs in seconds.”",
    author: "Ilan Brooks",
    role: "Founder of Halden Capital",
  },
  {
    num: "02",
    quote:
      "“Having Manager, Researcher, Planner, Developer, and Critic challenge each other inside one coordinated loop cut our architecture design cycle in half.”",
    author: "Rhea Okafor",
    role: "Co-founder of Tessel Network",
  },
  {
    num: "03",
    quote:
      "“The fastest way we have found to go from a complex technical challenge to a security-audited implementation plan with SQL schemas and REST API contracts.”",
    author: "Mara Elling",
    role: "CTO at Northline Labs",
  },
];

const USE_CASES = [
  "Software Engineering & System Architecture",
  "Academic & Technical Research Synthesis",
  "Business Analysis & Go-To-Market Strategy",
  "Multi-Phase Project & Migration Planning",
  "Data Pipelines & Anomaly Detection Design",
  "Complex Executive Decision Support",
];

type SectionKey = "intro" | "pipeline" | "reviews";
const RAIL_DOTS = Array.from({ length: 14 }, (_, i) => i);

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<SectionKey>("intro");
  const [promptIndex, setPromptIndex] = useState(0);
  const [typedText, setTypedText] = useState("");
  const [tabIndex, setTabIndex] = useState(0);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [reviewFading, setReviewFading] = useState(false);

  const introRef = useRef<HTMLElement>(null);
  const pipelineRef = useRef<HTMLElement>(null);
  const reviewsRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      const vh = Math.max(1, window.innerHeight);
      if (y > vh * 1.45) setActiveSection("reviews");
      else if (y > vh * 0.48) setActiveSection("pipeline");
      else setActiveSection("intro");
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const map: Array<{ el: HTMLElement | null; key: SectionKey }> = [
      { el: introRef.current, key: "intro" },
      { el: pipelineRef.current, key: "pipeline" },
      { el: reviewsRef.current, key: "reviews" },
    ];
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
            const match = map.find((item) => item.el === entry.target);
            if (match) setActiveSection(match.key);
          }
        });
      },
      { threshold: [0.5] }
    );
    map.forEach((m) => m.el && io.observe(m.el));
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timerId: number | null = null;
    const currentPrompt = PROMPTS[promptIndex];
    let charCount = 0;
    let phase: "typing" | "holding" | "deleting" | "pausing" = "typing";

    const step = () => {
      if (cancelled) return;
      if (phase === "typing") {
        charCount += 1;
        setTypedText(currentPrompt.slice(0, charCount));
        if (charCount >= currentPrompt.length) {
          phase = "holding";
          timerId = window.setTimeout(step, 2600);
        } else {
          timerId = window.setTimeout(step, 38);
        }
      } else if (phase === "holding") {
        phase = "deleting";
        timerId = window.setTimeout(step, 14);
      } else if (phase === "deleting") {
        charCount = Math.max(0, charCount - 2);
        setTypedText(currentPrompt.slice(0, charCount));
        if (charCount <= 0) {
          phase = "pausing";
          timerId = window.setTimeout(step, 250);
        } else {
          timerId = window.setTimeout(step, 14);
        }
      } else {
        setPromptIndex((prev) => (prev + 1) % PROMPTS.length);
      }
    };

    timerId = window.setTimeout(step, 38);
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [promptIndex]);

  useEffect(() => {
    document.title = "WARROOM AI — One Problem. Multiple Minds. One Solution.";
    const ensureMeta = (attr: "name" | "property", key: string, content: string) => {
      let el = document.head.querySelector(`meta[${attr}="${key}"]`);
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute("content", content);
    };
    ensureMeta(
      "name",
      "description",
      "Five specialized AI agents collaborate, critique and refine solutions to complex problems."
    );
    ensureMeta("property", "og:title", "WARROOM AI — Autonomous Multi-Agent Problem Solving");
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      setTabIndex((prev) => (prev + 1) % PIPELINE_TABS.length);
    }, 2400);
    return () => window.clearInterval(id);
  }, []);

  const switchReview = (dir: -1 | 1) => {
    setReviewFading(true);
    window.setTimeout(() => {
      setReviewIndex((prev) => (prev + dir + REVIEWS.length) % REVIEWS.length);
      setReviewFading(false);
    }, 220);
  };

  const notifyCtaHover = (hovering: boolean) => {
    window.dispatchEvent(new CustomEvent("warroom:cta-hover", { detail: hovering }));
  };

  const handleLogout = async () => {
    setMobileMenuOpen(false);
    await logout();
    navigate("/login", { replace: true });
  };

  const railOffset =
    activeSection === "intro" ? "0%" : activeSection === "pipeline" ? "31%" : "62%";
  const nextPrompt = PROMPTS[(promptIndex + 1) % PROMPTS.length];
  const currentReview = REVIEWS[reviewIndex];
  const nextReview = REVIEWS[(reviewIndex + 1) % REVIEWS.length];

  return (
    <div className="landing-page relative isolate min-h-[100svh] overflow-x-clip bg-[#09090B] text-[#F4F4F5]">
      <CursorAmbient />

      {/* Fixed Three.js Monochrome Ceramic 3D Robot behind content */}
      <WarroomRobotCanvas />

      {/* Subtle mobile/tablet contrast veil when cards stack across center viewport */}
      <div
        className="pointer-events-none fixed inset-0 z-[5] bg-black/35 backdrop-blur-[1px] lg:hidden"
        aria-hidden="true"
      />

      {/* Monochrome Vertical Architectural Guides (17%, 50%, 83%) */}
      <div className="pointer-events-none fixed inset-0 z-10 hidden lg:block" aria-hidden="true">
        <div className="absolute bottom-0 top-0 left-[17%] w-px bg-white/[0.08]" />
        <div className="absolute bottom-0 top-0 left-[50%] w-px bg-white/[0.08]" />
        <div className="absolute bottom-0 top-0 left-[83%] w-px bg-white/[0.08]" />
      </div>

      {/* Sleek Full-Width Frosted Glass Menu Bar */}
      <header className="fixed left-0 right-0 top-0 z-30 border-b border-white/[0.08] bg-black/55 backdrop-blur-2xl">
        <div className="mx-auto flex h-[58px] max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
          <Link to="/" className="group flex min-w-0 items-center gap-2.5">
            <img
              src="/assets/warroom-emblem.png"
              alt="WARROOM AI emblem"
              className="h-7 w-auto shrink-0 object-contain transition duration-300 group-hover:drop-shadow-[0_0_12px_rgba(255,75,75,0.5)] sm:h-8"
            />
            <span className="truncate whitespace-nowrap text-sm font-semibold tracking-[0.12em] text-white sm:text-[15px]">
              WARROOM AI
            </span>
          </Link>

          <nav className="hidden items-center gap-6 text-[13px] font-medium text-zinc-400 md:flex lg:gap-8">
            <a href="#how-it-works" className="whitespace-nowrap transition hover:text-white">
              How It Works
            </a>
            <a href="#agents" className="whitespace-nowrap transition hover:text-white">
              Agents
            </a>
            <a href="#features" className="whitespace-nowrap transition hover:text-white">
              Capabilities
            </a>
            <Link to="/history" className="whitespace-nowrap transition hover:text-white">
              History
            </Link>
          </nav>

          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            {user && (
              <div className="hidden md:block">
                <UserProfileMenu user={user} onLogout={handleLogout} placement="bottom-right" />
              </div>
            )}
            <button
              type="button"
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="apple-glass-pill flex h-[34px] w-[34px] items-center justify-center rounded-full text-white md:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="apple-glass-dock mx-auto mb-3 mt-1 flex max-w-md flex-col gap-1 rounded-[24px] p-2.5 md:hidden">
            {user && (
              <div className="mb-1 flex items-center gap-2.5 border-b border-white/[0.08] px-3.5 py-2">
                {user.picture_url ? (
                  <img
                    src={user.picture_url}
                    alt={user.full_name}
                    referrerPolicy="no-referrer"
                    className="h-7 w-7 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-xs font-bold text-black">
                    {user.full_name.charAt(0).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-white">{user.full_name}</div>
                  <div className="truncate text-[10px] text-zinc-400">{user.email}</div>
                </div>
              </div>
            )}
            {[
              { label: "How It Works", href: "#how-it-works" },
              { label: "5 Agents", href: "#agents" },
              { label: "Capabilities", href: "#features" },
            ].map((item) => (
              <a
                key={item.label}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-2xl px-3.5 py-2.5 text-sm font-medium text-zinc-200 transition hover:bg-white/[0.1] hover:text-white"
              >
                {item.label}
              </a>
            ))}
            <Link
              to="/history"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-2xl px-3.5 py-2.5 text-sm font-medium text-zinc-200 transition hover:bg-white/[0.1] hover:text-white"
            >
              Execution History
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-1 flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-left text-sm font-medium text-zinc-300 transition hover:bg-white/[0.1] hover:text-white"
            >
              <LogOut className="h-4 w-4" />
              <span>Log out</span>
            </button>
          </div>
        )}
      </header>

      {/* Fixed Right Apple Capsule Scroll Rail — visible on wide desktop (xl+) outside main content gutter */}
      <aside
        data-testid="landing-scroll-rail"
        data-active-section={activeSection}
        className="fixed right-3.5 top-1/2 z-30 hidden h-[270px] -translate-y-1/2 flex-col items-end justify-between xl:flex"
        aria-label="Section scroll progress"
      >
        <div className="relative flex flex-1 flex-col items-end justify-between py-2">
          {RAIL_DOTS.map((d) => (
            <span key={d} className="h-1 w-1 rounded-full bg-white/30" />
          ))}

          <div
            data-testid="rail-indicator"
            style={{ top: railOffset }}
            className="apple-glass-pill absolute right-4 flex items-center gap-2 rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-white transition-[top] duration-700 ease-out"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-white" />
            <span>
              {activeSection === "intro"
                ? "INTRO"
                : activeSection === "pipeline"
                ? "PRODUCT"
                : "REVIEWS"}
            </span>
          </div>
        </div>
        <a
          href="#how-it-works"
          className="mt-2 rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] text-zinc-400 transition hover:text-white"
        >
          ≡ MENU
        </a>
      </aside>

      {/* SECTION 1: INTRO — Fluid 12-Col Responsive Perimeter Layout */}
      <section
        id="intro"
        ref={introRef}
        className="relative z-20 flex min-h-[100svh] flex-col justify-between px-4 pb-6 pt-20 sm:px-6 sm:pt-24 lg:px-10 xl:pr-16"
      >
        <div className="mx-auto my-auto grid w-full max-w-[1440px] grid-cols-1 items-center gap-8 py-4 lg:grid-cols-12">
          {/* Left Perimeter Cluster: Clean Editorial Hero Vertically Centered Beside Robot */}
          <div
            data-scroll-reveal
            className="mx-auto w-full max-w-[520px] space-y-5 lg:col-span-5 lg:mx-0 xl:col-span-4"
          >
            <div className="apple-glass-pill inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[10.5px] font-medium uppercase tracking-[0.08em] text-zinc-300">
              <span className="h-1.5 w-1.5 rounded-full bg-white/85" />
              <span>PS-AI-03 • Multi-Agent Orchestration</span>
            </div>

            <h1 className="text-[clamp(30px,3.5vw,52px)] font-bold leading-[1.06] tracking-[-0.03em] text-white">
              One Problem.
              <br />
              Multiple Minds.
              <br />
              One Coordinated
              <br />
              Solution.
            </h1>

            <p className="max-w-[430px] text-sm leading-relaxed text-zinc-300 sm:text-[15px]">
              Five specialized AI agents collaborate, challenge assumptions, and refine verified
              engineering deliverables.
            </p>

            <div
              data-testid="hero-primary-cta-group"
              className="flex flex-wrap items-center gap-3 pt-1"
            >
              <Link
                to="/workspace"
                onMouseEnter={() => notifyCtaHover(true)}
                onMouseLeave={() => notifyCtaHover(false)}
                onFocus={() => notifyCtaHover(true)}
                onBlur={() => notifyCtaHover(false)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold tracking-tight text-black shadow-[0_12px_36px_rgba(255,255,255,0.28),inset_0_1px_0_rgba(255,255,255,0.9)] transition duration-200 hover:scale-[1.02] hover:bg-zinc-100 hover:shadow-[0_14px_42px_rgba(255,255,255,0.4)] sm:w-auto sm:px-7 sm:py-3.5"
              >
                <span>Enter Warroom</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/history"
                className="apple-glass-pill inline-flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-xs font-medium text-zinc-100 transition hover:bg-white/[0.16] hover:text-white sm:w-auto sm:py-3.5 sm:text-sm"
              >
                View Execution History
              </Link>
            </div>
          </div>

          {/* Open Central 3D Robot Corridor on lg+ */}
          <div className="hidden lg:col-span-2 lg:block xl:col-span-4" aria-hidden="true" />

          {/* Right Perimeter Cluster — Prompt Stream + Control Center Stack + Quick Launch */}
          <div
            data-scroll-reveal
            className="mx-auto grid w-full max-w-[520px] grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-5 lg:ml-auto lg:mr-0 lg:max-w-[310px] lg:grid-cols-1 xl:col-span-4"
          >
            {/* Compact Auto-Typing Spotlight Prompt Sheet */}
            <div
              data-testid="intro-prompt-box"
              className="glass-panel rounded-[22px] p-3.5 sm:col-span-2 lg:col-span-1"
            >
              <div className="mb-1.5 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.1] px-2.5 py-0.5 text-[10px] font-medium tracking-[0.04em] text-zinc-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-white" />
                  Prompt Stream
                </span>
                <span className="font-serif text-sm font-bold text-white/70">“</span>
              </div>
              <div className="min-h-[2.8em] font-mono text-[10px] uppercase leading-[1.48] tracking-[0.04em] text-zinc-100">
                <span>{typedText}</span>
                <span className="warroom-caret" aria-hidden="true" />
              </div>
              <div className="mt-2 truncate border-t border-white/[0.08] pt-1.5 text-[10px] font-medium tracking-[0.02em] text-zinc-400">
                Next: {nextPrompt}
              </div>
            </div>

            <div className="glass-panel divide-y divide-white/[0.08] overflow-hidden rounded-[22px] p-1 sm:col-span-2 lg:col-span-1">
              {FEATURE_ROWS.map((row) => (
                <a
                  key={row.label}
                  href={row.href}
                  className={`flex h-[32px] items-center justify-between rounded-[16px] px-3 text-[11px] font-medium tracking-[0.02em] transition hover:bg-white/[0.09] hover:text-white ${
                    row.dim ? "text-zinc-500" : "text-zinc-200"
                  }`}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-white/80" />
                  <span>{row.label}</span>
                </a>
              ))}
            </div>
          </div>
        </div>

        {/* Clean Bottom Apple Glass Pill Strip safely inside viewport */}
        <div
          data-scroll-reveal
          className="mx-auto flex w-full max-w-[1440px] items-center justify-between pt-2"
        >
          <div className="apple-glass-pill hidden items-center gap-2 rounded-full px-3 py-1 text-[10.5px] font-medium tracking-[0.04em] text-zinc-300 sm:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-white" />
            <span>5 Agents Online • Scroll or Move Cursor to Interact</span>
          </div>
          <a
            href="#how-it-works"
            className="apple-glass-pill ml-auto inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white transition hover:bg-white/[0.16]"
          >
            <span>SCROLL</span>
            <span className="warroom-scroll-bob text-white">↓</span>
          </a>
        </div>
      </section>

      {/* SECTION 2: PIPELINE & 5 AGENTS — Adaptive 1-Col / 2-Col / 12-Col Apple Liquid Glass Layout */}
      <section
        id="how-it-works"
        ref={pipelineRef}
        data-testid="pipeline-section"
        className="relative z-20 flex min-h-[100svh] flex-col justify-between border-t border-white/[0.08] px-4 py-16 sm:px-6 sm:py-20 lg:px-10 xl:pr-16"
      >
        {/* Adaptive Apple Glass Pipeline Pill Grid (zero overflow or empty track gaps on any width) */}
        <div
          data-scroll-reveal
          className="apple-glass-dock mx-auto w-full max-w-[1440px] rounded-[24px] p-1.5"
        >
          <div
            data-testid="pipeline-tab-track"
            className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-4"
          >
            {PIPELINE_TABS.map((tab, idx) => {
              const isActive = idx === tabIndex;
              return (
                <button
                  key={tab.num}
                  type="button"
                  onClick={() => setTabIndex(idx)}
                  data-active={isActive ? "true" : "false"}
                  className={`relative flex items-center rounded-[18px] px-3.5 py-2.5 text-left transition duration-300 ${
                    isActive
                      ? "bg-white/[0.16] text-white shadow-[inset_0_1px_0.5px_rgba(255,255,255,0.45)]"
                      : "text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100"
                  }`}
                >
                  <span className="mr-3 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/[0.1] font-mono text-[11px] font-semibold text-white">
                    {tab.num}
                  </span>
                  <span className="truncate text-[12px] font-medium tracking-[-0.01em]">
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 5 Specialized Agents split cleanly across mobile (1-col), tablet (2-col), desktop (left/right around Robot) */}
        <div id="agents" className="mx-auto my-auto w-full max-w-[1440px] py-8">
          <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2 lg:grid-cols-12 lg:items-center lg:gap-6">
            {/* Left Agents + Section Title */}
            <div className="space-y-4 lg:col-span-4">
              <div data-scroll-reveal className="glass-panel rounded-[26px] p-5">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-2.5 py-0.5 text-[10px] font-medium tracking-[0.06em] text-zinc-300">
                  5-Agent LangGraph Workflow
                </div>
                <h2 className="mt-2.5 text-xl font-semibold leading-tight tracking-[-0.025em] text-white sm:text-2xl">
                  Your Gateway To Coordinated AI
                </h2>
              </div>

              {AGENTS.slice(0, 2).map((agent) => {
                const Icon = agent.icon;
                return (
                  <div
                    key={agent.name}
                    data-scroll-reveal
                    className="glass-panel landing-widget flex flex-col rounded-[26px] p-5"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="apple-glass-pill flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold tracking-tight text-white">
                          {agent.name}
                        </h3>
                        <div className="text-[11px] font-medium text-zinc-300/85">
                          {agent.role}
                        </div>
                      </div>
                    </div>
                    <p className="mt-3 text-xs leading-relaxed text-zinc-200/85">{agent.summary}</p>
                  </div>
                );
              })}
            </div>

            {/* Open Center Stage so 3D Robot Head close-up stays completely visible */}
            <div className="hidden lg:col-span-4 lg:block" aria-hidden="true" />

            {/* Right Agents */}
            <div className="space-y-4 lg:col-span-4">
              {AGENTS.slice(2).map((agent) => {
                const Icon = agent.icon;
                return (
                  <div
                    key={agent.name}
                    data-scroll-reveal
                    className="glass-panel landing-widget flex flex-col rounded-[26px] p-5"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="apple-glass-pill flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold tracking-tight text-white">
                          {agent.name}
                        </h3>
                        <div className="text-[11px] font-medium text-zinc-300/85">
                          {agent.role}
                        </div>
                      </div>
                    </div>
                    <p className="mt-3 text-xs leading-relaxed text-zinc-200/85">{agent.summary}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: REVIEWS & ARCHITECTURE — Responsive Perimeter Layout around Center Robot */}
      <section
        id="reviews"
        ref={reviewsRef}
        data-testid="reviews-section"
        className="relative z-20 flex min-h-[100svh] flex-col justify-center border-t border-white/[0.08] px-4 py-16 sm:px-6 sm:py-20 lg:px-10 xl:pr-16"
      >
        <div className="mx-auto my-auto grid w-full max-w-[1440px] grid-cols-1 items-start gap-6 py-4 md:grid-cols-2 lg:grid-cols-12 lg:items-center">
          <div data-scroll-reveal className="lg:col-span-4">
            <div
              data-testid="review-quote-text"
              className={`glass-panel rounded-[28px] p-5 sm:p-7 transition-all duration-450 ${
                reviewFading ? "translate-y-2.5 opacity-0" : "translate-y-0 opacity-100"
              }`}
            >
              <div className="mb-4 flex items-center gap-3 border-b border-white/[0.08] pb-3.5">
                <svg
                  viewBox="0 0 56 56"
                  className="h-9 w-9 shrink-0 rounded-full border border-white/25 bg-zinc-900"
                  aria-hidden="true"
                >
                  <path
                    d="M0 14h56M0 28h56M0 42h56M14 0v14M42 0v14M28 14v14M14 28v14M42 28v14"
                    stroke="rgba(255,255,255,0.16)"
                    strokeWidth="1"
                  />
                  <circle cx="28" cy="22" r="8" fill="#E4E4E7" />
                  <path d="M12 52c2-11 9-16 16-16s14 5 16 16" fill="#A1A1AA" />
                </svg>
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-white">
                    {currentReview.author}
                  </div>
                  <div className="truncate text-[10.5px] font-medium text-zinc-400">
                    {currentReview.role}
                  </div>
                </div>
                <span className="apple-glass-pill ml-auto shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold text-zinc-200">
                  {currentReview.num}
                </span>
              </div>

              <blockquote className="text-[clamp(17px,1.75vw,26px)] font-medium leading-[1.3] tracking-[-0.02em] text-white">
                {currentReview.quote}
              </blockquote>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
                <Link
                  to="/workspace"
                  className="apple-glass-pill inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-white hover:text-black"
                >
                  Try Warroom Yourself →
                </Link>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Previous review"
                    onClick={() => switchReview(-1)}
                    className="apple-glass-pill flex h-9 w-9 items-center justify-center rounded-full text-white transition hover:bg-white hover:text-black"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next review"
                    onClick={() => switchReview(1)}
                    className="apple-glass-pill flex h-9 w-9 items-center justify-center rounded-full text-white transition hover:bg-white hover:text-black"
                  >
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Open Center Stage framing the robot “ face screen */}
          <div className="hidden lg:col-span-4 lg:block" aria-hidden="true" />

          {/* Right Perimeter Cards (#features) — clear of robot screen */}
          <div id="features" className="space-y-4 lg:col-span-4">
            <p className="hidden select-none text-sm leading-relaxed text-white/15 lg:block">
              {nextReview.quote}
            </p>

            <div data-scroll-reveal className="glass-panel rounded-[26px] p-5">
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold tracking-tight text-white">
                <GitBranch className="h-4 w-4" /> Platform Architecture
              </div>
              <ul className="space-y-2.5 text-xs text-zinc-200/90">
                {[
                  "Real-time SSE driving live React Flow workflow graph",
                  "Bounded Critic loop (max 2 revisions) preventing runaways",
                  "Full SQLAlchemy audit logs, critic scores & revision diffs",
                ].map((feat) => (
                  <li key={feat} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div data-scroll-reveal className="glass-panel rounded-[26px] p-5">
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold tracking-tight text-white">
                <Layers className="h-4 w-4" /> Real-World Applications
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {USE_CASES.slice(0, 4).map((uc) => (
                  <div
                    key={uc}
                    className="flex items-center gap-2 rounded-2xl border border-white/[0.14] bg-white/[0.06] px-3 py-2 text-[11px] font-medium text-zinc-200"
                  >
                    <Terminal className="h-3 w-3 shrink-0 text-zinc-300" />
                    <span>{uc}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <footer className="relative z-20 flex items-center justify-center border-t border-white/[0.08] bg-black/75 px-4 py-8 text-center text-xs font-medium tracking-[0.06em] text-zinc-400 backdrop-blur-2xl">
        WARROOM AI · 2026 — Powered by FastAPI, LangGraph, Google Gemini & React
      </footer>
    </div>
  );
};
