"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  ChevronDown,
  Clock,
  Loader2,
  Plus,
  Send,
} from "lucide-react";
import { useActionLock } from "@/lib/useActionLock";

type RequestMode = "PLANNED" | "SICK_EMERGENCY" | "HALF_DAY" | "PERMISSION";
type DurationCat =
  | "FULL_DAY"
  | "HALF_DAY_FIRST"
  | "HALF_DAY_SECOND"
  | "PERMISSION_1H"
  | "PERMISSION_2H";

interface LeaveBalance {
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

interface HolidayItem {
  id: number;
  date: string;
  title: string;
  type: "PUBLIC" | "COMPANY";
}

interface LeaveRow {
  id: number;
  leaveType: RequestMode;
  durationCategory: DurationCat;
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
}

function diffDays(fromStr: string, toStr: string): number {
  const a = new Date(`${fromStr}T00:00:00Z`).getTime();
  const b = new Date(`${toStr}T00:00:00Z`).getTime();
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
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

export default function StaffLeavesPage() {
  const { runLocked } = useActionLock();
  const [leaves, setLeaves] = useState<LeaveRow[]>([]);
  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [balance, setBalance] = useState<LeaveBalance | null>(null);
  const [advanceNoticeDays, setAdvanceNoticeDays] = useState(2);
  const [todayStr, setTodayStr] = useState("");
  const [loading, setLoading] = useState(true);

  // Strictly CLOSED by default per user requirement!
  const [formOpen, setFormOpen] = useState(false);
  const [holidaysOpen, setHolidaysOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const [leaveType, setLeaveType] = useState<RequestMode>("PLANNED");
  const [durationCategory, setDurationCategory] = useState<DurationCat>("FULL_DAY");
  const [permissionWindow, setPermissionWindow] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [subject, setSubject] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadLeaves = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/leaves", { cache: "no-store" });
      const data = await res.json();
      if (data.leaves) setLeaves(data.leaves);
      if (data.holidays) setHolidays(data.holidays);
      if (data.leaveBalance) setBalance(data.leaveBalance);
      if (data.leavePolicy) setAdvanceNoticeDays(data.leavePolicy.advanceNoticeDays);
      if (data.todayStr) setTodayStr(data.todayStr);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLeaves();
  }, [loadLeaves]);

  const daysAhead = startDate && todayStr ? diffDays(todayStr, startDate) : 99;
  const requiresShortNoticeMode = Boolean(startDate && daysAhead < advanceNoticeDays);
  const isSingleDay = leaveType === "HALF_DAY" || leaveType === "PERMISSION";

  function selectRequestMode(mode: RequestMode) {
    setLeaveType(mode);
    if (mode === "HALF_DAY") {
      setDurationCategory("HALF_DAY_SECOND");
      if (startDate) setEndDate(startDate);
    } else if (mode === "PERMISSION") {
      setDurationCategory("PERMISSION_2H");
      if (startDate) setEndDate(startDate);
    } else {
      setDurationCategory("FULL_DAY");
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await runLocked("SUBMIT_LEAVE", async () => {
      setBanner(null);
      setSubmitting(true);
      try {
        const res = await fetch("/api/leaves", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "APPLY_LEAVE",
            leaveType,
            durationCategory,
            permissionWindow,
            startDate,
            endDate: isSingleDay ? startDate : endDate || startDate,
            subject,
            reason,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setBanner({ type: "err", text: data.error || "Could not submit request." });
        } else {
          setBanner({
            type: "ok",
            text: "Request submitted to Admin! Approved Half-Day / Permissions adjust shift hours automatically.",
          });
          setStartDate("");
          setEndDate("");
          setPermissionWindow("");
          setSubject("");
          setReason("");
          setFormOpen(false);
          await loadLeaves();
        }
      } finally {
        setSubmitting(false);
      }
    });
  }

  const upcomingHolidays = holidays.filter((h) => !todayStr || h.date >= todayStr);

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-lg font-bold text-[#1b2a80] tracking-tight">
          Leaves, Permissions &amp; Holidays
        </h1>
        <p className="text-xs text-slate-500">
          Track leave balance, request Full-Day, Half-Day, or 1h–2h Permission.
        </p>
      </header>

      {/* 1. Yearly Leave Balance & Monthly Permission Tracker */}
      {balance && (
        <section
          aria-label="Leave balance summary"
          className="glass-card rounded-2xl grid grid-cols-3 divide-x divide-slate-200/70 text-center overflow-clip"
        >
          <div className="p-3 space-y-0.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Paid Left
            </div>
            <div className="text-lg font-bold text-[#1b2a80] tabular-nums">
              {balance.paidRemaining}
              <span className="text-xs font-normal text-slate-400">/{balance.paidQuota}d</span>
            </div>
          </div>

          <div className="p-3 space-y-0.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Sick Left
            </div>
            <div className="text-lg font-bold text-[#0058cc] tabular-nums">
              {balance.sickRemaining}
              <span className="text-xs font-normal text-slate-400">/{balance.sickQuota}d</span>
            </div>
          </div>

          <div className="p-3 space-y-0.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Permissions
            </div>
            <div className="text-lg font-bold text-[#00a6f2] tabular-nums">
              {balance.permissionsUsedThisMonth}
              <span className="text-xs font-normal text-slate-400">
                /{balance.monthlyPermissionLimit}
              </span>
            </div>
          </div>
        </section>
      )}

      {banner && (
        <div
          role="status"
          className="rounded-2xl glass-card border-l-4 border-l-[#0058cc] px-4 py-3 text-xs font-medium text-slate-900"
        >
          {banner.text}
        </div>
      )}

      {/* 2. Collapsible Leave / Half-Day / Permission Composer — Strictly CLOSED by Default */}
      <section className="glass-card rounded-2xl overflow-clip">
        <button
          type="button"
          aria-expanded={formOpen}
          onClick={() => setFormOpen((o) => !o)}
          className="w-full flex items-center justify-between px-4 py-3.5 text-xs font-semibold text-slate-900 hover:bg-white/50 transition-colors"
        >
          <span className="inline-flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-lg brand-btn flex items-center justify-center">
              <Plus className="w-3.5 h-3.5" />
            </span>
            <span>Apply Leave / Half-Day / Permission</span>
          </span>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
              formOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        <div className="collapse-panel" data-open={formOpen}>
          <div className="collapse-inner border-t border-slate-200/50">
            <form method="post" onSubmit={handleSubmit} className="p-4 space-y-3.5">
              {/* 4-Way Request Mode Selector */}
              <fieldset className="space-y-1.5">
                <legend className="text-xs font-semibold text-slate-800">Request Type</legend>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      {
                        id: "PLANNED",
                        label: `Planned (${advanceNoticeDays}+d)`,
                        disabled: requiresShortNoticeMode,
                      },
                      { id: "SICK_EMERGENCY", label: "Sick / Emergency", disabled: false },
                      { id: "HALF_DAY", label: "Half-Day (0.5d)", disabled: false },
                      { id: "PERMISSION", label: "Permission (1h–2h)", disabled: false },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={opt.disabled}
                      onClick={() => selectRequestMode(opt.id)}
                      className={`rounded-xl py-2.5 px-2 text-xs font-semibold transition-all ${
                        leaveType === opt.id
                          ? "brand-btn text-white"
                          : "glass-subtle text-slate-700"
                      } ${opt.disabled ? "opacity-40" : ""}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </fieldset>

              {/* Date Picker(s) */}
              <div className={`grid ${isSingleDay ? "grid-cols-1" : "grid-cols-2"} gap-2.5`}>
                <div className="space-y-1">
                  <label htmlFor="lv-start" className="block text-xs font-semibold text-slate-800">
                    {isSingleDay ? "Date *" : "Start Date *"}
                  </label>
                  <input
                    id="lv-start"
                    type="date"
                    required
                    min={todayStr}
                    value={startDate}
                    onChange={(e) => {
                      const v = e.target.value;
                      setStartDate(v);
                      if (!endDate || endDate < v || isSingleDay) setEndDate(v);
                      if (
                        leaveType === "PLANNED" &&
                        todayStr &&
                        diffDays(todayStr, v) < advanceNoticeDays
                      ) {
                        setLeaveType("SICK_EMERGENCY");
                      }
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-xs tabular-nums focus:border-[#0058cc] focus:outline-none"
                  />
                </div>

                {!isSingleDay && (
                  <div className="space-y-1">
                    <label htmlFor="lv-end" className="block text-xs font-semibold text-slate-800">
                      End Date *
                    </label>
                    <input
                      id="lv-end"
                      type="date"
                      required
                      min={startDate || todayStr}
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-xs tabular-nums focus:border-[#0058cc] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Half-Day Session Selector */}
              {leaveType === "HALF_DAY" && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDurationCategory("HALF_DAY_FIRST")}
                    className={`rounded-xl py-2 px-3 text-xs font-semibold ${
                      durationCategory === "HALF_DAY_FIRST"
                        ? "brand-btn text-white"
                        : "glass-subtle text-slate-700"
                    }`}
                  >
                    First Half (Morning)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDurationCategory("HALF_DAY_SECOND")}
                    className={`rounded-xl py-2 px-3 text-xs font-semibold ${
                      durationCategory === "HALF_DAY_SECOND"
                        ? "brand-btn text-white"
                        : "glass-subtle text-slate-700"
                    }`}
                  >
                    Second Half (Afternoon)
                  </button>
                </div>
              )}

              {/* Short Permission Duration + Slot */}
              {leaveType === "PERMISSION" && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDurationCategory("PERMISSION_1H")}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 px-3 text-xs font-semibold ${
                        durationCategory === "PERMISSION_1H"
                          ? "brand-btn text-white"
                          : "glass-subtle text-slate-700"
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5" />1 Hour Permission
                    </button>
                    <button
                      type="button"
                      onClick={() => setDurationCategory("PERMISSION_2H")}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 px-3 text-xs font-semibold ${
                        durationCategory === "PERMISSION_2H"
                          ? "brand-btn text-white"
                          : "glass-subtle text-slate-700"
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5" />2 Hours Permission
                    </button>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="perm-win" className="block text-xs font-semibold text-slate-800">
                      Preferred Time Slot (Optional)
                    </label>
                    <input
                      id="perm-win"
                      type="text"
                      placeholder="e.g. 02:30 PM - 04:30 PM or Morning 08:30 - 09:30"
                      value={permissionWindow}
                      onChange={(e) => setPermissionWindow(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-xs focus:border-[#0058cc] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {requiresShortNoticeMode && leaveType === "SICK_EMERGENCY" && (
                <div className="flex items-start gap-2 rounded-xl glass-subtle p-2.5 text-[11px] text-slate-700">
                  <AlertCircle className="w-4 h-4 text-[#0058cc] shrink-0 mt-0.5" />
                  <span>
                    Within {advanceNoticeDays} days — Full-day Planned Leave requires prior notice;
                    using <strong className="text-[#1b2a80]">Sick / Emergency</strong>,{" "}
                    <strong>Half-Day</strong>, or <strong>Permission</strong>.
                  </span>
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor="lv-subj" className="block text-xs font-semibold text-slate-800">
                  Subject *
                </label>
                <input
                  id="lv-subj"
                  type="text"
                  required
                  placeholder={
                    leaveType === "PERMISSION"
                      ? "e.g. 2 hours bank visit permission"
                      : leaveType === "HALF_DAY"
                      ? "e.g. Half-day leave for passport appointment"
                      : "e.g. Leave request for personal work"
                  }
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-sm focus:border-[#0058cc] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="lv-body" className="block text-xs font-semibold text-slate-800">
                  Mail Body *
                </label>
                <textarea
                  id="lv-body"
                  rows={4}
                  required
                  placeholder="Write your mail message naturally (sent directly as your email body without any auto-added text)..."
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-xs focus:border-[#0058cc] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl brand-btn font-semibold text-xs py-3 disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                Submit Request
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* 3. Collapsible Upcoming Office Holidays — Closed by Default */}
      <section className="glass-card rounded-2xl overflow-clip">
        <button
          type="button"
          aria-expanded={holidaysOpen}
          onClick={() => setHolidaysOpen((o) => !o)}
          className="w-full flex items-center justify-between px-4 py-3 text-xs font-semibold text-[#1b2a80] hover:bg-white/40 transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-[#0058cc]" />
            <span>Upcoming Office Holidays ({upcomingHolidays.length})</span>
          </span>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
              holidaysOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        <div className="collapse-panel" data-open={holidaysOpen}>
          <div className="collapse-inner border-t border-slate-200/50 divide-y divide-slate-200/50">
            {upcomingHolidays.length === 0 ? (
              <p className="text-xs text-slate-500 p-4">
                No upcoming office holidays published yet.
              </p>
            ) : (
              upcomingHolidays.map((h) => (
                <div
                  key={h.id}
                  className="px-4 py-2.5 flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-900">{h.title}</div>
                    <div className="text-[10px] text-slate-400 uppercase">{h.type}</div>
                  </div>
                  <span className="font-mono font-semibold brand-pill-soft px-2.5 py-1 rounded-lg tabular-nums">
                    {h.date}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* 4. Submitted Requests List */}
      <section className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 px-1">
          Submitted Requests
        </h2>
        {loading ? (
          <div className="flex items-center gap-2 text-xs text-slate-500 py-6 justify-center">
            <Loader2 className="w-4 h-4 animate-spin text-[#0058cc]" />
            Loading history...
          </div>
        ) : leaves.length === 0 ? (
          <div className="glass-card rounded-2xl p-6 text-center text-xs text-slate-500">
            No leave or permission requests yet.
          </div>
        ) : (
          leaves.map((lv) => {
            const isOpen = expandedId === lv.id;
            const dotClass =
              lv.status === "APPROVED"
                ? "bg-[#00a6f2]"
                : lv.status === "REJECTED"
                ? "bg-slate-400"
                : "bg-[#0058cc]";

            const typeLabel =
              lv.leaveType === "PERMISSION"
                ? lv.permissionWindow || `${lv.permissionMinutes}m Permission`
                : lv.leaveType === "HALF_DAY"
                ? `Half-Day (${lv.permissionWindow || "0.5d"})`
                : `${lv.totalDays}d • ${
                    lv.leaveType === "SICK_EMERGENCY" ? "Emergency" : "Planned"
                  }`;

            return (
              <article
                key={lv.id}
                className="glass-card rounded-2xl overflow-clip text-xs"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setExpandedId(isOpen ? null : lv.id)}
                  className="w-full p-4 flex items-start justify-between gap-3 text-left hover:bg-white/40 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 text-sm truncate">
                      {lv.subject}
                    </div>
                    <div className="text-slate-500 mt-0.5 tabular-nums">
                      {lv.startDate}
                      {lv.endDate !== lv.startDate ? ` → ${lv.endDate}` : ""} ({typeLabel})
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg brand-pill-soft text-[11px] font-semibold">
                      <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
                      {lv.status}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                        isOpen ? "rotate-180" : ""
                      }`}
                    />
                  </div>
                </button>

                <div className="collapse-panel" data-open={isOpen}>
                  <div className="collapse-inner px-4 pb-4 space-y-2.5 border-t border-slate-200/50 pt-3">
                    {lv.adminRemarks && (
                      <div className="rounded-xl glass-subtle px-3 py-2 text-slate-800">
                        <strong>Admin Remarks:</strong> {lv.adminRemarks}
                      </div>
                    )}
                    <pre className="whitespace-pre-wrap font-sans text-xs text-slate-600 bg-white/70 rounded-xl p-3 border border-slate-200/60 leading-relaxed">
                      {cleanLetterBody(lv.letterBody)}
                    </pre>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
