import React, { useMemo } from "react";

interface Props {
  progress: number;
  error: boolean;
}

const RING_COUNT = 96;
const RING_RADIUS = 92;

export const NoaLoaderRing: React.FC<Props> = ({ progress, error }) => {
  const dots = useMemo(
    () =>
      Array.from({ length: RING_COUNT }, (_, i) => {
        const angle = (i / RING_COUNT) * Math.PI * 2 - Math.PI / 2;
        return {
          i,
          cx: Number((RING_RADIUS * Math.cos(angle)).toFixed(2)),
          cy: Number((RING_RADIUS * Math.sin(angle)).toFixed(2)),
        };
      }),
    []
  );

  const clamped = Math.max(0, Math.min(1, progress));

  return (
    <div
      className="noa-loader"
      role="progressbar"
      aria-label="Loading WARROOM AI"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped * 100)}
    >
      <div className="relative h-[220px] w-[220px]">
        <svg
          viewBox="-110 -110 220 220"
          className="absolute left-1/2 top-1/2 h-[220px] w-[220px] -translate-x-1/2 -translate-y-1/2 overflow-visible"
          aria-hidden="true"
        >
          {dots.map((dot) => {
            const lit = dot.i / RING_COUNT < clamped;
            return (
              <circle
                key={dot.i}
                cx={dot.cx}
                cy={dot.cy}
                r={lit ? 2.2 : 1.6}
                data-on={lit ? "true" : undefined}
                className="noa-ring-dot"
              />
            );
          })}
        </svg>

        <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2 text-center">
          <img
            src="/assets/warroom-emblem.png"
            alt="WARROOM AI emblem"
            className="h-11 w-auto object-contain drop-shadow-[0_0_16px_rgba(255,75,75,0.45)]"
          />
          {error ? (
            <span
              style={{ fontFamily: "var(--font-mono)" }}
              className="whitespace-nowrap text-[10px] uppercase tracking-[0.12em] text-[var(--color-paper)] opacity-70"
            >
              Could not load
            </span>
          ) : (
            <span className="whitespace-nowrap text-[11px] font-bold tracking-[0.16em] text-[var(--color-paper)] opacity-85">
              WARROOM AI
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
