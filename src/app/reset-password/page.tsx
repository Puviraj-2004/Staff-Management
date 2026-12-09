"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Loader2, Mail } from "lucide-react";
import { NeonPreWarmer } from "@/components/NeonPreWarmer";
import { BrandLogo } from "@/components/BrandLogo";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState<"REQUEST" | "CONFIRM" | "DONE">("REQUEST");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  async function handleRequestOtp(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setInfo("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: "REQUEST", email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not send reset code.");
        setLoading(false);
        return;
      }
      setInfo(data.message || "6-digit code sent to your email.");
      setStep("CONFIRM");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmReset(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: "CONFIRM", email, otp, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Reset failed.");
        setLoading(false);
        return;
      }
      setStep("DONE");
      setTimeout(() => router.push("/login"), 2000);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-dvh flex flex-col justify-center py-8 px-4 sm:px-6">
      <NeonPreWarmer />

      <div className="max-w-md w-full mx-auto glass-card rounded-3xl p-6 sm:p-8 space-y-6">
        <header className="space-y-3">
          <div className="flex items-center justify-between">
            <BrandLogo size={42} />
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0058cc] hover:text-[#1b2a80] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Sign In
            </Link>
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Reset Password
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Receive a 6-digit verification code via email to set a new password.
            </p>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="glass-subtle rounded-2xl border-l-4 border-l-[#1b2a80] px-4 py-3 text-xs sm:text-sm font-medium text-[#1b2a80]"
          >
            {error}
          </div>
        )}

        {info && step === "CONFIRM" && (
          <div
            role="status"
            className="brand-pill-soft rounded-2xl px-4 py-3 text-xs sm:text-sm font-medium"
          >
            {info}
          </div>
        )}

        {step === "REQUEST" && (
          <form method="post" onSubmit={handleRequestOtp} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="reset-email" className="block text-xs font-semibold text-slate-700">
                Registered Email Address <span aria-hidden="true" className="text-[#0058cc]">*</span>
              </label>
              <input
                id="reset-email"
                name="email"
                type="email"
                required
                spellCheck={false}
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@inspireassociates.com"
                className="w-full rounded-2xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0058cc] focus:outline-none focus:ring-2 focus:ring-[#00a6f2]/20"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full brand-btn inline-flex items-center justify-center gap-2 rounded-2xl font-semibold text-sm px-5 py-3 disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Sending Code...
                </>
              ) : (
                <>
                  <Mail className="w-4 h-4" />
                  Send 6-Digit Reset Code
                </>
              )}
            </button>
          </form>
        )}

        {step === "CONFIRM" && (
          <form method="post" onSubmit={handleConfirmReset} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="reset-otp" className="block text-xs font-semibold text-slate-700">
                6-Digit Verification Code <span aria-hidden="true" className="text-[#0058cc]">*</span>
              </label>
              <input
                id="reset-otp"
                name="otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                placeholder="123456"
                className="w-full rounded-2xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 text-center font-mono text-lg tracking-widest text-[#1b2a80] focus:border-[#0058cc] focus:outline-none focus:ring-2 focus:ring-[#00a6f2]/20"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="reset-new-pw" className="block text-xs font-semibold text-slate-700">
                New Password (min 6 chars) <span aria-hidden="true" className="text-[#0058cc]">*</span>
              </label>
              <div className="relative">
                <input
                  id="reset-new-pw"
                  name="newPassword"
                  type={showPw ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 pr-11 text-sm text-slate-900 focus:border-[#0058cc] focus:outline-none focus:ring-2 focus:ring-[#00a6f2]/20"
                />
                <button
                  type="button"
                  aria-pressed={showPw}
                  aria-label={showPw ? "Hide password" : "Show password"}
                  onClick={() => setShowPw((p) => !p)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-[#1b2a80] rounded-xl"
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full brand-btn inline-flex items-center justify-center gap-2 rounded-2xl font-semibold text-sm px-5 py-3 disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Updating Password...
                </>
              ) : (
                <>
                  <KeyRound className="w-4 h-4" />
                  Update Password
                </>
              )}
            </button>
          </form>
        )}

        {step === "DONE" && (
          <div role="status" className="text-center space-y-3 py-4">
            <CheckCircle2 className="w-10 h-10 text-[#00a6f2] mx-auto" />
            <h2 className="text-lg font-bold text-slate-900">Password Updated!</h2>
            <p className="text-sm text-slate-500">Redirecting you to Sign In...</p>
          </div>
        )}
      </div>
    </main>
  );
}
