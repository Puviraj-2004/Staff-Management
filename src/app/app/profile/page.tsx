"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  Cake,
  ChevronDown,
  KeyRound,
  Laptop,
  Loader2,
  LogOut,
  Mail,
  Network,
  Phone,
} from "lucide-react";
import {
  ExperienceTimeline,
  OrgTreeView,
  type ExperienceItem,
  type OrgNodeUser,
} from "@/components/OrgTreeView";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useActionLock } from "@/lib/useActionLock";

interface ProfilePayload {
  companyName: string;
  user: {
    id: number;
    staffCode: string;
    name: string;
    email: string;
    mobileNumber: string;
    dob: string | null;
    role: "ADMIN" | "STAFF";
    designation: string;
    department: string;
    joiningDate: string;
  };
  experiences: ExperienceItem[];
  assets: {
    id: number;
    assetCode: string;
    name: string;
    category: string;
    serialNumber: string | null;
    condition: string;
  }[];
  orgTreeUsers: OrgNodeUser[];
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

export default function StaffProfilePage() {
  const router = useRouter();
  const { runLocked, isLocked } = useActionLock();
  const [data, setData] = useState<ProfilePayload | null>(null);
  const [loading, setLoading] = useState(true);

  const [expOpen, setExpOpen] = useState(false);
  const [treeOpen, setTreeOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwMsg, setPwMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);

  useEffect(() => {
    fetch("/api/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => setData(json))
      .finally(() => setLoading(false));
  }, []);

  async function handleChangePassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await runLocked("CHANGE_PW", async () => {
      setPwMsg(null);
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          step: "CHANGE_SELF",
          currentPassword,
          newPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setPwMsg({ type: "err", text: json.error || "Failed to update password" });
      } else {
        setPwMsg({ type: "ok", text: "Password updated successfully!" });
        setCurrentPassword("");
        setNewPassword("");
      }
    });
  }

