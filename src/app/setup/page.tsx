"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
  Wifi,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";

export default function SetupWizardPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [alreadyInitialized, setAlreadyInitialized] = useState(false);
  const [hasEnvDbUrl, setHasEnvDbUrl] = useState(false);
  const [detectedIp, setDetectedIp] = useState("127.0.0.1");

  const [databaseUrl, setDatabaseUrl] = useState("");
  const [companyName, setCompanyName] = useState("Inspire Associates");
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminMobile, setAdminMobile] = useState("");
  const [adminDob, setAdminDob] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [addCurrentIpAsOffice, setAddCurrentIpAsOffice] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/setup", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (data.hasAdmin) {
          setAlreadyInitialized(true);
        }
        setHasEnvDbUrl(Boolean(data.hasEnvDbUrl || data.dbConfigured));
        if (data.currentIp) setDetectedIp(data.currentIp);
      })
      .catch(() => {})
      .finally(() => setChecking(false));
  }, []);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          databaseUrl: databaseUrl.trim() || undefined,
          companyName,
          adminName,
          adminEmail,
          adminMobile,
          adminDob,
          adminPassword,
          addCurrentIpAsOffice,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Setup failed");
        setSubmitting(false);
        return;
      }
      router.push(data.redirectTo || "/admin");
    } catch {
      setError("Network error while initializing system.");
      setSubmitting(false);
    }
  }

  if (checking) {
    return (
      <main className="min-h-dvh flex items-center justify-center p-6">
        <div className="glass-card rounded-2xl px-5 py-3.5 flex items-center gap-2.5 text-slate-700 text-sm font-medium">
          <Loader2 className="w-5 h-5 animate-spin text-[#0058cc]" />
          Checking system status...
        </div>
      </main>
    );
  }

  if (alreadyInitialized) {
    return (
      <main className="min-h-dvh flex items-center justify-center p-6">
        <div className="max-w-md w-full glass-card rounded-3xl p-8 space-y-4 text-center">
          <div className="mx-auto flex justify-center">
            <BrandLogo size={52} />
          </div>
          <div className="inline-flex items-center gap-1.5 brand-pill-soft px-3 py-1 rounded-full text-xs font-semibold">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#00a6f2]" />
            Workspace Active
          </div>
          <h1 className="text-xl font-bold text-slate-900">System Already Initialized</h1>
          <p className="text-sm text-slate-600">
            Super Admin account is already active. You can modify Wi-Fi IPs, Shift &amp; Break rules,
            Leave rules, and SMTP settings anytime inside <strong>Admin Master Settings</strong>.
          </p>
          <Link
            href="/login"
            className="brand-btn inline-flex items-center justify-center w-full rounded-2xl font-semibold text-sm px-4 py-3"
          >
            Go to Sign In →
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-dvh py-10 px-4 sm:px-6 flex items-center justify-center">
      <div className="max-w-xl w-full glass-card rounded-3xl p-6 sm:p-8 space-y-6">
        <header className="space-y-3 border-b border-slate-200/60 pb-5">
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-3">
              <BrandLogo size={46} />
              <div>
                <div className="text-sm font-bold text-[#1b2a80]">Inspire Associates</div>
                <div className="text-[11px] font-medium text-slate-500">Zero .env Bootstrap</div>
              </div>
            </div>
            <span className="brand-pill-soft px-3 py-1 rounded-full text-[11px] font-semibold">
              Initial Setup
            </span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Initialize Workspace Portal
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">
            Create your first Super Admin account. Every setting (Wi-Fi IPs, Shift &amp; Break rules,
            Leave emails, SMTP) can be edited <strong>unlimited times anytime</strong> in the Admin
            Panel.
          </p>
        </header>

        {error && (
          <div
            role="alert"
            className="glass-subtle rounded-2xl border-l-4 border-l-[#1b2a80] px-4 py-3 text-sm font-medium text-[#1b2a80]"
          >
            {error}
          </div>
        )}

        <form method="post" onSubmit={handleSubmit} className="space-y-5">
          {!hasEnvDbUrl && (
            <div className="space-y-1.5 glass-subtle rounded-2xl p-4">
              <label
                htmlFor="setup-db-url"
                className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"
              >
                <Database className="w-4 h-4 text-[#0058cc]" />
                Neon PostgreSQL Connection URL <span aria-hidden="true" className="text-[#0058cc]">*</span>
              </label>
              <input
                id="setup-db-url"
                name="databaseUrl"
                type="url"
                required={!hasEnvDbUrl}
                value={databaseUrl}
                onChange={(e) => setDatabaseUrl(e.target.value)}
                spellCheck={false}
                autoComplete="off"
                placeholder="postgresql://neondb_owner:...@ep-...neon.tech/neondb?sslmode=require"
                className="w-full rounded-2xl border border-slate-200/90 bg-white/90 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0058cc] focus:outline-none focus:ring-2 focus:ring-[#00a6f2]/20"
              />
              <p className="text-xs text-slate-500">
                All tables will be created automatically. No terminal commands or{" "}
                <code>.env</code> file needed!
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="setup-company" className="block text-xs font-semibold text-slate-700">
                Office / Company Name <span aria-hidden="true" className="text-[#0058cc]">*</span>
              </label>
              <input
                id="setup-company"
                name="companyName"
                type="text"
                required
                autoComplete="organization"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full rounded-2xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0058cc] focus:outline-none focus:ring-2 focus:ring-[#00a6f2]/20"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="setup-name" className="block text-xs font-semibold text-slate-700">
                Super Admin Full Name <span aria-hidden="true" className="text-[#0058cc]">*</span>
              </label>
              <input
                id="setup-name"
                name="adminName"
                type="text"
                required
                autoComplete="name"
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder="e.g. Karthik Raja"
                className="w-full rounded-2xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0058cc] focus:outline-none focus:ring-2 focus:ring-[#00a6f2]/20"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="setup-dob" className="block text-xs font-semibold text-slate-700">
                Date of Birth (Optional)
              </label>
              <input
                id="setup-dob"
                name="adminDob"
                type="date"
                autoComplete="bday"
                value={adminDob}
                onChange={(e) => setAdminDob(e.target.value)}
                className="w-full rounded-2xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0058cc] focus:outline-none focus:ring-2 focus:ring-[#00a6f2]/20"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="setup-email" className="block text-xs font-semibold text-slate-700">
                Admin Email ID <span aria-hidden="true" className="text-[#0058cc]">*</span>
              </label>
              <input
                id="setup-email"
                name="adminEmail"
                type="email"
                required
                spellCheck={false}
                autoComplete="email"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                placeholder="admin@inspireassociates.com"
                className="w-full rounded-2xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0058cc] focus:outline-none focus:ring-2 focus:ring-[#00a6f2]/20"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="setup-mobile" className="block text-xs font-semibold text-slate-700">
                Mobile Number <span aria-hidden="true" className="text-[#0058cc]">*</span>
              </label>
              <input
                id="setup-mobile"
                name="adminMobile"
                type="tel"
                required
                autoComplete="tel"
                value={adminMobile}
                onChange={(e) => setAdminMobile(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full rounded-2xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0058cc] focus:outline-none focus:ring-2 focus:ring-[#00a6f2]/20"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="setup-password" className="block text-xs font-semibold text-slate-700">
                Create Admin Password (min 6 characters){" "}
                <span aria-hidden="true" className="text-[#0058cc]">*</span>
              </label>
              <div className="relative">
                <input
                  id="setup-password"
                  name="adminPassword"
                  type={showPw ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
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
          </div>

          <div className="flex items-start gap-3 glass-subtle rounded-2xl p-3.5">
            <input
              id="setup-add-ip"
              name="addCurrentIpAsOffice"
              type="checkbox"
              checked={addCurrentIpAsOffice}
              onChange={(e) => setAddCurrentIpAsOffice(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[#0058cc] rounded"
            />
            <label htmlFor="setup-add-ip" className="text-xs sm:text-sm text-slate-700 cursor-pointer">
              <span className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                <Wifi className="w-3.5 h-3.5 text-[#00a6f2]" />
                Add my current IP ({detectedIp}) as &ldquo;Main Office Wi-Fi&rdquo;
              </span>
              <span className="block text-xs text-slate-500 mt-0.5">
                You can add or update Office Wi-Fi IPs anytime in Admin Master Settings.
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full brand-btn inline-flex items-center justify-center gap-2 rounded-2xl font-semibold text-sm px-5 py-3 disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Creating Tables &amp; Super Admin...
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                Initialize Inspire Associates Management
              </>
            )}
          </button>
        </form>
      </div>
    </main>
  );
}
