import { useAuthStore } from "@/features/auth/store/authStore";

/** Convenience hook for accessing authentication state and actions. */
export const useAuth = () => useAuthStore();
