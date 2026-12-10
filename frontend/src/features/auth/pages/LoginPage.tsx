import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowRight, CheckCircle2, Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";
import { loginWithEmail } from "@/features/auth/api/authApi";
import { extractApiError } from "@/shared/api/client";
import { AuthLayout } from "@/features/auth/components/AuthLayout";
import { useAuthStore } from "@/features/auth/store/authStore";

const EMAIL_RE = /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/;

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { setAuthenticated } = useAuthStore();

  const locationState = location.state as {
    from?: { pathname?: string };
    signupSuccess?: boolean;
    email?: string;
  } | null;
  const redirectTo = locationState?.from?.pathname || "/";

  const [email, setEmail] = useState(locationState?.email || "");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSignupNotice, setShowSignupNotice] = useState(Boolean(locationState?.signupSuccess));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setShowSignupNotice(false);

    const trimmedEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(trimmedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (!password) {
      setError("Please enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await loginWithEmail({
        email: trimmedEmail,
        password,
        remember_me: rememberMe,
      });
      setAuthenticated(res.user, res.csrf_token);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to access your WARROOM AI multi-agent workspace."
    >
      {showSignupNotice && !error && (
        <div
          role="status"
          className="mb-5 flex items-start gap-2.5 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-xs leading-relaxed text-emerald-200"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
          <span>Account created successfully! Please sign in to continue.</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-2xl border border-white/25 bg-white/[0.08] px-4 py-3 text-xs leading-relaxed text-white"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-white" />
          <span>{error}</span>
        </div>
      )}

      {/* Email / Password Form */}
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="login-email" className="mb-1.5 block text-xs font-medium text-zinc-300">
            Email address
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="w-full rounded-2xl border border-white/16 bg-white/[0.05] py-3 pl-10 pr-4 text-sm text-white placeholder-zinc-500 transition focus:border-white/50 focus:bg-white/[0.08] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="login-password" className="block text-xs font-medium text-zinc-300">
              Password
            </label>
            <Link
              to="/forgot-password"
              className="text-xs font-medium text-zinc-300 transition hover:text-white"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full rounded-2xl border border-white/16 bg-white/[0.05] py-3 pl-10 pr-11 text-sm text-white placeholder-zinc-500 transition focus:border-white/50 focus:bg-white/[0.08] focus:outline-none"
            />
            <button
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-zinc-400 transition hover:text-white"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 text-xs text-zinc-300 select-none">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
            className="h-4 w-4 rounded border-white/25 bg-black/60 accent-white"
          />
          <span>Remember me for 30 days</span>
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="flex h-[46px] w-full items-center justify-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-black shadow-[0_12px_32px_rgba(255,255,255,0.22)] transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-65"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Signing in...</span>
            </>
          ) : (
            <>
              <span>Sign In</span>
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <div className="mt-6 border-t border-white/[0.1] pt-5 text-center text-xs text-zinc-400">
        Don&apos;t have an account?{" "}
        <Link to="/signup" className="font-semibold text-white transition hover:underline">
          Create an account
        </Link>
      </div>
    </AuthLayout>
  );
};
