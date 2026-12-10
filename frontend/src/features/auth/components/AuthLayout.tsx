import React, { useCallback, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { NoaBustCanvas } from "./NoaBustCanvas";
import { NoaLoaderRing } from "./NoaLoaderRing";

interface Props {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

export const AuthLayout: React.FC<Props> = ({ title, subtitle, children }) => {
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<"loading" | "ready">("loading");
  const [loadError, setLoadError] = useState(false);

  const handleProgress = useCallback((p: number) => {
    setProgress(p);
  }, []);

  const handlePhaseChange = useCallback((next: "loading" | "ready") => {
    setPhase(next);
  }, []);

  const handleLoadError = useCallback(() => {
    setLoadError(true);
  }, []);

  const isReady = phase === "ready";

  return (
    <main className="noa-auth-frame overflow-x-clip" data-phase={phase}>
      {/* Full-screen WebGL 66,000-Dot Noa Ellsworth Bust + Dust + Cursor Light */}
      <NoaBustCanvas
        onProgress={handleProgress}
        onPhaseChange={handlePhaseChange}
        onLoadError={handleLoadError}
      />

      {/* 96-Dot Streaming Ring Loader */}
      <NoaLoaderRing progress={progress} error={loadError} />

      {/* Subtle top-left brand signature */}
      <div
        className={`fixed left-5 top-5 z-10 flex items-center gap-3 transition-all duration-900 ease-[cubic-bezier(0.22,1,0.36,1)] sm:left-10 sm:top-6 ${
          isReady ? "translate-y-0 opacity-90" : "pointer-events-none translate-y-2 opacity-0"
        }`}
      >
        <img
          src="/assets/warroom-emblem.png"
          alt="WARROOM AI emblem"
          className="h-7 w-auto object-contain drop-shadow-[0_0_12px_rgba(255,75,75,0.45)]"
        />
        <span className="text-base font-bold tracking-[0.14em] text-[var(--color-paper)]">
          WARROOM AI
        </span>
      </div>

      {/* Fitted Responsive Auth Frame: Right-aligned on Desktop (bust clear on left), Centered on Mobile */}
      <div
        className={`relative z-20 mx-auto flex min-h-[100svh] w-full max-w-[1440px] flex-col items-center justify-center px-4 py-20 transition-all duration-900 ease-[cubic-bezier(0.22,1,0.36,1)] sm:px-6 lg:items-end lg:px-14 xl:px-20 ${
          isReady ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"
        }`}
      >
        <div className="w-full max-w-[430px]">
          {/* Sage/Cream Pill Badge */}
          <div className="mb-3 flex justify-center lg:justify-start">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--color-dots)]/20 bg-[var(--color-night)]/75 px-3 py-1 text-[10.5px] font-medium tracking-[0.06em] text-[var(--color-dots)] backdrop-blur-xl">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--color-tech)]" />
              <span>Multi-Agent Command Access</span>
            </div>
          </div>

          {/* Moss-Black Frosted Glass Login / Signup Card */}
          <div className="noa-glass-card rounded-[28px] p-6 sm:p-8">
            <div className="mb-6 text-center lg:text-left">
              <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[var(--color-paper)]">
                {title}
              </h1>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--color-muted)] sm:text-[13px]">
                {subtitle}
              </p>
            </div>
            {children}
          </div>

          <p
            style={{ fontFamily: "var(--font-mono)" }}
            className="mt-4 text-center text-[10px] uppercase tracking-[0.1em] text-[var(--color-muted)]/80 lg:text-left"
          >
            Argon2id • HttpOnly Sessions
          </p>
        </div>
      </div>

      {/* Bottom-center subtle pointer interaction hint */}
      <p
        style={{ fontFamily: "var(--font-mono)" }}
        className={`pointer-events-none fixed bottom-5 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap text-[11px] uppercase tracking-[0.12em] text-[var(--color-paper)] transition-all duration-900 delay-500 ease-[cubic-bezier(0.22,1,0.36,1)] lg:block ${
          isReady ? "translate-y-0 opacity-45" : "translate-y-2.5 opacity-0"
        }`}
      >
        Move the light
      </p>
    </main>
  );
};
