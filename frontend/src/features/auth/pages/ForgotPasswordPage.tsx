import React, { useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, Mail } from "lucide-react";
import { requestPasswordReset } from "@/features/auth/api/authApi";
import { extractApiError } from "@/shared/api/client";
import { AuthLayout } from "@/features/auth/components/AuthLayout";

const EMAIL_RE = /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/;

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    const cleanedEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanedEmail)) {
      setError("Please enter a valid registered email address.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await requestPasswordReset(cleanedEmail);
      setSuccessMessage(res.message);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Reset password"
      subtitle="Enter your registered email address to receive a single-use reset link."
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

      {successMessage && (
        <div
          role="status"
          className="mb-5 flex items-start gap-2.5 rounded-2xl border border-white/30 bg-white/[0.1] px-4 py-3 text-xs leading-relaxed text-white"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-white" />
          <span>{successMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="forgot-email" className="mb-1.5 block text-xs font-medium text-zinc-300">
            Email address
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              id="forgot-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="w-full rounded-2xl border border-white/16 bg-white/[0.05] py-3 pl-10 pr-4 text-sm text-white placeholder-zinc-500 transition focus:border-white/50 focus:bg-white/[0.08] focus:outline-none"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="flex h-[46px] w-full items-center justify-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-black shadow-[0_12px_32px_rgba(255,255,255,0.22)] transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-65"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Sending reset link...</span>
            </>
          ) : (
            <span>Send Reset Link</span>
          )}
        </button>
      </form>

      <div className="mt-6 border-t border-white/[0.1] pt-5 text-center">
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 transition hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
        </Link>
      </div>
    </AuthLayout>
  );
};