  async function executeLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setConfirmLogout(false);
    router.push("/login");
    router.refresh();
  }

  if (loading || !data) {
    return (
      <div className="flex items-center justify-center py-20 text-xs text-slate-500 gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-[#0058cc]" />
        Loading profile...
      </div>
    );
  }

  const u = data.user;

  return (
    <div className="space-y-4">
      {/* 1. Associate Identity Glass Card */}
      <section className="glass-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl brand-btn text-sm font-bold flex items-center justify-center shrink-0">
            {getInitials(u.name)}
          </div>
          <div className="min-w-0">
            <h1 className="font-semibold text-base text-slate-900 truncate">{u.name}</h1>
            <p className="text-xs text-slate-500 truncate">
              <span className="font-mono text-[#0058cc] font-semibold">{u.staffCode}</span> •{" "}
              {u.designation} ({u.department})
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 text-xs glass-subtle rounded-xl p-3.5">
          <div className="flex items-center gap-2.5 text-slate-700">
            <Mail className="w-3.5 h-3.5 text-[#0058cc] shrink-0" />
            <span className="truncate">{u.email}</span>
          </div>
          <div className="flex items-center gap-2.5 text-slate-700 tabular-nums">
            <Phone className="w-3.5 h-3.5 text-[#0058cc] shrink-0" />
            <span>{u.mobileNumber}</span>
          </div>
          <div className="flex items-center gap-2.5 text-slate-700 tabular-nums">
            <Cake className="w-3.5 h-3.5 text-[#0058cc] shrink-0" />
            <span>
              DOB: {u.dob || "Not set"} • Joined: {u.joiningDate}
            </span>
          </div>
        </div>
      </section>

      {/* 2. Assigned Office Assets */}
      <section className="glass-card rounded-2xl p-4 space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-2">
          <Laptop className="w-4 h-4 text-[#0058cc]" />
          Assigned Office Assets ({data.assets.length})
        </h2>
        {data.assets.length === 0 ? (
          <p className="text-xs text-slate-500">No office hardware assigned currently.</p>
        ) : (
          <div className="space-y-2">
            {data.assets.map((ast) => (
              <div
                key={ast.id}
                className="rounded-xl glass-subtle p-3 text-xs flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 truncate">{ast.name}</div>
                  <div className="text-slate-500 truncate">
                    {ast.category} • SN: <span className="font-mono">{ast.serialNumber || "—"}</span>
                  </div>
                </div>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded-lg brand-pill-soft shrink-0">
                  {ast.assetCode}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Smooth Collapsible Experience & Career Lines */}
      <section className="glass-card rounded-2xl overflow-clip">
        <button
          type="button"
          aria-expanded={expOpen}
          onClick={() => setExpOpen((o) => !o)}
          className="w-full flex items-center justify-between px-4 py-3.5 text-xs font-semibold uppercase tracking-wider text-slate-700 hover:bg-white/50 transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-[#0058cc]" />
            Experience & Career Lines ({data.experiences.length})
          </span>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
              expOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        <div className="collapse-panel" data-open={expOpen}>
          <div className="collapse-inner px-4 pb-4 pt-2 border-t border-slate-200/50">
            <ExperienceTimeline experiences={data.experiences} />
          </div>
        </div>
      </section>

      {/* 4. Smooth Collapsible Organization Work Tree */}
      <section className="glass-card rounded-2xl overflow-clip">
        <button
          type="button"
          aria-expanded={treeOpen}
          onClick={() => setTreeOpen((o) => !o)}
          className="w-full flex items-center justify-between px-4 py-3.5 text-xs font-semibold uppercase tracking-wider text-slate-700 hover:bg-white/50 transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <Network className="w-4 h-4 text-[#0058cc]" />
            {data.companyName} — Org Tree
          </span>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
              treeOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        <div className="collapse-panel" data-open={treeOpen}>
          <div className="collapse-inner px-4 pb-4 pt-2 border-t border-slate-200/50">
            <OrgTreeView nodes={data.orgTreeUsers} highlightUserId={u.id} />
          </div>
        </div>
      </section>

      {/* 5. Smooth Collapsible Change Password */}
      <section className="glass-card rounded-2xl overflow-clip">
        <button
          type="button"
          aria-expanded={pwOpen}
          onClick={() => setPwOpen((o) => !o)}
          className="w-full flex items-center justify-between px-4 py-3.5 text-xs font-semibold uppercase tracking-wider text-slate-700 hover:bg-white/50 transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#0058cc]" />
            Security & Change Password
          </span>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
              pwOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        <div className="collapse-panel" data-open={pwOpen}>
          <div className="collapse-inner px-4 pb-4 pt-3 border-t border-slate-200/50 space-y-3">
            {pwMsg && (
              <div
                role="status"
                className="rounded-xl p-2.5 text-xs glass-subtle border-l-4 border-l-[#0058cc] text-slate-900"
              >
                {pwMsg.text}
              </div>
            )}

            <form method="post" onSubmit={handleChangePassword} className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="pf-cur-pw" className="block text-xs font-semibold text-slate-800">
                  Current Password *
                </label>
                <input
                  id="pf-cur-pw"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-sm focus:border-[#0058cc] focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="pf-new-pw" className="block text-xs font-semibold text-slate-800">
                  New Password (min 6 chars) *
                </label>
                <input
                  id="pf-new-pw"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-sm focus:border-[#0058cc] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={isLocked("CHANGE_PW")}
                className="w-full rounded-xl brand-btn text-xs font-semibold py-2.5 disabled:opacity-50"
              >
                {isLocked("CHANGE_PW") ? "Updating..." : "Update Password"}
              </button>
            </form>
          </div>
        </div>
      </section>

      <button
        type="button"
        onClick={() => setConfirmLogout(true)}
        className="w-full inline-flex items-center justify-center gap-2 rounded-2xl glass-card text-[#1b2a80] font-semibold text-xs py-3.5 hover:bg-white/90 transition-colors"
      >
        <LogOut className="w-4 h-4 text-[#0058cc]" />
        Sign Out of Device
      </button>

      <ConfirmDialog
        open={confirmLogout}
        title="Sign Out of Device?"
        description="Are you sure you want to sign out of your Staff Workspace on this phone?"
        confirmLabel="Sign Out"
        cancelLabel="Cancel"
        tone="warning"
        onConfirm={executeLogout}
        onCancel={() => setConfirmLogout(false)}
      />
    </div>
  );
}
