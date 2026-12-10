import axios from "axios";

export const API_BASE_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "";

let csrfTokenMemory: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setCsrfTokenMemory(token: string | null): void {
  csrfTokenMemory = token;
}

export function registerUnauthorizedHandler(handler: () => void): void {
  unauthorizedHandler = handler;
}

function readCsrfCookie(): string | null {
  if (csrfTokenMemory) return csrfTokenMemory;
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|;\s*)warroom_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

apiClient.interceptors.request.use((config) => {
  const method = (config.method || "get").toUpperCase();
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const token = readCsrfCookie();
    if (token) {
      config.headers = config.headers || {};
      config.headers["X-CSRF-Token"] = token;
    }
  }
  return config;
});

apiClient.interceptors.response.use(
  (res) => res,
  (err) => {
    if (axios.isAxiosError(err) && err.response?.status === 401) {
      const url = err.config?.url || "";
      const isPublicAuthAttempt =
        url.includes("/api/auth/login") ||
        url.includes("/api/auth/register") ||
        url.includes("/api/auth/google") ||
        url.includes("/api/auth/reset-password");
      if (!isPublicAuthAttempt) {
        unauthorizedHandler?.();
      }
    }
    return Promise.reject(err);
  }
);

export function extractApiError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail.length > 0) {
      return detail.map((d) => d.msg || JSON.stringify(d)).join("; ");
    }
    if (error.message) return error.message;
  }
  if (error instanceof Error) return error.message;
  return "Unexpected network or server error.";
}
