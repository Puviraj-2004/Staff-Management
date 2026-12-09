"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  Cake,
  Check,
  Clock,
  Download,
  Home,
  Loader2,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useActionLock } from "@/lib/useActionLock";

interface LiveStaffEntry {
  staff: {
    id: number;
    staffCode: string;
    name: string;
    dob: string | null;
    designation: string;
    department: string;
    mobileNumber: string;
  };
  liveStatus: "ON_BREAK" | "WORKING" | "CHECKED_OUT" | "ON_LEAVE" | "NOT_CHECKED_IN";
  isWfhToday: boolean;
  partialReliefLabel?: string | null;
  isBirthdayToday: boolean;
  netWorkedMinutes: number;
  totalBreakMinutes: number;
  hasBreakAlert: boolean;
  activeBreak: { breakType: string; allowedMinutes: number } | null;
  attendance: {
    mode: "OFFICE" | "WFH";
    checkInTime: string;
    checkOutTime: string | null;
    earlyExitFlag: boolean;
    requiredNetMinutes: number;
  } | null;
}

interface PendingRegularizationItem {
  id: number;
  date: string;
  checkInTime: string;
  requestedCheckoutTime: string | null;
  regularizationReason: string | null;
  staff: { id: number; name: string; staffCode: string; designation: string } | null;
}

interface PendingWfhItem {
  id: number;
  date: string;
  reason: string;
  staff: { id: number; name: string; staffCode: string; designation: string } | null;
}

interface ReportRow {
  id: number;
  date: string;
  mode: "OFFICE" | "WFH";
  checkInTime: string;
  checkInIp: string;
  checkOutTime: string | null;
  requiredNetMinutes: number;
  totalBreakMinutes: number;
  netWorkedMinutes: number;
  lunchMins: number;
  teaMins: number;
  hasBreakAlert: boolean;
  earlyExitFlag: boolean;
  earlyExitReason: string | null;
  dailyWorkSummary: string | null;
  regularizationStatus: "NONE" | "PENDING" | "APPROVED" | "REJECTED";
  staff: { name: string; staffCode: string; designation: string } | null;
}

function fmtMins(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
}

type RosterFilter = "ALL" | "WORKING" | "ON_BREAK" | "ALERTS" | "CHECKED_OUT" | "NOT_IN";

