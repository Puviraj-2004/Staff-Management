"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CalendarCheck2,
  CalendarDays,
  Check,
  Clock,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useActionLock } from "@/lib/useActionLock";

interface UserBalance {
  year: string;
  paidQuota: number;
  paidUsed: number;
  paidRemaining: number;
  sickQuota: number;
  sickUsed: number;
  sickRemaining: number;
  monthlyPermissionLimit: number;
  permissionsUsedThisMonth: number;
}

interface HolidayRow {
  id: number;
  date: string;
  title: string;
  type: "PUBLIC" | "COMPANY";
}

interface AdminLeaveRow {
  id: number;
  userId: number;
  leaveType: "PLANNED" | "SICK_EMERGENCY" | "HALF_DAY" | "PERMISSION";
  durationCategory: string;
  permissionMinutes: number;
  permissionWindow: string | null;
  startDate: string;
  endDate: string;
  totalDays: number;
  subject: string;
  letterBody: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  adminRemarks: string | null;
  createdAt: string;
  staff: {
    id: number;
    name: string;
    staffCode: string;
    email: string;
    designation: string;
  } | null;
}

function formatLeaveBadge(lv: AdminLeaveRow): string {
  if (lv.leaveType === "PERMISSION" || lv.durationCategory.startsWith("PERMISSION")) {
    return `Permission • ${lv.permissionWindow || `${lv.permissionMinutes}m`}`;
  }
  if (lv.leaveType === "HALF_DAY" || lv.durationCategory.startsWith("HALF_DAY")) {
    const cleanWin = (lv.permissionWindow || "0.5d").replace(/\s*\((Morning|Afternoon)\)/i, "");
    return `Half-Day • ${cleanWin}`;
  }
  if (lv.leaveType === "SICK_EMERGENCY") {
    return "Emergency / Sick Leave";
  }
  return "Planned Full-Day Leave";
}

