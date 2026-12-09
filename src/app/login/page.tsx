"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Eye, EyeOff, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { NeonPreWarmer } from "@/components/NeonPreWarmer";
import { BrandLogo } from "@/components/BrandLogo";
import { useActionLock } from "@/lib/useActionLock";

export default function LoginPage() {
  const router = useRouter();
  const { runLocked, isLocked } = useActionLock();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await runLocked("LOGIN", async () => {
      setError("");
      try {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (!res.ok) {
          if (data.needsSetup) {
            router.push("/setup");
            return;
          }
          setError(data.error || "Invalid credentials");
          return;
        }
        router.push(data.redirectTo || "/app");
        router.refresh();
      } catch {
        setError("Unable to reach server. Please check your internet connection.");
      }
    });
  }

  return (
    <main className="min-h-dvh flex flex-col justify-center py-8 px-4 sm:px-6">
      <NeonPreWarmer />

      <div className="max-w-md w-full mx-auto glass-card rounded-3xl p-6 sm:p-8 space-y-6">
        <header className="space-y-4">
          <div className="inline-flex items-center gap-3">
            <BrandLogo size={46} />
            <div>
              <div className="text-base font-bold text-[#1b2a80] leading-tight tracking-tight">
                Inspire Associates
              </div>
              <div className="text-[11px] font-medium text-slate-500">
                Workspace Portal
              </div>
            </div>
          </div>

          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Sign in to your account
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Enter your registered email and password to continue.
            </p>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            aria-live="polite"
            className="glass-subtle rounded-2xl border-l-4 border-l-[#1b2a80] px-4 py-3 text-xs sm:text-sm font-medium text-[#1b2a80]"
          >
            {error}
          </div>
        )}

        <form
          method="post"
          action="/api/auth/login"
          onSubmit={handleSubmit}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <label htmlFor="email" className="block text-xs font-semibold text-slate-700">
              Email Address <span aria-hidden="true" className="text-[#0058cc]">*</span>
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              spellCheck={false}
              autoComplete="username"
              enterKeyHint="next"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError("");
              }}
              placeholder="you@inspireassociates.com"
              className="w-full rounded-2xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0058cc] focus:outline-none focus:ring-2 focus:ring-[#00a6f2]/20 transition-shadow"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="current-password"
                className="block text-xs font-semibold text-slate-700"
              >
                Password <span aria-hidden="true" className="text-[#0058cc]">*</span>
              </label>
              <Link
                href="/reset-password"
                prefetch={false}
                className="text-xs font-semibold text-[#0058cc] hover:text-[#1b2a80] transition-colors"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <input
                id="current-password"
                name="password"
                type={showPw ? "text" : "password"}
                required
                autoComplete="current-password"
                enterKeyHint="done"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError("");
                }}
                className="w-full rounded-2xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 pr-11 text-sm text-slate-900 focus:border-[#0058cc] focus:outline-none focus:ring-2 focus:ring-[#00a6f2]/20 transition-shadow"
              />
              <button
                type="button"
                aria-pressed={showPw}
                aria-label={showPw ? "Hide password" : "Show password"}
                onClick={() => setShowPw((p) => !p)}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-[#1b2a80] rounded-xl transition-colors"
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isLocked("LOGIN")}
            className="w-full brand-btn inline-flex items-center justify-center gap-2 rounded-2xl font-semibold text-sm px-5 py-3 disabled:opacity-55"
          >
            {isLocked("LOGIN") ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Signing In...
              </>
            ) : (
              <>
                <KeyRound className="w-4 h-4" />
                Sign In
              </>
            )}
          </button>
        </form>

        <footer className="pt-4 border-t border-slate-200/60 flex items-center justify-center text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#0058cc]" />
            Protected 30-Day Encrypted Session
          </span>
        </footer>
      </div>
    </main>
  );
}
