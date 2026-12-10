import React, { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User,
} from "lucide-react";
import { logoutSession, registerWithEmail } from "@/features/auth/api/authApi";
import { extractApiError } from "@/shared/api/client";
import { AuthLayout } from "@/features/auth/components/AuthLayout";

const EMAIL_RE = /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/;

export const SignupPage: React.FC = () => {
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const checks = useMemo(
    () => [
      { label: "8+ characters", ok: password.length >= 8 },
      { label: "Uppercase letter", ok: /[A-Z]/.test(password) },
      { label: "Lowercase letter", ok: /[a-z]/.test(password) },
      { label: "Number", ok: /[0-9]/.test(password) },
      { label: "Passwords match", ok: password.length > 0 && password === confirmPassword },
    ],
    [password, confirmPassword]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanedName = fullName.trim();
    const cleanedEmail = email.trim().toLowerCase();

    if (cleanedName.length < 2) {
      setError("Please enter your full name (at least 2 characters).");
      return;
    }
    if (!EMAIL_RE.test(cleanedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (!checks.slice(0, 4).every((c) => c.ok)) {
      setError("Password must be at least 8 characters and include uppercase, lowercase, and a number.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Password and confirm password do not match.");
      return;
    }

    setSubmitting(true);
    try {
      await registerWithEmail({
        full_name: cleanedName,
        email: cleanedEmail,
        password,
        confirm_password: confirmPassword,
      });
      try {
        await logoutSession();
      } catch {
        // Ignore if session cookie wasn't persisted; still route to Sign In.
      }
      navigate("/login", {
        replace: true,
        state: { signupSuccess: true, email: cleanedEmail },
      });
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Create account"
      subtitle="Join WARROOM AI to orchestrate multi-agent architectures and solutions."
    >
      {error && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-2xl border border-white/25 bg-white/[0.08] px-4 py-3 text-xs leading-relaxed text-white"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-white" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
        <div>
          <label htmlFor="signup-name" className="mb-1.5 block text-xs font-medium text-zinc-300">
            Full Name
          </label>
          <div className="relative">
            <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              id="signup-name"
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Ada Lovelace"
              className="w-full rounded-2xl border border-white/16 bg-white/[0.05] py-2.5 pl-10 pr-4 text-sm text-white placeholder-zinc-500 transition focus:border-white/50 focus:bg-white/[0.08] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="signup-email" className="mb-1.5 block text-xs font-medium text-zinc-300">
            Email Address
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              id="signup-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ada@company.com"
              className="w-full rounded-2xl border border-white/16 bg-white/[0.05] py-2.5 pl-10 pr-4 text-sm text-white placeholder-zinc-500 transition focus:border-white/50 focus:bg-white/[0.08] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="signup-password"
            className="mb-1.5 block text-xs font-medium text-zinc-300"
          >
            Password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              id="signup-password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Create a strong password"
              className="w-full rounded-2xl border border-white/16 bg-white/[0.05] py-2.5 pl-10 pr-11 text-sm text-white placeholder-zinc-500 transition focus:border-white/50 focus:bg-white/[0.08] focus:outline-none"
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

        <div>
          <label
            htmlFor="signup-confirm-password"
            className="mb-1.5 block text-xs font-medium text-zinc-300"
          >
            Confirm Password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              id="signup-confirm-password"
              type={showConfirm ? "text" : "password"}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm your password"
              className="w-full rounded-2xl border border-white/16 bg-white/[0.05] py-2.5 pl-10 pr-11 text-sm text-white placeholder-zinc-500 transition focus:border-white/50 focus:bg-white/[0.08] focus:outline-none"
            />
            <button
              type="button"
              aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
              onClick={() => setShowConfirm((prev) => !prev)}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-zinc-400 transition hover:text-white"
            >
              {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Password Strength Checklist */}
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3">
          {checks.map((item) => (
            <div
              key={item.label}
              className={`flex items-center gap-1.5 text-[11px] ${
                item.ok ? "text-white" : "text-zinc-500"
              }`}
            >
              <Check className={`h-3 w-3 shrink-0 ${item.ok ? "opacity-100" : "opacity-35"}`} />
              <span>{item.label}</span>
            </div>
          ))}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="mt-1 flex h-[46px] w-full items-center justify-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-black shadow-[0_12px_32px_rgba(255,255,255,0.22)] transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-65"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Creating account...</span>
            </>
          ) : (
            <>
              <span>Create Account</span>
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <div className="mt-5 border-t border-white/[0.1] pt-4 text-center text-xs text-zinc-400">
        Already have an account?{" "}
        <Link to="/login" className="font-semibold text-white transition hover:underline">
          Sign in
        </Link>
      </div>
    </AuthLayout>
  );
};