function cleanLetterBody(raw: string): string {
  const idx = raw.indexOf("Respected Sir/Madam,");
  const trimmedTop = idx >= 0 ? raw.slice(idx) : raw;
  return trimmedTop
    .split("\n")
    .filter(
      (line) =>
        !/^(Date|From|Subject|Request Type|Schedule|Leave Dates|Leave Category)\s*:/i.test(
          line.trim()
        )
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export default function AdminLeavesDeskPage() {
  const [activeView, setActiveView] = useState<"REQUESTS" | "HOLIDAYS">("REQUESTS");
  const [leaves, setLeaves] = useState<AdminLeaveRow[]>([]);
  const [holidays, setHolidays] = useState<HolidayRow[]>([]);
  const [balancesByUser, setBalancesByUser] = useState<Record<number, UserBalance>>({});
  const [filter, setFilter] = useState<"ALL" | "PENDING" | "APPROVED" | "REJECTED">("ALL");
  const [remarksById, setRemarksById] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  // Holiday form
  const [holDate, setHolDate] = useState("");
  const [holTitle, setHolTitle] = useState("");
  const [holType, setHolType] = useState<"PUBLIC" | "COMPANY">("PUBLIC");

  const [confirmRejectLeaveId, setConfirmRejectLeaveId] = useState<number | null>(null);
  const [confirmDeleteHoliday, setConfirmDeleteHoliday] = useState<HolidayRow | null>(null);
  const { runLocked, isLocked } = useActionLock();

  const loadLeaves = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/leaves?all=1", { cache: "no-store" });
      const data = await res.json();
      if (data.leaves) setLeaves(data.leaves);
      if (data.holidays) setHolidays(data.holidays);
      if (data.balancesByUser) setBalancesByUser(data.balancesByUser);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLeaves();
  }, [loadLeaves]);

  async function handleReview(leaveId: number, decision: "APPROVED" | "REJECTED") {
    await runLocked(`REV_${leaveId}`, async () => {
      setBusyId(leaveId);
      try {
        const res = await fetch("/api/leaves", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "REVIEW_LEAVE",
            leaveId,
            decision,
            adminRemarks: remarksById[leaveId] || "",
          }),
        });
        if (res.ok) {
          setConfirmRejectLeaveId(null);
          await loadLeaves();
        }
      } finally {
        setBusyId(null);
      }
    });
  }

  async function handleAddHoliday(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!holDate || !holTitle.trim()) return;
    await runLocked("ADD_HOLIDAY", async () => {
      const res = await fetch("/api/holidays", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ADD_HOLIDAY",
          date: holDate,
          title: holTitle,
          type: holType,
        }),
      });
      if (res.ok) {
        setHolDate("");
        setHolTitle("");
        await loadLeaves();
      }
    });
  }

  async function executeDeleteHoliday() {
    if (!confirmDeleteHoliday) return;
    const id = confirmDeleteHoliday.id;
    await runLocked(`DEL_HOL_${id}`, async () => {
      setConfirmDeleteHoliday(null);
      await fetch("/api/holidays", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DELETE_HOLIDAY", id }),
      });
      await loadLeaves();
    });
  }

  const filtered = filter === "ALL" ? leaves : leaves.filter((l) => l.status === filter);

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1b2a80] flex items-center gap-2 tracking-tight">
            <CalendarCheck2 className="w-6 h-6 text-[#0058cc]" />
            Leaves, Half-Day, Permissions &amp; Holidays
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Approving Half-Day or 1h–2h Permissions automatically adjusts that associate&apos;s
            mandatory work hours &amp; checkout unlock time.
          </p>
        </div>

        <div className="inline-flex rounded-2xl glass-card p-1 gap-1 self-start">
          <button
            type="button"
            onClick={() => setActiveView("REQUESTS")}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeView === "REQUESTS"
                ? "brand-btn text-white"
                : "text-slate-600 hover:text-[#1b2a80]"
            }`}
          >
            Leave &amp; Permission Desk ({leaves.filter((l) => l.status === "PENDING").length})
          </button>
          <button
            type="button"
            onClick={() => setActiveView("HOLIDAYS")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeView === "HOLIDAYS"
                ? "brand-btn text-white"
                : "text-slate-600 hover:text-[#1b2a80]"
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            Holiday Calendar ({holidays.length})
          </button>
        </div>
      </header>

      {activeView === "HOLIDAYS" ? (
        <section className="space-y-4">
          <form
            method="post"
            onSubmit={handleAddHoliday}
            className="glass-card rounded-2xl p-5 flex flex-col sm:flex-row items-stretch sm:items-end gap-3"
          >
            <div className="space-y-1">
              <label htmlFor="hol-date" className="block text-xs font-semibold text-slate-700">
                Holiday Date *
              </label>
              <input
                id="hol-date"
                type="date"
                required
                value={holDate}
                onChange={(e) => setHolDate(e.target.value)}
                className="w-full sm:w-44 rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1 flex-1">
              <label htmlFor="hol-title" className="block text-xs font-semibold text-slate-700">
                Festival / Holiday Name *
              </label>
              <input
                id="hol-title"
                type="text"
                required
                placeholder="e.g. Thai Pongal, Deepavali, Independence Day"
                value={holTitle}
                onChange={(e) => setHolTitle(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white/90 px-3.5 py-2 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="hol-type" className="block text-xs font-semibold text-slate-700">
                Type
              </label>
              <select
                id="hol-type"
                value={holType}
                onChange={(e) => setHolType(e.target.value as "PUBLIC" | "COMPANY")}
                className="w-full sm:w-36 rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-sm"
              >
                <option value="PUBLIC">Public Holiday</option>
                <option value="COMPANY">Office Holiday</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={isLocked("ADD_HOLIDAY")}
              className="brand-btn inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              Add Holiday
            </button>
          </form>

          <div className="glass-card rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#1b2a80]">
              Official Office Holidays ({holidays.length})
            </h2>
            <p className="text-xs text-slate-500">
              Holidays listed here are automatically excluded when staff apply for multi-day leave!
            </p>

            {holidays.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                No office holidays added yet. Add festival or public holidays above.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
                {holidays.map((h) => (
                  <div
                    key={h.id}
                    className="glass-subtle rounded-2xl p-3.5 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="text-xs font-mono font-bold text-[#0058cc] tabular-nums">
                        {h.date}
                      </div>
                      <div className="text-sm font-bold text-slate-900 mt-0.5">{h.title}</div>
                      <span className="brand-pill-soft text-[10px] font-semibold px-2 py-0.5 rounded-full inline-block mt-1">
                        {h.type}
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${h.title}`}
                      onClick={() => setConfirmDeleteHoliday(h)}
                      className="p-2 rounded-xl text-slate-400 hover:text-[#1b2a80]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {(["ALL", "PENDING", "APPROVED", "REJECTED"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilter(st)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                  filter === st
                    ? "brand-btn text-white"
                    : "glass-card text-slate-700 hover:text-[#1b2a80]"
                }`}
              >
                {st} ({st === "ALL" ? leaves.length : leaves.filter((l) => l.status === st).length})
              </button>
            ))}
          </div>

          {loading ? (
            <div className="flex items-center gap-2 p-8 text-sm text-slate-600">
              <Loader2 className="w-4 h-4 animate-spin text-[#0058cc]" />
              Loading requests...
            </div>
          ) : filtered.length === 0 ? (
            <div className="glass-card rounded-2xl p-8 text-center text-sm text-slate-500">
              No leave or permission requests in this view.
            </div>
          ) : (
            <div className="space-y-4">
              {filtered.map((lv) => {
                const bal = balancesByUser[lv.userId];
                const isUrgentOrPerm =
                  lv.leaveType === "SICK_EMERGENCY" ||
                  lv.leaveType === "PERMISSION" ||
                  lv.leaveType === "HALF_DAY";

                return (
                  <article
                    key={lv.id}
                    className="glass-card rounded-2xl p-5 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-base text-slate-900">
                            {lv.staff?.name || `Staff #${lv.userId}`}
                          </span>
                          <span className="text-xs font-mono px-2 py-0.5 rounded-md glass-subtle text-slate-700">
                            {lv.staff?.staffCode}
                          </span>
                          <span
                            className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                              isUrgentOrPerm
                                ? "bg-[#1b2a80] text-white"
                                : "brand-pill-soft"
                            }`}
                          >
                            {formatLeaveBadge(lv)}
                          </span>
                        </div>

                        <p className="text-xs text-slate-600">
                          Date: <strong>{lv.startDate}</strong>
                          {lv.endDate !== lv.startDate && (
                            <>
                              {" "}
                              to <strong>{lv.endDate}</strong> ({lv.totalDays} working days)
                            </>
                          )}{" "}
                          • Subject: <strong className="text-[#1b2a80]">{lv.subject}</strong>
                        </p>

                        {bal && (
                          <div className="inline-flex items-center gap-3 text-[11px] glass-subtle px-3 py-1 rounded-xl text-slate-600 mt-1 tabular-nums">
                            <span>
                              Paid Balance:{" "}
                              <strong className="text-[#1b2a80]">
                                {bal.paidRemaining}/{bal.paidQuota}d
                              </strong>
                            </span>
                            <span>•</span>
                            <span>
                              Sick Balance:{" "}
                              <strong className="text-[#0058cc]">
                                {bal.sickRemaining}/{bal.sickQuota}d
                              </strong>
                            </span>
                            <span>•</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3 text-[#00a6f2]" />
                              Month Permissions:{" "}
                              <strong>
                                {bal.permissionsUsedThisMonth}/{bal.monthlyPermissionLimit}
                              </strong>
                            </span>
                          </div>
                        )}
                      </div>

                      <span
                        className={`self-start px-3 py-1 rounded-full text-xs font-bold ${
                          lv.status === "APPROVED"
                            ? "brand-btn text-white"
                            : lv.status === "REJECTED"
                            ? "bg-slate-200 text-slate-700"
                            : "brand-pill-soft"
                        }`}
                      >
                        {lv.status}
                      </span>
                    </div>

                    <pre className="whitespace-pre-wrap font-sans text-xs glass-subtle rounded-2xl p-4 text-slate-700 leading-relaxed">
                      {cleanLetterBody(lv.letterBody)}
                    </pre>

                    {lv.status === "PENDING" ? (
                      <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                        <input
                          aria-label="Admin remarks"
                          type="text"
                          placeholder="Optional approval/rejection remarks..."
                          value={remarksById[lv.id] ?? ""}
                          onChange={(e) =>
                            setRemarksById({ ...remarksById, [lv.id]: e.target.value })
                          }
                          className="rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm flex-1"
                        />

                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busyId === lv.id}
                            onClick={() => handleReview(lv.id, "APPROVED")}
                            className="brand-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                          >
                            <Check className="w-4 h-4" />
                            Approve &amp; Notify
                          </button>
                          <button
                            type="button"
                            disabled={busyId === lv.id}
                            onClick={() => setConfirmRejectLeaveId(lv.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl glass-subtle text-slate-700 px-4 py-2 text-xs font-semibold hover:bg-white/90 disabled:opacity-50"
                          >
                            <X className="w-4 h-4" />
                            Reject
                          </button>
                        </div>
                      </div>
                    ) : (
                      lv.adminRemarks && (
                        <p className="text-xs text-slate-600">
                          <strong className="text-[#1b2a80]">Admin Decision Remarks:</strong>{" "}
                          {lv.adminRemarks}
                        </p>
                      )
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirmRejectLeaveId !== null}
        title="Reject Request?"
        description="Are you sure you want to reject this leave/permission request? An email notification will be sent to the staff member."
        confirmLabel="Yes, Reject"
        onConfirm={async () => {
          if (confirmRejectLeaveId) {
            await handleReview(confirmRejectLeaveId, "REJECTED");
          }
        }}
        onCancel={() => setConfirmRejectLeaveId(null)}
      />

      <ConfirmDialog
        open={confirmDeleteHoliday !== null}
        title="Remove Holiday?"
        description={`Remove "${confirmDeleteHoliday?.title}" (${confirmDeleteHoliday?.date}) from the Office Holiday Calendar?`}
        confirmLabel="Remove Holiday"
        onConfirm={executeDeleteHoliday}
        onCancel={() => setConfirmDeleteHoliday(null)}
      />
    </div>
  );
}
