import React, { useEffect, useState } from "react";
import { NavLink, Link, useNavigate } from "react-router-dom";
import {
  Activity,
  History,
  LayoutDashboard,
  Loader2,
  PlusCircle,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { fetchHealth } from "@/shared/api/tasksApi";
import { useAuthStore } from "@/features/auth/store/authStore";
import { UserProfileMenu } from "@/features/auth/components/UserProfileMenu";
import { useWarroomStore } from "@/features/warroom/store/warroomStore";
import { AmbientNetwork } from "@/shared/components/AmbientNetwork";
import { CursorAmbient } from "@/shared/components/CursorAmbient";

interface Props {
  children: React.ReactNode;
}

export const AppShell: React.FC<Props> = ({ children }) => {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const { health, setHealth, activeTaskId } = useWarroomStore();
  const [healthPhase, setHealthPhase] = useState<"connecting" | "online" | "offline">("connecting");

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  useEffect(() => {
    let mounted = true;
    let timerId: number | null = null;

    const loadHealth = async () => {
      try {
        const data = await fetchHealth();
        if (!mounted) return;
        setHealth(data);
        setHealthPhase("online");
        timerId = window.setTimeout(loadHealth, 30000);
      } catch {
        if (!mounted) return;
        setHealth(null);
        setHealthPhase("offline");
        timerId = window.setTimeout(loadHealth, 5000);
      }
    };

    loadHealth();

    return () => {
      mounted = false;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [setHealth]);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
      isActive
        ? "bg-white/12 text-white border border-white/25"
        : "text-zinc-400 hover:bg-white/[0.06] hover:text-white border border-transparent"
    }`;

  return (
    <div className="dashboard-root relative isolate flex min-h-[100svh] overflow-x-clip bg-[#09090B] text-[#F4F4F5]">
      <CursorAmbient />
      <AmbientNetwork variant="violet" className="dashboard-network" />
      <aside className="relative z-10 no-print hidden w-64 shrink-0 flex-col border-r border-white/12 bg-black/80 backdrop-blur-xl lg:flex">
        <div className="flex h-16 items-center border-b border-white/12 px-4">
          <Link to="/" className="group flex items-center gap-2.5">
            <img
              src="/assets/warroom-emblem.png"
              alt="WARROOM AI emblem"
              className="h-7 w-auto shrink-0 object-contain transition duration-300 group-hover:drop-shadow-[0_0_12px_rgba(255,75,75,0.5)] xl:h-8"
            />
            <div className="min-w-0">
              <div className="whitespace-nowrap text-sm font-bold tracking-wider text-white">WARROOM AI</div>
            </div>
          </Link>
        </div>

        <nav className="flex-1 space-y-1.5 p-4">
          <div className="px-2 pb-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">
            // Navigation
          </div>
          <NavLink to="/workspace" className={navLinkClass}>
            <LayoutDashboard className="h-4 w-4" />
            Workspace
          </NavLink>
          {activeTaskId && (
            <NavLink to={`/warroom/${activeTaskId}`} className={navLinkClass}>
              <Activity className="h-4 w-4" />
              Active Warroom
            </NavLink>
          )}
          <NavLink to="/history" className={navLinkClass}>
            <History className="h-4 w-4" />
            Execution History
          </NavLink>

          <div className="pt-4">
            <Link
              to="/workspace"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-black shadow-lg shadow-white/10 transition hover:bg-zinc-200"
            >
              <PlusCircle className="h-4 w-4" />
              New Warroom Task
            </Link>
          </div>
        </nav>

        <div className="border-t border-white/12 p-4">
          <div className="glass-panel rounded-xl p-3 text-xs">
            <div className="mb-1.5 flex items-center justify-between font-medium text-zinc-200">
              <span>System Status</span>
              {healthPhase === "online" ? (
                <span className="flex items-center gap-1 text-white">
                  <ShieldCheck className="h-3.5 w-3.5" /> Online
                </span>
              ) : healthPhase === "connecting" ? (
                <span className="flex items-center gap-1 text-zinc-300">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Connecting
                </span>
              ) : (
                <span className="flex items-center gap-1 text-zinc-400">
                  <ShieldAlert className="h-3.5 w-3.5" /> Offline
                </span>
              )}
            </div>
            {healthPhase === "online" && health ? (
              <div className="space-y-1 text-[11px] text-zinc-400">
                <div className="flex justify-between">
                  <span>Model</span>
                  <span className="font-mono text-zinc-200">{health.gemini_model}</span>
                </div>
                <div className="flex justify-between">
                  <span>Gemini Key</span>
                  <span className={health.gemini_configured ? "text-white" : "text-zinc-400"}>
                    {health.gemini_configured ? "Configured" : "Not Set"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Database</span>
                  <span className={health.database === "connected" ? "text-white" : "text-zinc-400"}>
                    {health.database}
                  </span>
                </div>
              </div>
            ) : healthPhase === "connecting" ? (
              <p className="text-[11px] text-zinc-400">Connecting to FastAPI backend...</p>
            ) : (
              <p className="text-[11px] text-zinc-400">
                Backend unreachable — retrying automatically...
              </p>
            )}
          </div>

          {user && (
            <div className="mt-3">
              <UserProfileMenu user={user} onLogout={handleLogout} placement="top-left" />
            </div>
          )}
        </div>
      </aside>

      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-2 z-20 mx-3 mt-2 lg:hidden">
          <div className="apple-glass-dock flex h-13 items-center justify-between gap-2 rounded-full px-3.5 sm:px-5">
            <Link to="/" className="group flex min-w-0 items-center gap-2 font-bold text-white">
              <img
                src="/assets/warroom-emblem.png"
                alt="WARROOM AI emblem"
                className="h-6 w-auto shrink-0 object-contain transition duration-300 group-hover:drop-shadow-[0_0_10px_rgba(255,75,75,0.5)] sm:h-7"
              />
              <span className="truncate whitespace-nowrap text-xs tracking-[0.12em] sm:text-sm">
                WARROOM AI
              </span>
            </Link>
            <div className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium sm:gap-2 sm:text-xs">
              <Link
                to="/workspace"
                className="rounded-full bg-white/[0.08] px-3 py-1.5 text-zinc-200 transition hover:bg-white/[0.16] hover:text-white"
              >
                Workspace
              </Link>
              {activeTaskId && (
                <Link
                  to={`/warroom/${activeTaskId}`}
                  className="hidden rounded-full bg-white/[0.08] px-3 py-1.5 text-zinc-200 transition hover:bg-white/[0.16] hover:text-white sm:inline-flex"
                >
                  Warroom
                </Link>
              )}
              <Link
                to="/history"
                className="rounded-full bg-white/[0.08] px-3 py-1.5 text-zinc-200 transition hover:bg-white/[0.16] hover:text-white"
              >
                History
              </Link>
              {user && (
                <UserProfileMenu user={user} onLogout={handleLogout} placement="bottom-right" compact />
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-x-clip">{children}</main>
      </div>
    </div>
  );
};
