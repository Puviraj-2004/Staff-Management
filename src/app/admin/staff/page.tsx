"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Briefcase,
  Cake,
  Edit3,
  Home,
  KeyRound,
  Loader2,
  Mail,
  Network,
  Phone,
  Plus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  ExperienceTimeline,
  OrgTreeView,
  type ExperienceItem,
} from "@/components/OrgTreeView";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useActionLock } from "@/lib/useActionLock";

interface StaffRow {
  id: number;
  staffCode: string;
  name: string;
  dob: string | null;
  email: string;
  mobileNumber: string;
  role: "ADMIN" | "STAFF";
  designation: string;
  department: string;
  joiningDate: string;
  managerId: number | null;
  defaultWfh: boolean;
  isActive: boolean;
  wfhTodayOverride: boolean;
  effectiveWfhToday: boolean;
  experiences: ExperienceItem[];
}

export default function AdminStaffAndWorkTreePage() {
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [todayStr, setTodayStr] = useState("");
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"DIRECTORY" | "WORK_TREE">("DIRECTORY");
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Native <dialog> refs
  const createDialogRef = useRef<HTMLDialogElement>(null);
  const editDialogRef = useRef<HTMLDialogElement>(null);
  const expDialogRef = useRef<HTMLDialogElement>(null);
  const pwDialogRef = useRef<HTMLDialogElement>(null);

  // Create Staff state
  const [newName, setNewName] = useState("");
  const [newDob, setNewDob] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newMobile, setNewMobile] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<"STAFF" | "ADMIN">("STAFF");
  const [newDesignation, setNewDesignation] = useState("");
  const [newJoiningDate, setNewJoiningDate] = useState("");
  const [newManagerId, setNewManagerId] = useState("");
  const [newDefaultWfh, setNewDefaultWfh] = useState(false);

  // Selected Staff for Edit / Experience / Password
  const [selectedStaff, setSelectedStaff] = useState<StaffRow | null>(null);

  // Experience form state
  const [expType, setExpType] = useState<"INTERNAL_ROLE" | "PAST_COMPANY">("INTERNAL_ROLE");
  const [expOrg, setExpOrg] = useState("");
  const [expRole, setExpRole] = useState("");
  const [expStart, setExpStart] = useState("");
  const [expEnd, setExpEnd] = useState("");
  const [expDesc, setExpDesc] = useState("");

  // Password reset state
  const [resetPwValue, setResetPwValue] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeleteExpId, setConfirmDeleteExpId] = useState<number | null>(null);
  const { runLocked } = useActionLock();

  const loadStaff = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/staff", { cache: "no-store" });
      const data = await res.json();
      if (data.staff) {
        setStaff(data.staff);
        setSelectedStaff((prev) =>
          prev ? data.staff.find((s: StaffRow) => s.id === prev.id) ?? null : null
        );
      }
      if (data.todayStr) {
        setTodayStr(data.todayStr);
        setNewJoiningDate((prev) => prev || data.todayStr);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  async function handleCreateStaff(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setBanner(null);
    try {
      const res = await fetch("/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_STAFF",
          name: newName,
          dob: newDob || undefined,
          email: newEmail,
          mobileNumber: newMobile,
          password: newPassword,
          role: newRole,
          designation: newDesignation,
          joiningDate: newJoiningDate,
          managerId: newManagerId ? Number(newManagerId) : null,
          defaultWfh: newDefaultWfh,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || "Failed to add staff" });
      } else {
        setBanner({ type: "success", text: `Added ${data.user.name} (${data.user.staffCode})!` });
        setNewName("");
        setNewDob("");
        setNewEmail("");
        setNewMobile("");
        setNewPassword("");
        setNewDesignation("");
        createDialogRef.current?.close();
        await loadStaff();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateStaff(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedStaff) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_STAFF",
          ...selectedStaff,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || "Update failed" });
      } else {
        setBanner({ type: "success", text: `Updated ${selectedStaff.name}'s profile.` });
        editDialogRef.current?.close();
        await loadStaff();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleTodayWfh(member: StaffRow) {
    const nextEnabled = !member.wfhTodayOverride;
    await fetch("/api/admin/staff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "TOGGLE_DATE_WFH",
        userId: member.id,
        date: todayStr,
        enabled: nextEnabled,
      }),
    });
    await loadStaff();
  }

  async function handleAddExperience(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedStaff) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ADD_EXPERIENCE",
          userId: selectedStaff.id,
          type: expType,
          organizationName: expOrg,
          roleTitle: expRole,
          startDate: expStart,
          endDate: expEnd || undefined,
          description: expDesc || undefined,
        }),
      });
      if (res.ok) {
        setExpOrg("");
        setExpRole("");
        setExpStart("");
        setExpEnd("");
        setExpDesc("");
        await loadStaff();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function executeDeleteExperience() {
    if (!confirmDeleteExpId) return;
    const expId = confirmDeleteExpId;
    await runLocked(`DEL_EXP_${expId}`, async () => {
      await fetch("/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DELETE_EXPERIENCE", experienceId: expId }),
      });
      setConfirmDeleteExpId(null);
      await loadStaff();
    });
  }

  async function handleAdminPasswordReset(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedStaff) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RESET_PASSWORD",
          userId: selectedStaff.id,
          newPassword: resetPwValue,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || "Password reset failed" });
      } else {
        setBanner({
          type: "success",
          text: `Password reset completed for ${selectedStaff.name}.`,
        });
        setResetPwValue("");
        pwDialogRef.current?.close();
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-6 h-6 text-indigo-600" />
            Staff Directory, Career Lines & Work Tree
          </h1>
          <p className="text-sm text-slate-600">
            Manage 10–20 staff profiles (DOB, Email, Mobile), WFH toggles, Experience lines &
            Organization reporting hierarchy.
          </p>
        </div>

        <button
          type="button"
          onClick={() => createDialogRef.current?.showModal()}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 text-white text-xs font-semibold px-4 py-2.5 hover:bg-slate-800 self-start"
        >
          <UserPlus className="w-4 h-4" />
          Add New Staff
        </button>
      </header>

      {banner && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* View Switcher */}
      <div className="inline-flex rounded-xl bg-slate-200/70 p-1 gap-1">
        <button
          type="button"
          onClick={() => setActiveTab("DIRECTORY")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
            activeTab === "DIRECTORY"
              ? "bg-white text-slate-900 shadow-2xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Users className="w-4 h-4" />
          Staff Directory ({staff.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("WORK_TREE")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
            activeTab === "WORK_TREE"
              ? "bg-white text-slate-900 shadow-2xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Network className="w-4 h-4" />
          Company Org / Work Tree
        </button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 p-8 text-sm text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
          Loading staff directory...
        </div>
      ) : activeTab === "WORK_TREE" ? (
        <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-2xs max-w-3xl">
          <div>
            <h2 className="font-bold text-slate-900">Organization Reporting Tree</h2>
            <p className="text-xs text-slate-500">
              Assign a Reporting Manager in any staff member&apos;s Edit Profile modal to update
              this hierarchy automatically.
            </p>
          </div>
          <OrgTreeView nodes={staff.filter((s) => s.isActive)} />
        </section>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {staff.map((member) => {
            const manager = staff.find((m) => m.id === member.managerId);
            return (
              <article
                key={member.id}
                className={`bg-white rounded-2xl border p-5 space-y-4 shadow-2xs ${
                  member.isActive ? "border-slate-200" : "border-slate-200 opacity-60"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-bold text-base text-slate-900">{member.name}</h2>
                      <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {member.staffCode}
                      </span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                          member.role === "ADMIN"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-indigo-50 text-indigo-700"
                        }`}
                      >
                        {member.role}
                      </span>
                      {!member.isActive && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                          Inactive
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {member.designation} • Joined {member.joiningDate}
                    </p>
                    {manager && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Reports to: <strong className="text-slate-700">{manager.name}</strong>
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleTodayWfh(member)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold border transition-colors shrink-0 ${
                      member.effectiveWfhToday
                        ? "bg-blue-50 text-blue-700 border-blue-200"
                        : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    <Home className="w-3.5 h-3.5" />
                    {member.effectiveWfhToday ? "WFH Active Today" : "Grant WFH Today"}
                  </button>
                </div>

                {/* Contact & DOB Chips */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs bg-slate-50 rounded-xl p-3 border border-slate-100">
                  <a
                    href={`mailto:${member.email}`}
                    className="inline-flex items-center gap-1.5 text-slate-700 hover:text-indigo-600 truncate"
                  >
                    <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{member.email}</span>
                  </a>
                  <a
                    href={`tel:${member.mobileNumber}`}
                    className="inline-flex items-center gap-1.5 text-slate-700 hover:text-indigo-600"
                  >
                    <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{member.mobileNumber}</span>
                  </a>
                  <div className="inline-flex items-center gap-1.5 text-slate-700">
                    <Cake className="w-3.5 h-3.5 text-pink-500 shrink-0" />
                    <span>DOB: {member.dob || "Not set"}</span>
                  </div>
                </div>

                {/* Action Footer */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedStaff(member);
                      editDialogRef.current?.showModal();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit Details
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedStaff(member);
                      expDialogRef.current?.showModal();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/60 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100/70"
                  >
                    <Briefcase className="w-3.5 h-3.5" />
                    Experience Lines ({member.experiences.length})
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedStaff(member);
                      setResetPwValue("");
                      pwDialogRef.current?.showModal();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    Reset Password
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* 1. Native Modal Dialog: Add New Staff */}
      <dialog
        ref={createDialogRef}
        aria-labelledby="add-staff-heading"
        className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-0 shadow-xl"
      >
        <div className="p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h1 id="add-staff-heading" className="text-lg font-bold text-slate-900">
              Add New Staff Member
            </h1>
            <button
              type="button"
              aria-label="Close modal"
              onClick={() => createDialogRef.current?.close()}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form method="post" onSubmit={handleCreateStaff} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <label htmlFor="st-name" className="block text-xs font-semibold text-slate-700">
                  Full Name *
                </label>
                <input
                  id="st-name"
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="st-dob" className="block text-xs font-semibold text-slate-700">
                  Date of Birth (DOB) *
                </label>
                <input
                  id="st-dob"
                  type="date"
                  required
                  value={newDob}
                  onChange={(e) => setNewDob(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="st-email" className="block text-xs font-semibold text-slate-700">
                  Email Address *
                </label>
                <input
                  id="st-email"
                  type="email"
                  required
                  spellCheck={false}
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="st-mobile" className="block text-xs font-semibold text-slate-700">
                  Mobile Number *
                </label>
                <input
                  id="st-mobile"
                  type="tel"
                  required
                  value={newMobile}
                  onChange={(e) => setNewMobile(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="st-desig" className="block text-xs font-semibold text-slate-700">
                  Designation / Role Title *
                </label>
                <input
                  id="st-desig"
                  type="text"
                  required
                  placeholder="e.g. Senior Developer"
                  value={newDesignation}
                  onChange={(e) => setNewDesignation(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="st-join" className="block text-xs font-semibold text-slate-700">
                  Joining Date *
                </label>
                <input
                  id="st-join"
                  type="date"
                  required
                  value={newJoiningDate}
                  onChange={(e) => setNewJoiningDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="st-mgr" className="block text-xs font-semibold text-slate-700">
                  Reporting Manager (Work Tree)
                </label>
                <select
                  id="st-mgr"
                  value={newManagerId}
                  onChange={(e) => setNewManagerId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="">None (Top Level)</option>
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.designation})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="st-role" className="block text-xs font-semibold text-slate-700">
                  Portal Access Role
                </label>
                <select
                  id="st-role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as "STAFF" | "ADMIN")}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="STAFF">Staff (Mobile PWA)</option>
                  <option value="ADMIN">Admin (Full Control)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="st-pw" className="block text-xs font-semibold text-slate-700">
                  Initial Login Password *
                </label>
                <input
                  id="st-pw"
                  type="text"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <input
                id="st-wfh"
                type="checkbox"
                checked={newDefaultWfh}
                onChange={(e) => setNewDefaultWfh(e.target.checked)}
                className="h-4 w-4 accent-indigo-600 rounded"
              />
              <label htmlFor="st-wfh" className="text-xs sm:text-sm text-slate-700">
                Permanent Work From Home Staff (bypasses Office Wi-Fi IP check daily)
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => createDialogRef.current?.close()}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-slate-900 text-white px-5 py-2 text-xs font-semibold hover:bg-slate-800 disabled:opacity-60"
              >
                {submitting ? "Creating..." : "Create Staff Account"}
              </button>
            </div>
          </form>
        </div>
      </dialog>

      {/* 2. Native Modal Dialog: Edit Staff Profile */}
      <dialog
        ref={editDialogRef}
        aria-labelledby="edit-staff-heading"
        className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-0 shadow-xl"
      >
        {selectedStaff && (
          <div className="p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h1 id="edit-staff-heading" className="text-lg font-bold text-slate-900">
                Edit Staff — {selectedStaff.name} ({selectedStaff.staffCode})
              </h1>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => editDialogRef.current?.close()}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form method="post" onSubmit={handleUpdateStaff} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label htmlFor="ed-name" className="block text-xs font-semibold text-slate-700">
                    Full Name
                  </label>
                  <input
                    id="ed-name"
                    type="text"
                    required
                    value={selectedStaff.name}
                    onChange={(e) =>
                      setSelectedStaff({ ...selectedStaff, name: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="ed-dob" className="block text-xs font-semibold text-slate-700">
                    Date of Birth
                  </label>
                  <input
                    id="ed-dob"
                    type="date"
                    value={selectedStaff.dob || ""}
                    onChange={(e) =>
                      setSelectedStaff({ ...selectedStaff, dob: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="ed-email" className="block text-xs font-semibold text-slate-700">
                    Email
                  </label>
                  <input
                    id="ed-email"
                    type="email"
                    required
                    value={selectedStaff.email}
                    onChange={(e) =>
                      setSelectedStaff({ ...selectedStaff, email: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="ed-mob" className="block text-xs font-semibold text-slate-700">
                    Mobile Number
                  </label>
                  <input
                    id="ed-mob"
                    type="tel"
                    required
                    value={selectedStaff.mobileNumber}
                    onChange={(e) =>
                      setSelectedStaff({ ...selectedStaff, mobileNumber: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="ed-desig" className="block text-xs font-semibold text-slate-700">
                    Designation
                  </label>
                  <input
                    id="ed-desig"
                    type="text"
                    required
                    value={selectedStaff.designation}
                    onChange={(e) =>
                      setSelectedStaff({ ...selectedStaff, designation: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="ed-mgr" className="block text-xs font-semibold text-slate-700">
                    Reporting Manager (Work Tree)
                  </label>
                  <select
                    id="ed-mgr"
                    value={selectedStaff.managerId ?? ""}
                    onChange={(e) =>
                      setSelectedStaff({
                        ...selectedStaff,
                        managerId: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">None (Root / Lead)</option>
                    {staff
                      .filter((s) => s.id !== selectedStaff.id)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.designation})
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={selectedStaff.defaultWfh}
                    onChange={(e) =>
                      setSelectedStaff({ ...selectedStaff, defaultWfh: e.target.checked })
                    }
                    className="h-4 w-4 accent-indigo-600 rounded"
                  />
                  Permanent WFH Mode Enabled
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={selectedStaff.isActive}
                    onChange={(e) =>
                      setSelectedStaff({ ...selectedStaff, isActive: e.target.checked })
                    }
                    className="h-4 w-4 accent-emerald-600 rounded"
                  />
                  Account Active (uncheck to deactivate & revoke 30-day login token)
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => editDialogRef.current?.close()}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-indigo-600 text-white px-5 py-2 text-xs font-semibold hover:bg-indigo-700"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        )}
      </dialog>

      {/* 3. Native Modal Dialog: Career & Past Experience Lines */}
      <dialog
        ref={expDialogRef}
        aria-labelledby="exp-staff-heading"
        className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-0 shadow-xl"
      >
        {selectedStaff && (
          <div className="p-6 space-y-5 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h1 id="exp-staff-heading" className="text-lg font-bold text-slate-900">
                  Work Progression & Experience Lines — {selectedStaff.name}
                </h1>
                <p className="text-xs text-slate-500">
                  Record internal promotions/role updates and prior company work experience.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => expDialogRef.current?.close()}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <ExperienceTimeline
              experiences={selectedStaff.experiences}
              canDelete
              onDelete={(expId) => setConfirmDeleteExpId(expId)}
            />

            <form
              method="post"
              onSubmit={handleAddExperience}
              className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3"
            >
              <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
                + Add Experience / Promotion Line
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="ex-type" className="block text-xs font-semibold text-slate-700">
                    Entry Type
                  </label>
                  <select
                    id="ex-type"
                    value={expType}
                    onChange={(e) =>
                      setExpType(e.target.value as "INTERNAL_ROLE" | "PAST_COMPANY")
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="INTERNAL_ROLE">In-Office Role / Promotion</option>
                    <option value="PAST_COMPANY">Previous Company Experience</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="ex-org" className="block text-xs font-semibold text-slate-700">
                    Company / Organization *
                  </label>
                  <input
                    id="ex-org"
                    type="text"
                    required
                    placeholder="e.g. Inspire Associates / Zoho Corp"
                    value={expOrg}
                    onChange={(e) => setExpOrg(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="ex-role" className="block text-xs font-semibold text-slate-700">
                    Role / Designation *
                  </label>
                  <input
                    id="ex-role"
                    type="text"
                    required
                    placeholder="e.g. Team Lead"
                    value={expRole}
                    onChange={(e) => setExpRole(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label htmlFor="ex-start" className="block text-xs font-semibold text-slate-700">
                      Start Date *
                    </label>
                    <input
                      id="ex-start"
                      type="date"
                      required
                      value={expStart}
                      onChange={(e) => setExpStart(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs bg-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="ex-end" className="block text-xs font-semibold text-slate-700">
                      End Date
                    </label>
                    <input
                      id="ex-end"
                      type="date"
                      value={expEnd}
                      onChange={(e) => setExpEnd(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs bg-white"
                    />
                  </div>
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <label htmlFor="ex-desc" className="block text-xs font-semibold text-slate-700">
                    Key Responsibilities / Highlights
                  </label>
                  <input
                    id="ex-desc"
                    type="text"
                    placeholder="e.g. Promoted to lead 5-member design team"
                    value={expDesc}
                    onChange={(e) => setExpDesc(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 text-white px-4 py-2 text-xs font-semibold hover:bg-slate-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Timeline Entry
                </button>
              </div>
            </form>
          </div>
        )}
      </dialog>

      {/* 4. Native Modal Dialog: Admin Password Reset */}
      <dialog
        ref={pwDialogRef}
        aria-labelledby="pw-reset-heading"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-0 shadow-xl"
      >
        {selectedStaff && (
          <div className="p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h1 id="pw-reset-heading" className="text-base font-bold text-slate-900">
                Reset Password — {selectedStaff.name}
              </h1>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => pwDialogRef.current?.close()}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form method="post" onSubmit={handleAdminPasswordReset} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="adm-new-pw" className="block text-xs font-semibold text-slate-700">
                  New Password for {selectedStaff.email} *
                </label>
                <input
                  id="adm-new-pw"
                  type="text"
                  required
                  minLength={6}
                  placeholder="Enter new password (min 6 chars)"
                  value={resetPwValue}
                  onChange={(e) => setResetPwValue(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
                <p className="text-xs text-slate-500">
                  Previous 30-day active sessions on this staff&apos;s phone will be signed out
                  automatically.
                </p>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => pwDialogRef.current?.close()}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-amber-600 text-white px-4 py-2 text-xs font-semibold hover:bg-amber-700"
                >
                  Reset Password Now
                </button>
              </div>
            </form>
          </div>
        )}
      </dialog>

      <ConfirmDialog
        open={confirmDeleteExpId !== null}
        title="Remove Experience / Timeline Entry?"
        description="Are you sure you want to permanently remove this role/experience entry from this staff member's timeline?"
        confirmLabel="Yes, Remove"
        onConfirm={executeDeleteExperience}
        onCancel={() => setConfirmDeleteExpId(null)}
      />
    </div>
  );
}
