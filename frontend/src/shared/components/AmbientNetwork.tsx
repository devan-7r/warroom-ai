import React, { useEffect, useRef } from "react";

export type OrbAgentId = "manager" | "researcher" | "critic" | "developer";

interface Props {
  className?: string;
  variant?: "crimson" | "violet";
  interactive?: boolean;
  showCompanionFace?: boolean;
  activeAgent?: OrbAgentId | null;
}

interface SpherePoint {
  phi: number;
  theta: number;
  size: number;
  twinkleOffset: number;
  twinkleSpeed: number;
  warm: boolean;
}

interface AgentFaceTheme {
  eyeColor: string;
  eyeGlow: string;
  cheekColor: string;
  mouthColor: string;
  gazeX: number;
  gazeY: number;
  warmTint: string;
  coolTint: string;
}

const AGENT_FACE_THEMES: Record<OrbAgentId | "idle", AgentFaceTheme> = {
  idle: {
    eyeColor: "#22E8FF",
    eyeGlow: "rgba(34, 232, 255, 0.75)",
    cheekColor: "#FF8243",
    mouthColor: "#22E8FF",
    gazeX: 0,
    gazeY: 0,
    warmTint: "255, 118, 56",
    coolTint: "86, 172, 245",
  },
  manager: {
    eyeColor: "#FF7B72",
    eyeGlow: "rgba(255, 92, 92, 0.85)",
    cheekColor: "#FBBF24",
    mouthColor: "#FF9F96",
    gazeX: -12,
    gazeY: -10,
    warmTint: "255, 77, 61",
    coolTint: "244, 63, 94",
  },
  researcher: {
    eyeColor: "#38BDF8",
    eyeGlow: "rgba(56, 189, 248, 0.85)",
    cheekColor: "#FB7185",
    mouthColor: "#7DD3FC",
    gazeX: 14,
    gazeY: -6,
    warmTint: "129, 140, 248",
    coolTint: "56, 189, 248",
  },
  critic: {
    eyeColor: "#FBBF24",
    eyeGlow: "rgba(251, 191, 36, 0.85)",
    cheekColor: "#FF4D3D",
    mouthColor: "#FCD34D",
    gazeX: -10,
    gazeY: 10,
    warmTint: "245, 158, 11",
    coolTint: "225, 29, 72",
  },
  developer: {
    eyeColor: "#34D399",
    eyeGlow: "rgba(52, 211, 153, 0.85)",
    cheekColor: "#FF8243",
    mouthColor: "#6EE7B7",
    gazeX: 12,
    gazeY: 10,
    warmTint: "16, 185, 129",
    coolTint: "34, 211, 238",
  },
};

// 520 Fibonacci-distributed 3D particles for stardust & core embers
const POINT_COUNT = 520;
const SPHERE_POINTS: SpherePoint[] = Array.from({ length: POINT_COUNT }, (_, i) => {
  const phi = Math.acos(1 - (2 * (i + 0.5)) / POINT_COUNT);
  const theta = Math.PI * (1 + Math.sqrt(5)) * i;
  return {
    phi,
    theta,
    size: i % 9 === 0 ? 2.15 : i % 3 === 0 ? 1.45 : 0.95,
    twinkleOffset: (i * 0.41) % (Math.PI * 2),
    twinkleSpeed: 1.5 + ((i * 17) % 14) / 10,
    warm: i % 5 < 3,
  };
});

/**
 * Responsive 3D glossy volumetric plasma orb with diagonal light beam,
 * animated internal AI pixel companion face reacting to hovered agents/cursor,
 * and continuous motion synchronized with scroll velocity.
 */
