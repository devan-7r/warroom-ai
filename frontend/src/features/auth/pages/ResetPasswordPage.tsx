import React, { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertCircle, Check, CheckCircle2, Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { confirmPasswordReset } from "@/features/auth/api/authApi";
import { extractApiError } from "@/shared/api/client";
import { AuthLayout } from "@/features/auth/components/AuthLayout";

export const ResetPasswordPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = (searchParams.get("token") || "").trim();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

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

    if (!token || token.length < 16) {
      setError("Reset token is missing or invalid. Please request a new reset link.");
      return;
    }
    if (!checks.slice(0, 4).every((c) => c.ok)) {
      setError("Password must be at least 8 characters with uppercase, lowercase, and a number.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Password and confirm password do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await confirmPasswordReset({
        token,
        password,
        confirm_password: confirmPassword,
      });
      setSuccess(res.message);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Choose new password"
      subtitle="Enter a strong new password for your WARROOM AI account."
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

      {success ? (
        <div className="space-y-4 text-center">
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-2xl border border-white/30 bg-white/[0.1] px-4 py-3 text-left text-xs leading-relaxed text-white"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-white" />
            <span>{success}</span>
          </div>
          <Link
            to="/login"
            className="flex h-[46px] w-full items-center justify-center rounded-full bg-white px-5 text-sm font-semibold text-black shadow-[0_12px_32px_rgba(255,255,255,0.22)] transition hover:bg-zinc-200"
          >
            Continue to Sign In
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="reset-password" className="mb-1.5 block text-xs font-medium text-zinc-300">
              New Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                id="reset-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter new password"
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

          <div>
            <label
              htmlFor="reset-confirm-password"
              className="mb-1.5 block text-xs font-medium text-zinc-300"
            >
              Confirm New Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                id="reset-confirm-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm new password"
                className="w-full rounded-2xl border border-white/16 bg-white/[0.05] py-3 pl-10 pr-4 text-sm text-white placeholder-zinc-500 transition focus:border-white/50 focus:bg-white/[0.08] focus:outline-none"
              />
            </div>
          </div>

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
            className="flex h-[46px] w-full items-center justify-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-black shadow-[0_12px_32px_rgba(255,255,255,0.22)] transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-65"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Updating password...</span>
              </>
            ) : (
              <span>Update Password</span>
            )}
          </button>
        </form>
      )}
    </AuthLayout>
  );
};
