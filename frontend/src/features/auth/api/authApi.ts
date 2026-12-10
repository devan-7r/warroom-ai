import { apiClient, setCsrfTokenMemory } from "@/shared/api/client";
import type { AuthConfig, AuthResponse, AuthUser } from "@/shared/types/warroom";

export interface RegisterPayload {
  full_name: string;
  email: string;
  password: string;
  confirm_password: string;
}

export interface LoginPayload {
  email: string;
  password: string;
  remember_me: boolean;
}

export async function fetchAuthConfig(): Promise<AuthConfig> {
  const { data } = await apiClient.get<AuthConfig>("/api/auth/config");
  return data;
}

export async function fetchCurrentUser(): Promise<AuthUser> {
  const { data } = await apiClient.get<AuthUser>("/api/auth/me");
  return data;
}

export async function registerWithEmail(payload: RegisterPayload): Promise<AuthResponse> {
  const { data } = await apiClient.post<AuthResponse>("/api/auth/register", payload);
  setCsrfTokenMemory(data.csrf_token);
  return data;
}

export async function loginWithEmail(payload: LoginPayload): Promise<AuthResponse> {
  const { data } = await apiClient.post<AuthResponse>("/api/auth/login", payload);
  setCsrfTokenMemory(data.csrf_token);
  return data;
}

export async function loginWithGoogle(
  credential: string,
  rememberMe = true
): Promise<AuthResponse> {
  const { data } = await apiClient.post<AuthResponse>("/api/auth/google", {
    credential,
    remember_me: rememberMe,
  });
  setCsrfTokenMemory(data.csrf_token);
  return data;
}

export async function logoutSession(): Promise<void> {
  try {
    await apiClient.post("/api/auth/logout");
  } finally {
    setCsrfTokenMemory(null);
  }
}

export async function requestPasswordReset(email: string): Promise<{ message: string }> {
  const { data } = await apiClient.post<{ message: string }>("/api/auth/forgot-password", {
    email,
  });
  return data;
}

export async function confirmPasswordReset(payload: {
  token: string;
  password: string;
  confirm_password: string;
}): Promise<{ message: string }> {
  const { data } = await apiClient.post<{ message: string }>("/api/auth/reset-password", payload);
  return data;
}
