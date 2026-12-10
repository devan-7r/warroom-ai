import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuthStore } from "@/features/auth/store/authStore";
import { AuthLoadingScreen } from "@/features/auth/components/AuthLoadingScreen";

export const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { authStatus } = useAuthStore();
  const location = useLocation();

  if (authStatus === "checking") {
    return <AuthLoadingScreen />;
  }

  if (authStatus === "unauthenticated") {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
};

export const PublicOnlyRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { authStatus } = useAuthStore();

  if (authStatus === "checking") {
    return <AuthLoadingScreen />;
  }

  if (authStatus === "authenticated") {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
};
