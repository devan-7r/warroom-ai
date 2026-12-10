import React, { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";

/**
 * Bidirectional viewport scroll-reveal animations across all WARROOM AI routes:
 * elements smoothly ease in when entering the viewport and drift out when leaving.
 */
export const ScrollReveal: React.FC = () => {
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    const root = document.documentElement;
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    root.dataset.scrollReady = "true";

    const collectTargets = () =>
      Array.from(document.querySelectorAll<HTMLElement>("[data-scroll-reveal]"));

    if (reducedMotion || typeof window.IntersectionObserver !== "function") {
      collectTargets().forEach((target) => {
        target.classList.add("is-revealed");
        target.classList.remove("is-outview-top", "is-outview-bottom");
      });
      return () => {
        delete root.dataset.scrollReady;
      };
    }

    const observed = new WeakSet<HTMLElement>();
    const parents = new Map<Element, number>();

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const target = entry.target as HTMLElement;
          if (entry.isIntersecting) {
            target.classList.add("is-revealed");
            target.classList.remove("is-outview-top", "is-outview-bottom");
          } else {
            target.classList.remove("is-revealed");
            const aboveViewport = entry.boundingClientRect.top < 0;
            target.classList.toggle("is-outview-top", aboveViewport);
            target.classList.toggle("is-outview-bottom", !aboveViewport);
          }
        });
      },
      { threshold: [0.06, 0.14], rootMargin: "-4% 0px -4% 0px" }
    );

    const registerTargets = () => {
      const vh = window.innerHeight || 800;
      collectTargets().forEach((target) => {
        if (!observed.has(target)) {
          observed.add(target);
          const parent = target.parentElement ?? document.body;
          const order = parents.get(parent) ?? 0;
          target.style.setProperty("--reveal-delay", `${Math.min(order * 55, 240)}ms`);
          parents.set(parent, order + 1);
          observer.observe(target);
        }
        const rect = target.getBoundingClientRect();
        if (rect.height > 0) {
          if (rect.top < vh * 0.96 && rect.bottom > vh * 0.04) {
            target.classList.add("is-revealed");
            target.classList.remove("is-outview-top", "is-outview-bottom");
          }
        }
      });
    };

    registerTargets();

    const mutationObserver = new MutationObserver(() => {
      registerTargets();
    });
    mutationObserver.observe(document.body, { childList: true, subtree: true });

    let prevScrollY = window.scrollY;
    let speedRaf = 0;
    const syncGlobalScrollVars = () => {
      registerTargets();
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const scrollProgress = Math.max(0, Math.min(1, window.scrollY / maxScroll));
      const speed = Math.min(60, Math.abs(window.scrollY - prevScrollY));
      prevScrollY = window.scrollY;
      root.style.setProperty("--scroll-progress", scrollProgress.toFixed(4));
      root.style.setProperty("--scroll-speed", speed.toFixed(2));
    };
    const onScroll = () => {
      if (speedRaf) window.cancelAnimationFrame(speedRaf);
      speedRaf = window.requestAnimationFrame(syncGlobalScrollVars);
    };
    syncGlobalScrollVars();
    window.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      window.removeEventListener("scroll", onScroll);
      if (speedRaf) window.cancelAnimationFrame(speedRaf);
      mutationObserver.disconnect();
      observer.disconnect();
      delete root.dataset.scrollReady;
      root.style.removeProperty("--scroll-progress");
      root.style.removeProperty("--scroll-speed");
      collectTargets().forEach((target) => {
        target.classList.remove("is-revealed", "is-outview-top", "is-outview-bottom");
        target.style.removeProperty("--reveal-delay");
      });
    };
  }, [pathname]);

  return null;
};
