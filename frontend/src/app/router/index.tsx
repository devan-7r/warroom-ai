import React, { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { ProtectedRoute, PublicOnlyRoute } from "@/app/router/ProtectedRoute";
import { ForgotPasswordPage } from "@/features/auth/pages/ForgotPasswordPage";
import { LoginPage } from "@/features/auth/pages/LoginPage";
import { ResetPasswordPage } from "@/features/auth/pages/ResetPasswordPage";
import { SignupPage } from "@/features/auth/pages/SignupPage";
import { useAuthStore } from "@/features/auth/store/authStore";
import { HistoryPage } from "@/features/history/pages/HistoryPage";
import { LandingPage } from "@/features/landing/pages/LandingPage";
import { FinalSolutionPage } from "@/features/results/pages/FinalSolutionPage";
import { LiveWarroomPage } from "@/features/warroom/pages/LiveWarroomPage";
import { WorkspacePage } from "@/features/workspace/pages/WorkspacePage";
import { ScrollReveal } from "@/shared/components/ScrollReveal";

export const AppRoutes: React.FC = () => {
  const initializeAuth = useAuthStore((s) => s.initializeAuth);

  useEffect(() => {
    void initializeAuth();
  }, [initializeAuth]);

  return (
    <>
      <ScrollReveal />
      <Routes>
        <Route
          path="/login"
          element={
            <PublicOnlyRoute>
              <LoginPage />
            </PublicOnlyRoute>
          }
        />
        <Route
          path="/signup"
          element={
            <PublicOnlyRoute>
              <SignupPage />
            </PublicOnlyRoute>
          }
        />
        <Route
          path="/forgot-password"
          element={
            <PublicOnlyRoute>
              <ForgotPasswordPage />
            </PublicOnlyRoute>
          }
        />
        <Route path="/reset-password" element={<ResetPasswordPage />} />

        <Route
          path="/"
          element={
            <ProtectedRoute>
              <LandingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/workspace"
          element={
            <ProtectedRoute>
              <WorkspacePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/warroom/:taskId"
          element={
            <ProtectedRoute>
              <LiveWarroomPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/results/:taskId"
          element={
            <ProtectedRoute>
              <FinalSolutionPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/history"
          element={
            <ProtectedRoute>
              <HistoryPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
};
