import React, { useEffect, useRef } from "react";

/** Cursor-reactive lighting is isolated from app state and never captures input. */
export const CursorAmbient: React.FC = () => {
  const layerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer || typeof window.matchMedia !== "function") return;

    const media = window.matchMedia("(pointer: fine) and (min-width: 768px) and (prefers-reduced-motion: no-preference)");
    if (!media.matches) return;

    const current = { x: window.innerWidth / 2, y: window.innerHeight / 2, px: 0, py: 0, bx: 0, by: 0 };
    const target = { x: current.x, y: current.y, px: 0, py: 0, bx: 0, by: 0 };
    let frame = 0;
    let activeCard: HTMLElement | null = null;

    const paint = () => {
      current.x += (target.x - current.x) * 0.18;
      current.y += (target.y - current.y) * 0.18;
      current.px += (target.px - current.px) * 0.14;
      current.py += (target.py - current.py) * 0.14;
      current.bx += (target.bx - current.bx) * 0.12;
      current.by += (target.by - current.by) * 0.12;
      layer.style.setProperty("--cursor-x", `${current.x}px`);
      layer.style.setProperty("--cursor-y", `${current.y}px`);
      layer.style.setProperty("--parallax-x", `${current.px}px`);
      layer.style.setProperty("--parallax-y", `${current.py}px`);
      layer.style.setProperty("--parallax-back-x", `${current.bx}px`);
      layer.style.setProperty("--parallax-back-y", `${current.by}px`);

      const settled = Math.abs(target.x - current.x) < 0.25 && Math.abs(target.y - current.y) < 0.25 &&
        Math.abs(target.px - current.px) < 0.1 && Math.abs(target.py - current.py) < 0.1 &&
        Math.abs(target.bx - current.bx) < 0.1 && Math.abs(target.by - current.by) < 0.1;
      if (settled) frame = 0;
      else frame = window.requestAnimationFrame(paint);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch" || window.innerWidth < 768 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      target.x = event.clientX;
      target.y = event.clientY;
      const parallaxScale = window.innerWidth < 1024 ? 7 : 15;
      target.px = ((event.clientX / window.innerWidth) - 0.5) * -parallaxScale;
      target.py = ((event.clientY / window.innerHeight) - 0.5) * -parallaxScale;
      target.bx = -target.px * 0.55;
      target.by = -target.py * 0.55;
      layer.style.setProperty("--cursor-active", "1");
      if (!frame) frame = window.requestAnimationFrame(paint);

      const targetElement = event.target instanceof Element ? event.target : null;
      const card = targetElement?.closest<HTMLElement>('.dashboard-widget, .landing-widget, [class*="rounded-2xl"][class*="border-"]') ?? null;
      if (card !== activeCard) {
        activeCard?.style.setProperty("--card-light-alpha", "0");
        activeCard = card;
        activeCard?.style.setProperty("--card-light-alpha", "0.14");
      }
      if (card) {
        const bounds = card.getBoundingClientRect();
        card.style.setProperty("--card-light-x", `${((event.clientX - bounds.left) / bounds.width) * 100}%`);
        card.style.setProperty("--card-light-y", `${((event.clientY - bounds.top) / bounds.height) * 100}%`);
      }
    };

    const onPointerLeave = () => {
      layer.style.setProperty("--cursor-active", "0");
      target.px = 0;
      target.py = 0;
      target.bx = 0;
      target.by = 0;
      activeCard?.style.setProperty("--card-light-alpha", "0");
      activeCard = null;
      if (!frame) frame = window.requestAnimationFrame(paint);
    };

    const onPointerOut = (event: PointerEvent) => {
      if (!event.relatedTarget) onPointerLeave();
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerout", onPointerOut, { passive: true });
    window.addEventListener("blur", onPointerLeave);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerout", onPointerOut);
      window.removeEventListener("blur", onPointerLeave);
      if (frame) window.cancelAnimationFrame(frame);
      activeCard?.style.setProperty("--card-light-alpha", "0");
    };
  }, []);

  return (
    <div className="cursor-ambient" ref={layerRef} aria-hidden="true">
      <div className="cursor-ambient__blue" />
      <div className="cursor-ambient__violet" />
      <div className="cursor-ambient__spotlight" />
    </div>
  );
};