export const AmbientNetwork: React.FC<Props> = ({
  className = "",
  variant = "crimson",
  interactive = false,
  showCompanionFace = false,
  activeAgent = null,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeAgentRef = useRef<OrbAgentId | null>(activeAgent);

  useEffect(() => {
    activeAgentRef.current = activeAgent;
  }, [activeAgent]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
    if (!ctx) return;

    const reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const size = 480;
    const cx = size / 2;
    const cy = size / 2;
    const radius = 148;
    const focalLength = 520;

    const pointer = {
      nx: 0,
      ny: 0,
      targetNx: 0,
      targetNy: 0,
      hovering: false,
      localX: cx,
      localY: cy,
    };

    const faceMotion = { gazeX: 0, gazeY: 0 };
    let yaw = 0.5;
    let pitch = 0.22;
    let spinBoost = 0;
    let scrollBoost = 0;
    let lastScrollY = typeof window !== "undefined" ? window.scrollY : 0;
    let lastTime = performance.now();
    let rafId = 0;

    const isCrimson = variant === "crimson";
    const defaultCrimsonRgb = isCrimson ? "255, 68, 58" : "139, 92, 246";
    const hotRgb = "255, 226, 204";

    const syncCanvasResolution = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetPx = Math.round(size * dpr);
      if (canvas.width !== targetPx || canvas.height !== targetPx) {
        canvas.width = targetPx;
        canvas.height = targetPx;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawPixelRect = (x: number, y: number, w: number, h: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    };

    const drawCompanionFace = (t: number, mode: OrbAgentId | "idle", theme: AgentFaceTheme) => {
      if (!showCompanionFace) return;

      const targetGazeX = pointer.hovering ? pointer.nx * 16 : theme.gazeX;
      const targetGazeY = pointer.hovering ? pointer.ny * 12 : theme.gazeY;
      faceMotion.gazeX += (targetGazeX - faceMotion.gazeX) * 0.14;
      faceMotion.gazeY += (targetGazeY - faceMotion.gazeY) * 0.14;

      const floatY = reducedMotion ? 0 : Math.sin(t * 2.2) * 3.5;
      const fx = cx + faceMotion.gazeX;
      const fy = cy + floatY + faceMotion.gazeY;

      // Occasional crisp digital blink every ~4.6 seconds
      const blinkCycle = t % 4.6;
      const isBlinking = !reducedMotion && blinkCycle > 4.44;

      const u = 6; // base pixel unit matching crisp LED matrix face
      const eyeW = 3 * u;
      const eyeH = isBlinking ? u * 0.65 : mode === "critic" ? 2.1 * u : 3.4 * u;
      const eyeY = fy - 18 + (isBlinking ? 8 : 0);
      const leftEyeX = fx - 34;
      const rightEyeX = fx + 16;

      ctx.save();
      ctx.shadowColor = theme.eyeGlow;
      ctx.shadowBlur = mode === "idle" ? 14 : 20;

      // Left & Right glowing pixel eyes (expressive shape shifts per active agent)
      if (mode === "developer" && !isBlinking) {
        // Happy coding ^ ^ chevron eyes
        drawPixelRect(leftEyeX, eyeY + 8, u, u, theme.eyeColor);
        drawPixelRect(leftEyeX + u, eyeY + 2, u, u, theme.eyeColor);
        drawPixelRect(leftEyeX + 2 * u, eyeY + 8, u, u, theme.eyeColor);

        drawPixelRect(rightEyeX, eyeY + 8, u, u, theme.eyeColor);
        drawPixelRect(rightEyeX + u, eyeY + 2, u, u, theme.eyeColor);
        drawPixelRect(rightEyeX + 2 * u, eyeY + 8, u, u, theme.eyeColor);
      } else {
        drawPixelRect(leftEyeX, eyeY, eyeW, eyeH, theme.eyeColor);
        drawPixelRect(rightEyeX, eyeY, eyeW, eyeH, theme.eyeColor);

        // Manager decisive brow / Researcher scanning gleam
        if (mode === "manager" && !isBlinking) {
          drawPixelRect(leftEyeX + u, eyeY - u * 0.6, 2 * u, u * 0.6, "#FFF1F2");
          drawPixelRect(rightEyeX, eyeY - u * 0.6, 2 * u, u * 0.6, "#FFF1F2");
        } else if (mode === "researcher" && !isBlinking) {
          const scanOffset = Math.sin(t * 5) * 3;
          drawPixelRect(leftEyeX + u + scanOffset, eyeY + u, u * 0.85, u * 0.85, "#FFFFFF");
          drawPixelRect(rightEyeX + u + scanOffset, eyeY + u, u * 0.85, u * 0.85, "#FFFFFF");
        } else if (mode === "critic" && !isBlinking) {
          drawPixelRect(leftEyeX + 2 * u, eyeY, u, u, "#FFFBEB");
          drawPixelRect(rightEyeX, eyeY, u, u, "#FFFBEB");
        }
      }

      // Warm pixel cheek accents matching reference robot face
      const blushW = u * 1.15;
      drawPixelRect(leftEyeX - blushW + 1, eyeY + eyeH + 1, blushW, blushW, theme.cheekColor);
      drawPixelRect(rightEyeX + eyeW - 1, eyeY + eyeH + 1, blushW, blushW, theme.cheekColor);

      // Expressive pixel mouth
      const mouthY = fy + 16;
      if (mode === "critic") {
        // Scrutinizing flat/zig-zag audit line
        drawPixelRect(fx - 14, mouthY, u * 1.4, u * 0.8, theme.mouthColor);
        drawPixelRect(fx - 5, mouthY + 3, u * 1.6, u * 0.8, theme.mouthColor);
        drawPixelRect(fx + 5, mouthY, u * 1.4, u * 0.8, theme.mouthColor);
      } else if (mode === "researcher") {
        // Focused analytical small dash mouth
        drawPixelRect(fx - 10, mouthY + 2, 20, u * 0.85, theme.mouthColor);
      } else {
        // Friendly U-shaped pixel smile from reference image
        drawPixelRect(fx - 14, mouthY - 4, u, u * 0.9, theme.mouthColor);
        drawPixelRect(fx - 8, mouthY + 2, 16, u * 0.95, theme.mouthColor);
        drawPixelRect(fx + 8, mouthY - 4, u, u * 0.9, theme.mouthColor);
      }

      ctx.restore();
    };

    const drawDiagonalLightBeam = (t: number, warmRgb: string, coolRgb: string) => {
      const beamAngle = -0.44 + pointer.ny * 0.09 + Math.sin(t * 0.45) * 0.025 + scrollBoost * 0.04;
      const beamSpan = radius * 1.48; // 219px < cx (240px) so beam fades cleanly before canvas edges
      ctx.save();
      ctx.translate(cx + pointer.nx * 6, cy + pointer.ny * 6);
      ctx.rotate(beamAngle);

      const coolGrad = ctx.createLinearGradient(-beamSpan, 0, 0, 0);
      coolGrad.addColorStop(0, `rgba(${coolRgb}, 0)`);
      coolGrad.addColorStop(0.28, `rgba(${coolRgb}, 0.06)`);
      coolGrad.addColorStop(0.7, `rgba(${coolRgb}, 0.22)`);
      coolGrad.addColorStop(1, `rgba(${coolRgb}, 0.36)`);
      ctx.fillStyle = coolGrad;
      ctx.beginPath();
      ctx.moveTo(-beamSpan, -38);
      ctx.quadraticCurveTo(-beamSpan * 0.45, -14, 0, -28);
      ctx.lineTo(0, 28);
      ctx.quadraticCurveTo(-beamSpan * 0.45, 14, -beamSpan, 38);
      ctx.closePath();
      ctx.fill();

      const flareGrad = ctx.createLinearGradient(0, 0, beamSpan, 0);
      flareGrad.addColorStop(0, `rgba(${warmRgb}, 0.62)`);
      flareGrad.addColorStop(0.45, `rgba(${defaultCrimsonRgb}, 0.32)`);
      flareGrad.addColorStop(0.82, `rgba(${warmRgb}, 0.06)`);
      flareGrad.addColorStop(1, `rgba(${warmRgb}, 0)`);
      ctx.fillStyle = flareGrad;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.quadraticCurveTo(beamSpan * 0.48, -8, beamSpan, -34);
      ctx.lineTo(beamSpan, 18);
      ctx.quadraticCurveTo(beamSpan * 0.48, 6, 0, 14);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    };

    const drawPlasmaSwirls = (
      t: number,
      mode: OrbAgentId | "idle",
      theme: AgentFaceTheme
    ) => {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();

      const bodyGrad = ctx.createRadialGradient(
        cx - radius * 0.28 + pointer.nx * 24,
        cy - radius * 0.28 + pointer.ny * 20,
        radius * 0.08,
        cx,
        cy,
        radius * 1.05
      );
      bodyGrad.addColorStop(0, "rgba(16, 24, 42, 0.94)");
      bodyGrad.addColorStop(0.58, "rgba(14, 10, 20, 0.96)");
      bodyGrad.addColorStop(1, "rgba(38, 12, 24, 0.98)");
      ctx.fillStyle = bodyGrad;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

      const speedMul = mode === "idle" ? 1 : 1.45;
      const phase = t * 0.78 * speedMul + pointer.nx * 1.4;
      const tilt = -0.52 + pointer.ny * 0.25;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tilt);

      const blueStream = ctx.createLinearGradient(-radius, -radius * 0.4, radius, radius * 0.4);
      blueStream.addColorStop(0, `rgba(${theme.coolTint}, 0.08)`);
      blueStream.addColorStop(0.5, `rgba(${theme.coolTint}, 0.36)`);
      blueStream.addColorStop(1, "rgba(224, 242, 254, 0.2)");
      ctx.fillStyle = blueStream;
      ctx.beginPath();
      ctx.moveTo(-radius * 1.1, -18 + Math.sin(phase) * 14);
      ctx.bezierCurveTo(
        -radius * 0.35,
        -68 + Math.cos(phase * 1.2) * 16,
        radius * 0.35,
        48 + Math.sin(phase * 0.9) * 14,
        radius * 1.1,
        -8
      );
      ctx.bezierCurveTo(
        radius * 0.4,
        78 + Math.sin(phase * 0.9) * 14,
        -radius * 0.35,
        -22 + Math.cos(phase * 1.2) * 16,
        -radius * 1.1,
        24 + Math.sin(phase) * 14
      );
      ctx.closePath();
      ctx.fill();

      const warmStream = ctx.createLinearGradient(-radius * 0.9, radius * 0.3, radius, -radius * 0.35);
      warmStream.addColorStop(0, `rgba(${defaultCrimsonRgb}, 0.14)`);
      warmStream.addColorStop(0.52, `rgba(${theme.warmTint}, 0.48)`);
      warmStream.addColorStop(1, "rgba(255, 224, 178, 0.32)");
      ctx.fillStyle = warmStream;
      ctx.beginPath();
      ctx.moveTo(-radius * 1.05, 42 + Math.cos(phase * 0.85) * 16);
      ctx.bezierCurveTo(
        -radius * 0.25,
        84 + Math.sin(phase * 1.1) * 14,
        radius * 0.3,
        -56 + Math.cos(phase * 1.05) * 14,
        radius * 1.1,
        -38
      );
      ctx.bezierCurveTo(
        radius * 0.35,
        -12 + Math.cos(phase * 1.05) * 14,
        -radius * 0.25,
        44 + Math.sin(phase * 1.1) * 14,
        -radius * 1.05,
        66 + Math.cos(phase * 0.85) * 16
      );
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Render expressive AI companion pixel face inside the orb before final glass sheen
      drawCompanionFace(t, mode, theme);

      ctx.restore();
    };

    const drawSpecularGlassShell = (theme: AgentFaceTheme) => {
      const specGrad = ctx.createRadialGradient(
        cx - radius * 0.42 + pointer.nx * 20,
        cy - radius * 0.44 + pointer.ny * 18,
        4,
        cx - radius * 0.28,
        cy - radius * 0.28,
        radius * 1.1
      );
      specGrad.addColorStop(0, "rgba(240, 249, 255, 0.34)");
      specGrad.addColorStop(0.28, `rgba(${theme.coolTint}, 0.12)`);
      specGrad.addColorStop(0.68, "rgba(0, 0, 0, 0)");
      specGrad.addColorStop(1, `rgba(${theme.warmTint}, 0.16)`);

      ctx.fillStyle = specGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();

      const rimGrad = ctx.createRadialGradient(cx, cy, radius * 0.86, cx, cy, radius * 1.02);
      rimGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
      rimGrad.addColorStop(0.7, `rgba(${theme.coolTint}, 0.18)`);
      rimGrad.addColorStop(1, `rgba(${theme.warmTint}, 0.3)`);
      ctx.fillStyle = rimGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.01, 0, Math.PI * 2);
      ctx.fill();
    };

    const renderFrame = (now: number) => {
      syncCanvasResolution();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const t = now / 1000;

      const mode: OrbAgentId | "idle" = activeAgentRef.current ?? "idle";
      const theme = AGENT_FACE_THEMES[mode];

      pointer.nx += (pointer.targetNx - pointer.nx) * 0.085;
      pointer.ny += (pointer.targetNy - pointer.ny) * 0.085;

      const baseSpin = interactive ? (mode === "idle" ? 0.34 : 0.62) : 0.16;
      spinBoost *= 0.92;
      scrollBoost *= 0.91;
      if (!reducedMotion) {
        yaw += (baseSpin + spinBoost + scrollBoost + pointer.nx * 0.5) * dt;
      }
      const targetPitch = 0.2 + -pointer.ny * 0.55;
      pitch += (targetPitch - pitch) * 0.1;

      if (interactive) {
        container.style.setProperty("--sphere-tx", `${(pointer.nx * 14).toFixed(2)}px`);
        container.style.setProperty("--sphere-ty", `${(pointer.ny * 12).toFixed(2)}px`);
      }

      ctx.clearRect(0, 0, size, size);

      drawDiagonalLightBeam(t, theme.warmTint, theme.coolTint);

      const haloGrad = ctx.createRadialGradient(cx, cy, radius * 0.3, cx, cy, radius * 1.55);
      haloGrad.addColorStop(0, `rgba(${theme.warmTint}, 0.24)`);
      haloGrad.addColorStop(0.52, `rgba(${defaultCrimsonRgb}, 0.11)`);
      haloGrad.addColorStop(1, `rgba(${defaultCrimsonRgb}, 0)`);
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.55, 0, Math.PI * 2);
      ctx.fill();

      drawPlasmaSwirls(t, mode, theme);
      drawSpecularGlassShell(theme);

      const cosYaw = Math.cos(yaw);
      const sinYaw = Math.sin(yaw);
      const cosPitch = Math.cos(pitch);
      const sinPitch = Math.sin(pitch);

      const projected = SPHERE_POINTS.map((p) => {
        const sinPhi = Math.sin(p.phi);
        const x0 = radius * sinPhi * Math.cos(p.theta);
        const y0 = radius * Math.cos(p.phi);
        const z0 = radius * sinPhi * Math.sin(p.theta);

        const x1 = x0 * cosYaw - z0 * sinYaw;
        const z1 = x0 * sinYaw + z0 * cosYaw;

        const y2 = y0 * cosPitch - z1 * sinPitch;
        const z2 = y0 * sinPitch + z1 * cosPitch;

        const scale = focalLength / (focalLength + z2);
        const sx = cx + x1 * scale;
        const sy = cy + y2 * scale;
        const depthNorm = (radius - z2) / (2 * radius);
        return { p, sx, sy, z2, scale, depthNorm };
      });

      projected.sort((a, b) => b.z2 - a.z2);

      for (let i = 0; i < projected.length; i++) {
        const { p, sx, sy, scale, depthNorm } = projected[i];
        const twinkle = reducedMotion ? 0.8 : 0.65 + 0.35 * Math.sin(t * p.twinkleSpeed + p.twinkleOffset);

        let cursorBoost = 0;
        if (interactive && pointer.hovering) {
          const dx = sx - pointer.localX;
          const dy = sy - pointer.localY;
          const distSq = dx * dx + dy * dy;
          if (distSq < 8100) {
            cursorBoost = (1 - Math.sqrt(distSq) / 90) * 0.85;
          }
        }

        const alpha = Math.min(1, (0.08 + depthNorm * 0.7) * twinkle + cursorBoost * 0.45);
        const dotSize = p.size * scale * (0.68 + depthNorm * 0.4 + cursorBoost * 0.45);

        ctx.fillStyle =
          cursorBoost > 0.25 || depthNorm > 0.82
            ? `rgba(${hotRgb}, ${alpha.toFixed(3)})`
            : p.warm
            ? `rgba(${theme.warmTint}, ${alpha.toFixed(3)})`
            : `rgba(${theme.coolTint}, ${(alpha * 0.8).toFixed(3)})`;

        ctx.beginPath();
        ctx.arc(sx, sy, dotSize * 0.56, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    let lastClientX = 0;
    const applyPointerPosition = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        pointer.localX = ((clientX - rect.left) / rect.width) * size;
        pointer.localY = ((clientY - rect.top) / rect.height) * size;
        pointer.hovering =
          clientX >= rect.left - 80 &&
          clientX <= rect.right + 80 &&
          clientY >= rect.top - 80 &&
          clientY <= rect.bottom + 80;
      }

      const nx = (clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      pointer.targetNx = Math.max(-1, Math.min(1, nx));
      pointer.targetNy = Math.max(-1, Math.min(1, ny));

      if (lastClientX !== 0) {
        const vx = Math.max(-24, Math.min(24, clientX - lastClientX));
        spinBoost = Math.max(-1.6, Math.min(1.6, vx * 0.04));
      }
      lastClientX = clientX;
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!interactive) return;
      applyPointerPosition(event.clientX, event.clientY);
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!interactive || event.touches.length === 0) return;
      applyPointerPosition(event.touches[0].clientX, event.touches[0].clientY);
    };

    const onPointerLeave = () => {
      pointer.hovering = false;
      pointer.targetNx = 0;
      pointer.targetNy = 0;
      lastClientX = 0;
    };

    const onScroll = () => {
      if (!interactive) return;
      const nextY = window.scrollY;
      const delta = nextY - lastScrollY;
      lastScrollY = nextY;
      scrollBoost = Math.max(-3.2, Math.min(3.2, delta * 0.055));
    };

    if (interactive) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      window.addEventListener("touchmove", onTouchMove, { passive: true });
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("blur", onPointerLeave);
      document.addEventListener("mouseleave", onPointerLeave);
      window.addEventListener("touchend", onPointerLeave, { passive: true });
    }

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      if (interactive) {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("touchmove", onTouchMove);
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("blur", onPointerLeave);
        document.removeEventListener("mouseleave", onPointerLeave);
        window.removeEventListener("touchend", onPointerLeave);
      }
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [interactive, showCompanionFace, variant]);

  return (
    <div
      ref={containerRef}
      className={`ambient-network ${interactive ? "ambient-network--interactive" : ""} ${className}`}
      data-active-agent={activeAgent ?? "idle"}
      aria-hidden="true"
    >
      <canvas
        ref={canvasRef}
        className="sphere-cursor-stage h-full w-full"
        width={480}
        height={480}
      />
    </div>
  );
};
