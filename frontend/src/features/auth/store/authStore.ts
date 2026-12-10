import { create } from "zustand";
import {
  fetchAuthConfig,
  fetchCurrentUser,
  logoutSession,
} from "@/features/auth/api/authApi";
import { registerUnauthorizedHandler, setCsrfTokenMemory } from "@/shared/api/client";
import type { AuthConfig, AuthUser } from "@/shared/types/warroom";
import { useWarroomStore } from "@/features/warroom/store/warroomStore";

export type AuthStatus = "checking" | "authenticated" | "unauthenticated";

interface AuthStore {
  user: AuthUser | null;
  authStatus: AuthStatus;
  authConfig: AuthConfig | null;
  initialized: boolean;
  setAuthenticated: (user: AuthUser, csrfToken?: string) => void;
  clearAuth: () => void;
  initializeAuth: () => Promise<void>;
  logout: () => Promise<void>;
}

let inFlightInit: Promise<void> | null = null;

export const useAuthStore = create<AuthStore>((set, get) => {
  registerUnauthorizedHandler(() => {
    setCsrfTokenMemory(null);
    set({
      user: null,
      authStatus: "unauthenticated",
      initialized: true,
    });
  });

  return {
    user: null,
    authStatus: "checking",
    authConfig: null,
    initialized: false,

    setAuthenticated: (user, csrfToken) => {
      if (csrfToken) setCsrfTokenMemory(csrfToken);
      set({
        user,
        authStatus: "authenticated",
        initialized: true,
      });
    },

    clearAuth: () => {
      setCsrfTokenMemory(null);
      set({
        user: null,
        authStatus: "unauthenticated",
        initialized: true,
      });
    },

    initializeAuth: async () => {
      if (get().initialized && get().authStatus === "authenticated") return;
      if (inFlightInit) return inFlightInit;
      inFlightInit = (async () => {
        try {
          const [configResult, meResult] = await Promise.allSettled([
            fetchAuthConfig(),
            fetchCurrentUser(),
          ]);

          const authConfig =
            configResult.status === "fulfilled"
              ? configResult.value
              : {
                  google_enabled: Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID),
                  google_client_id: (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || null,
                  email_reset_enabled: false,
                };

          if (meResult.status === "fulfilled") {
            set({
              user: meResult.value,
              authStatus: "authenticated",
              authConfig,
              initialized: true,
            });
          } else if (get().authStatus !== "authenticated") {
            setCsrfTokenMemory(null);
            set({
              user: null,
              authStatus: "unauthenticated",
              authConfig,
              initialized: true,
            });
          } else {
            set({ authConfig, initialized: true });
          }
        } finally {
          inFlightInit = null;
        }
      })();
      return inFlightInit;
    },

    logout: async () => {
      await logoutSession();
      useWarroomStore.setState({ tasks: [], activeTaskId: null });
      set({
        user: null,
        authStatus: "unauthenticated",
        initialized: true,
      });
    },
  };
});
