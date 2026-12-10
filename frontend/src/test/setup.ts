import "@testing-library/jest-dom/vitest";

// Polyfills required by React Flow (@xyflow/react) in jsdom
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver = ResizeObserverMock as unknown as typeof ResizeObserver;