export default function AdminLiveCommandCenterPage() {
  const { runLocked, isLocked } = useActionLock();
  const [todayStr, setTodayStr] = useState("");
  const [companyName, setCompanyName] = useState("Inspire Associates");
  const [shift, setShift] = useState({
    checkInTime: "08:30",
    minCheckoutTime: "16:30",
    requiredNetMinutes: 420,
  });
  const [pendingLeavesCount, setPendingLeavesCount] = useState(0);
  const [pendingRegularizations, setPendingRegularizations] = useState<
    PendingRegularizationItem[]
  >([]);
  const [pendingWfhRequests, setPendingWfhRequests] = useState<PendingWfhItem[]>([]);
  const [regRemarks, setRegRemarks] = useState<Record<number, string>>({});
  const [confirmRejectRegId, setConfirmRejectRegId] = useState<number | null>(null);

  const [liveBoard, setLiveBoard] = useState<LiveStaffEntry[]>([]);
  const [reportRows, setReportRows] = useState<ReportRow[]>([]);
  const [rosterFilter, setRosterFilter] = useState<RosterFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(true);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      const res = await fetch(`/api/admin/overview?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok) {
        setTodayStr(data.todayStr);
        setCompanyName(data.companyName);
        setShift(data.shift);
        setPendingLeavesCount(data.pendingLeavesCount);
        setPendingRegularizations(data.pendingRegularizations || []);
        setPendingWfhRequests(data.pendingWfhRequests || []);
        setLiveBoard(data.liveBoard);
        setReportRows(data.reportRows);
        setDateFrom((prev) => prev || data.todayStr);
        setDateTo((prev) => prev || data.todayStr);
      }
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  async function reviewRegularization(
    attendanceId: number,
    decision: "APPROVED" | "REJECTED"
  ) {
    await runLocked(`REG_${attendanceId}`, async () => {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REVIEW_REGULARIZATION",
          attendanceId,
          decision,
          adminRemarks: regRemarks[attendanceId] || "",
        }),
      });
      if (res.ok) {
        setConfirmRejectRegId(null);
        await loadOverview();
      }
    });
  }

  async function reviewWfhRequest(
    requestId: number,
    decision: "APPROVED" | "REJECTED"
  ) {
    await runLocked(`WFH_${requestId}`, async () => {
      const res = await fetch("/api/wfh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REVIEW_WFH",
          requestId,
          decision,
        }),
      });
      if (res.ok) {
        await loadOverview();
      }
    });
  }

  function exportCsv() {
    const headers = [
      "Date",
      "Staff Code",
      "Name",
      "Mode",
      "Check-In",
      "Check-Out",
      "Lunch (Mins)",
      "Tea (Mins)",
      "Total Break (Mins)",
      "Net Worked (Mins)",
      "Break Alert",
      "Regularized",
      "Early Exit",
      "Early Exit Reason",
      "Daily Work Summary",
    ];

    const lines = reportRows.map((r) =>
      [
        r.date,
        r.staff?.staffCode || "",
        `"${(r.staff?.name || "").replace(/"/g, '""')}"`,
        r.mode,
        new Date(r.checkInTime).toLocaleTimeString("en-IN", { timeStyle: "short" }),
        r.checkOutTime
          ? new Date(r.checkOutTime).toLocaleTimeString("en-IN", { timeStyle: "short" })
          : "Missed",
        r.lunchMins,
        r.teaMins,
        r.totalBreakMinutes,
        r.netWorkedMinutes,
        r.hasBreakAlert ? "YES" : "NO",
        r.regularizationStatus === "APPROVED" ? "YES" : "NO",
        r.earlyExitFlag ? "YES" : "NO",
        `"${(r.earlyExitReason || "").replace(/"/g, '""')}"`,
        `"${(r.dailyWorkSummary || "").replace(/"/g, '""')}"`,
      ].join(",")
    );

    const csv = [headers.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `inspire-attendance-${dateFrom}-to-${dateTo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const totalStaff = liveBoard.length;
  const workingCount = liveBoard.filter((x) => x.liveStatus === "WORKING").length;
  const breakCount = liveBoard.filter((x) => x.liveStatus === "ON_BREAK").length;
  const checkedOutCount = liveBoard.filter((x) => x.liveStatus === "CHECKED_OUT").length;
  const alertCount = liveBoard.filter((x) => x.hasBreakAlert).length;
  const wfhCount = liveBoard.filter((x) => x.isWfhToday).length;
  const notInCount = liveBoard.filter((x) => x.liveStatus === "NOT_CHECKED_IN").length;
  const birthdaysToday = liveBoard.filter((x) => x.isBirthdayToday);

  const checkedInEntries = liveBoard.filter((x) => Boolean(x.attendance));
  const avgNetWorkedMins =
    checkedInEntries.length > 0
      ? Math.round(
          checkedInEntries.reduce((acc, x) => acc + x.netWorkedMinutes, 0) /
            checkedInEntries.length
        )
      : 0;

  const filteredRoster = useMemo(() => {
    return liveBoard.filter((item) => {
      if (rosterFilter === "WORKING" && item.liveStatus !== "WORKING") return false;
      if (rosterFilter === "ON_BREAK" && item.liveStatus !== "ON_BREAK") return false;
      if (rosterFilter === "CHECKED_OUT" && item.liveStatus !== "CHECKED_OUT") return false;
      if (rosterFilter === "ALERTS" && !item.hasBreakAlert) return false;
      if (rosterFilter === "NOT_IN" && item.liveStatus !== "NOT_CHECKED_IN") return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          item.staff.name.toLowerCase().includes(q) ||
          item.staff.staffCode.toLowerCase().includes(q) ||
          item.staff.department.toLowerCase().includes(q) ||
          item.staff.designation.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [liveBoard, rosterFilter, searchQuery]);

  const pct = (count: number) =>
    totalStaff > 0 ? Math.round((count / totalStaff) * 100) : 0;

  return (
    <div className="space-y-7">
      {/* 1. Executive Header */}
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <span className="font-mono tabular-nums text-[#0058cc] font-semibold">
              {todayStr || "—"}
            </span>
            <span>•</span>
            <span>
              Shift <strong className="text-slate-800 tabular-nums">{shift.checkInTime}</strong> –{" "}
              <strong className="text-slate-800 tabular-nums">{shift.minCheckoutTime}</strong>
            </span>
            <span>•</span>
            <span>
              Target{" "}
              <strong className="text-[#1b2a80] tabular-nums">
                {fmtMins(shift.requiredNetMinutes)}
              </strong>
            </span>
          </div>
          <h1 className="text-2xl font-bold text-[#1b2a80] tracking-tight">
            {companyName}
          </h1>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {pendingLeavesCount > 0 && (
            <Link
              href="/admin/leaves"
              prefetch={false}
              className="inline-flex items-center gap-2 rounded-xl brand-pill-soft px-3.5 py-2 text-xs font-semibold hover:opacity-90 transition-opacity"
            >
              <span className="w-2 h-2 rounded-full bg-[#00a6f2]" aria-hidden="true" />
              <span className="tabular-nums">
                {pendingLeavesCount} Pending Leave{pendingLeavesCount > 1 ? "s" : ""}
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[#0058cc]" />
            </Link>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={loadOverview}
            className="inline-flex items-center gap-1.5 rounded-xl glass-card px-3.5 py-2 text-xs font-semibold text-[#1b2a80] hover:bg-white/90 disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#0058cc] ${loading ? "animate-spin" : ""}`} />
            Sync
          </button>
        </div>
      </header>

      {/* Brand Glass Birthday Notice */}
      {birthdaysToday.length > 0 && (
        <div className="rounded-2xl glass-card px-4 py-3 flex items-center justify-between gap-3 text-xs text-slate-700">
          <div className="flex items-center gap-2.5">
            <Cake className="w-4 h-4 text-[#00a6f2] shrink-0" />
            <span>
              <strong className="text-[#1b2a80]">Team Birthday Today:</strong>{" "}
              {birthdaysToday.map((b) => `${b.staff.name} (${b.staff.staffCode})`).join(", ")}
            </span>
          </div>
        </div>
      )}

      {/* 2. Unified 3-Color Frosted Glass KPI Ledger */}
      <section
        aria-label="Key workforce metrics"
        className="glass-card rounded-2xl grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/70 overflow-clip"
      >
        <div className="p-5 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <span>Active Desk</span>
            <span className="w-2 h-2 rounded-full bg-[#00a6f2]" aria-hidden="true" />
          </div>
          <div className="text-3xl font-bold text-[#1b2a80] tabular-nums">{workingCount}</div>
          <div className="text-xs text-slate-500 tabular-nums">
            {pct(workingCount)}% of {totalStaff} active staff
          </div>
        </div>

        <div className="p-5 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <span>On Break</span>
            <span className="w-2 h-2 rounded-full bg-[#0058cc]" aria-hidden="true" />
          </div>
          <div className="text-3xl font-bold text-slate-900 tabular-nums">{breakCount}</div>
          <div className="text-xs text-slate-500">Separate Lunch / Tea</div>
        </div>

        <div className="p-5 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <span>Break Alerts</span>
            <span
              className={`w-2 h-2 rounded-full ${
                alertCount > 0 ? "bg-[#1b2a80]" : "bg-slate-300"
              }`}
              aria-hidden="true"
            />
          </div>
          <div className="text-3xl font-bold text-slate-900 tabular-nums">{alertCount}</div>
          <div className="text-xs text-slate-500">Exceeded limit today</div>
        </div>

        <div className="p-5 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <span>Remote / WFH</span>
            <span className="w-2 h-2 rounded-full bg-[#0058cc]/60" aria-hidden="true" />
          </div>
          <div className="text-3xl font-bold text-slate-900 tabular-nums">{wfhCount}</div>
          <div className="text-xs text-slate-500">Authorized today</div>
        </div>

        <div className="p-5 space-y-2 col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <span>Not Checked In</span>
            <span className="w-2 h-2 rounded-full bg-slate-300" aria-hidden="true" />
          </div>
          <div className="text-3xl font-bold text-slate-900 tabular-nums">{notInCount}</div>
          <div className="text-xs text-slate-500 tabular-nums">
            {checkedOutCount} completed shift
          </div>
        </div>
      </section>

      {/* 3. Workforce Distribution & Net Output Bar */}
      <section className="glass-card rounded-2xl p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
          <div className="font-semibold text-[#1b2a80]">
            Daily Workforce Distribution
          </div>
          <div className="text-slate-500 tabular-nums">
            Avg Net Output Today:{" "}
            <strong className="text-[#1b2a80] font-bold">{fmtMins(avgNetWorkedMins)}</strong>{" "}
            / {fmtMins(shift.requiredNetMinutes)}
          </div>
        </div>

        {/* Strict 3-Color Brand Segmented Progress Bar */}
        <div className="h-2.5 w-full rounded-full bg-slate-200/70 flex overflow-clip">
          {workingCount > 0 && (
            <div
              style={{ width: `${(workingCount / Math.max(1, totalStaff)) * 100}%` }}
              className="bg-[#1b2a80] transition-all"
              title={`Working: ${workingCount}`}
            />
          )}
          {checkedOutCount > 0 && (
            <div
              style={{ width: `${(checkedOutCount / Math.max(1, totalStaff)) * 100}%` }}
              className="bg-[#0058cc] transition-all"
              title={`Completed: ${checkedOutCount}`}
            />
          )}
          {breakCount > 0 && (
            <div
              style={{ width: `${(breakCount / Math.max(1, totalStaff)) * 100}%` }}
              className="bg-[#00a6f2] transition-all"
              title={`On Break: ${breakCount}`}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-xs bg-[#1b2a80]" aria-hidden="true" />
            Working ({workingCount})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-xs bg-[#0058cc]" aria-hidden="true" />
            Completed ({checkedOutCount})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-xs bg-[#00a6f2]" aria-hidden="true" />
            On Break ({breakCount})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-xs bg-slate-300" aria-hidden="true" />
            Pending Arrival ({notInCount})
          </span>
        </div>
      </section>

      {/* 4A. Staff WFH Requests -> 1-Click Approval */}
      {pendingWfhRequests.length > 0 && (
        <section className="glass-card rounded-2xl border-l-4 border-l-[#00a6f2] p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-[#1b2a80]">
              <Home className="w-4 h-4 text-[#0058cc]" />
              <span>Work From Home Requests ({pendingWfhRequests.length})</span>
            </div>
            <span className="brand-pill-soft px-2.5 py-0.5 rounded-full text-[11px] font-semibold">
              1-Click Unlock
            </span>
          </div>

          <div className="divide-y divide-slate-200/60">
            {pendingWfhRequests.map((wfh) => (
              <div
                key={wfh.id}
                className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="font-bold text-slate-900 text-sm">
                    {wfh.staff?.name}{" "}
                    <span className="font-mono text-xs font-normal text-slate-500">
                      ({wfh.staff?.staffCode})
                    </span>{" "}
                    • <span className="text-[#0058cc] font-mono">{wfh.date}</span>
                  </div>
                  <p className="text-slate-600">Reason: {wfh.reason}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isLocked(`WFH_${wfh.id}`)}
                    onClick={() => reviewWfhRequest(wfh.id, "APPROVED")}
                    className="brand-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Approve WFH
                  </button>
                  <button
                    type="button"
                    disabled={isLocked(`WFH_${wfh.id}`)}
                    onClick={() => reviewWfhRequest(wfh.id, "REJECTED")}
                    className="inline-flex items-center gap-1.5 rounded-xl glass-subtle text-slate-700 px-3.5 py-1.5 text-xs font-semibold hover:bg-white/90 disabled:opacity-50"
                  >
                    <X className="w-3.5 h-3.5" />
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4B. Missed Check-Out Regularization Desk */}
      {pendingRegularizations.length > 0 && (
        <section className="glass-card rounded-2xl border-l-4 border-l-[#0058cc] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-[#1b2a80]">
              <Clock className="w-4 h-4 text-[#0058cc]" />
              <span>Missed Check-Out Approvals ({pendingRegularizations.length})</span>
            </div>
            <span className="brand-pill-soft px-2.5 py-0.5 rounded-full text-[11px] font-semibold">
              Action Required
            </span>
          </div>

          <div className="divide-y divide-slate-200/60">
            {pendingRegularizations.map((req) => (
              <div key={req.id} className="py-3.5 first:pt-0 last:pb-0 space-y-3 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                  <div className="font-bold text-slate-900 text-sm">
                    {req.staff?.name}{" "}
                    <span className="font-mono text-xs font-normal text-slate-500">
                      ({req.staff?.staffCode})
                    </span>
                  </div>
                  <div className="text-slate-600 tabular-nums">
                    Date: <strong className="text-slate-900">{req.date}</strong> • In:{" "}
                    {new Date(req.checkInTime).toLocaleTimeString("en-IN", {
                      timeStyle: "short",
                    })}{" "}
                    → Requested Out:{" "}
                    <strong className="text-[#1b2a80]">{req.requestedCheckoutTime}</strong>
                  </div>
                </div>

                <p className="text-slate-600 glass-subtle rounded-xl px-3 py-2">
                  <span className="font-semibold text-[#1b2a80]">Note:</span>{" "}
                  {req.regularizationReason}
                </p>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    aria-label="Admin remarks"
                    type="text"
                    placeholder="Optional review note..."
                    value={regRemarks[req.id] ?? ""}
                    onChange={(e) =>
                      setRegRemarks({ ...regRemarks, [req.id]: e.target.value })
                    }
                    className="rounded-xl border border-slate-200/90 bg-white/85 px-3 py-1.5 text-xs flex-1 focus:border-[#0058cc] focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={isLocked(`REG_${req.id}`)}
                      onClick={() => reviewRegularization(req.id, "APPROVED")}
                      className="brand-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={isLocked(`REG_${req.id}`)}
                      onClick={() => setConfirmRejectRegId(req.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl glass-subtle text-slate-700 px-3.5 py-1.5 text-xs font-semibold hover:bg-white/90 disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" />
                      Decline
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 5. Live Staff Roster with Segmented Filter & Search */}
      <section className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-[#1b2a80] uppercase tracking-wider">
            Live Workforce Roster
          </h2>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            {/* Segmented Filter */}
            <div className="inline-flex rounded-xl glass-card p-1 overflow-x-auto">
              {(
                [
                  { id: "ALL", label: "All" },
                  { id: "WORKING", label: "Active" },
                  { id: "ON_BREAK", label: "Break" },
                  { id: "ALERTS", label: "Alerts" },
                  { id: "CHECKED_OUT", label: "Done" },
                  { id: "NOT_IN", label: "Absent" },
                ] as { id: RosterFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRosterFilter(tab.id)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                    rosterFilter === tab.id
                      ? "brand-btn text-white"
                      : "text-slate-600 hover:text-[#1b2a80]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Instant Search */}
            <search className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                aria-label="Search staff roster"
                type="search"
                placeholder="Search staff..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full sm:w-48 rounded-xl glass-card pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0058cc] focus:outline-none"
              />
            </search>
          </div>
        </div>

        {loading && liveBoard.length === 0 ? (
          <div className="flex items-center gap-2 text-xs text-slate-500 py-8">
            <Loader2 className="w-4 h-4 animate-spin text-[#0058cc]" />
            Loading live roster...
          </div>
        ) : filteredRoster.length === 0 ? (
          <div className="glass-card rounded-2xl p-8 text-center text-xs text-slate-500">
            No staff members match the current filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {filteredRoster.map((item) => {
              const reqMins =
                item.attendance?.requiredNetMinutes || shift.requiredNetMinutes || 420;
              const progress = Math.min(
                100,
                Math.round((item.netWorkedMinutes / reqMins) * 100)
              );

              const isOnline =
                item.liveStatus === "WORKING" || item.liveStatus === "ON_BREAK";

              const dotColor =
                item.liveStatus === "WORKING"
                  ? "bg-[#00a6f2]"
                  : item.liveStatus === "ON_BREAK"
                  ? "bg-[#0058cc]"
                  : item.liveStatus === "CHECKED_OUT"
                  ? "bg-[#1b2a80]"
                  : "bg-slate-300";

              const statusText =
                item.liveStatus === "WORKING"
                  ? "Working"
                  : item.liveStatus === "ON_BREAK"
                  ? `${item.activeBreak?.breakType || "Break"}`
                  : item.liveStatus === "CHECKED_OUT"
                  ? "Completed"
                  : item.liveStatus === "ON_LEAVE"
                  ? "On Leave"
                  : "Not Checked In";

              return (
                <article
                  key={item.staff.id}
                  className="glass-card rounded-2xl p-4 space-y-3.5 transition-transform hover:-translate-y-0.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${
                          isOnline
                            ? "bg-[#1b2a80] text-white"
                            : "bg-slate-200/70 text-slate-600"
                        }`}
                      >
                        {getInitials(item.staff.name)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h3 className="font-bold text-sm text-slate-900 truncate">
                            {item.staff.name}
                          </h3>
                          <span className="text-[11px] font-mono text-slate-400 shrink-0">
                            {item.staff.staffCode}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 truncate">
                          {item.staff.designation}
                        </p>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1.5 rounded-lg glass-subtle px-2.5 py-1 text-[11px] font-semibold text-[#1b2a80] shrink-0">
                      <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} aria-hidden="true" />
                      <span>{statusText}</span>
                    </span>
                  </div>

                  {item.attendance ? (
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="text-slate-500">Net Output</span>
                        <span className="font-semibold text-[#1b2a80]">
                          {fmtMins(item.netWorkedMinutes)}{" "}
                          <span className="text-slate-400 font-normal">/ {fmtMins(reqMins)}</span>
                        </span>
                      </div>

                      <div className="h-1.5 w-full rounded-full bg-slate-200/70 overflow-clip">
                        <div
                          style={{ width: `${progress}%` }}
                          className="h-full bg-linear-to-r from-[#1b2a80] via-[#0058cc] to-[#00a6f2] rounded-full transition-all"
                        />
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5 tabular-nums">
                        <span>
                          In{" "}
                          {new Date(item.attendance.checkInTime).toLocaleTimeString("en-IN", {
                            timeStyle: "short",
                          })}
                        </span>

                        <span className="inline-flex items-center gap-1">
                          {item.hasBreakAlert && (
                            <AlertCircle
                              className="w-3 h-3 text-[#1b2a80]"
                              aria-label="Break limit exceeded"
                            />
                          )}
                          Breaks: {item.totalBreakMinutes}m
                        </span>

                        <span className="font-mono text-[10px] font-semibold uppercase text-[#0058cc]">
                          {item.attendance.mode}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between text-xs text-slate-400">
                      <span>
                        {item.partialReliefLabel
                          ? `Approved: ${item.partialReliefLabel}`
                          : "Awaiting check-in"}
                      </span>
                      {item.isWfhToday && (
                        <span className="font-mono text-[10px] uppercase brand-pill-soft px-2 py-0.5 rounded-md font-semibold">
                          WFH Ready
                        </span>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 6. Precision Attendance & Separate Break Ledger Table */}
      <section className="space-y-3.5 pt-2">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#1b2a80] uppercase tracking-wider">
              Attendance &amp; Break Ledger
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Separate Lunch &amp; Tea durations, net hours, and audit flags.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label
                htmlFor="rep-from"
                className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1"
              >
                From
              </label>
              <input
                id="rep-from"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="rounded-xl glass-card px-2.5 py-1.5 text-xs text-slate-900 tabular-nums focus:border-[#0058cc] focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="rep-to"
                className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1"
              >
                To
              </label>
              <input
                id="rep-to"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="rounded-xl glass-card px-2.5 py-1.5 text-xs text-slate-900 tabular-nums focus:border-[#0058cc] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={exportCsv}
              disabled={reportRows.length === 0}
              className="brand-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-label="Attendance and break ledger table"
          className="table-region glass-card rounded-2xl"
        >
          {reportRows.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No attendance records found for the selected period.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-white/85 backdrop-blur-md border-b border-slate-200/80 text-slate-500 text-[11px] uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4 font-bold">Date</th>
                  <th className="py-3 px-4 font-bold">Associate</th>
                  <th className="py-3 px-4 font-bold">Mode</th>
                  <th className="py-3 px-4 font-bold">Shift Window</th>
                  <th className="py-3 px-4 font-bold">Lunch</th>
                  <th className="py-3 px-4 font-bold">Tea</th>
                  <th className="py-3 px-4 font-bold">Net Worked</th>
                  <th className="py-3 px-4 font-bold">Notes &amp; Flags</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60">
                {reportRows.map((row) => (
                  <tr key={row.id} className="hover:bg-white/60 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-slate-600 tabular-nums">
                      {row.date}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-bold text-slate-900">{row.staff?.name}</div>
                      <div className="text-[11px] font-mono text-slate-400">
                        {row.staff?.staffCode}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-mono text-[10px] font-semibold uppercase px-2 py-0.5 rounded-md brand-pill-soft">
                        {row.mode}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-slate-700 tabular-nums">
                      {new Date(row.checkInTime).toLocaleTimeString("en-IN", {
                        timeStyle: "short",
                      })}{" "}
                      <span className="text-slate-400">→</span>{" "}
                      {row.checkOutTime
                        ? new Date(row.checkOutTime).toLocaleTimeString("en-IN", {
                            timeStyle: "short",
                          })
                        : row.date === todayStr
                        ? "Active"
                        : "Missed"}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-slate-700 tabular-nums">
                      {row.lunchMins}m
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-slate-700 tabular-nums">
                      {row.teaMins}m
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-bold text-[#1b2a80] tabular-nums">
                      {fmtMins(row.netWorkedMinutes)}{" "}
                      <span className="font-normal text-slate-400">
                        / {fmtMins(row.requiredNetMinutes)}
                      </span>
                    </td>
                    <td className="py-3 px-4 min-w-56">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {row.regularizationStatus === "APPROVED" && (
                          <span className="px-2 py-0.5 rounded-md brand-pill-soft font-semibold text-[10px]">
                            Regularized
                          </span>
                        )}
                        {row.hasBreakAlert && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md glass-subtle text-[#1b2a80] font-semibold text-[10px]">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#0058cc]" aria-hidden="true" />
                            Break Overrun
                          </span>
                        )}
                        {row.earlyExitFlag && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md glass-subtle text-[#1b2a80] font-semibold text-[10px]">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#1b2a80]" aria-hidden="true" />
                            Early Exit: {row.earlyExitReason}
                          </span>
                        )}
                      </div>
                      {row.dailyWorkSummary && (
                        <div className="text-slate-500 mt-1 line-clamp-2">
                          {row.dailyWorkSummary}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <ConfirmDialog
        open={confirmRejectRegId !== null}
        title="Decline Missed Check-Out Request?"
        description="Are you sure you want to decline this regularization request? The associate will be prompted to resubmit accurate check-out details."
        confirmLabel="Decline Request"
        onConfirm={async () => {
          if (confirmRejectRegId) {
            await reviewRegularization(confirmRejectRegId, "REJECTED");
          }
        }}
        onCancel={() => setConfirmRejectRegId(null)}
      />
    </div>
  );
}
