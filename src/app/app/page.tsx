"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Clock,
  Coffee,
  FileText,
  Home,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Play,
  Square,
  Utensils,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { useActionLock } from "@/lib/useActionLock";
import { closeDialogAnimated } from "@/lib/dialogAnimation";

interface BreakRule {
  code: string;
  label: string;
  allowedMinutes: number;
}

interface BreakLogItem {
  id: number;
  breakType: string;
  allowedMinutes: number;
  startTime: string;
  endTime: string | null;
  actualMinutes: number;
  varianceMinutes: number;
  exceededAlert: boolean;
}

interface AttendanceRecord {
  id: number;
  date: string;
  mode: "OFFICE" | "WFH";
  checkInTime: string;
  checkOutTime: string | null;
  requiredNetMinutes: number;
  minCheckoutTime: string;
  totalBreakMinutes: number;
  netWorkedMinutes: number;
  hasBreakAlert: boolean;
  earlyExitFlag: boolean;
  dailyWorkSummary: string | null;
  regularizationStatus: "NONE" | "PENDING" | "APPROVED" | "REJECTED";
  requestedCheckoutTime: string | null;
  regularizationReason: string | null;
  regularizationAdminRemarks: string | null;
}

interface AttendancePayload {
  todayStr: string;
  clientIp: string;
  ipAllowed: boolean;
  matchedWifiLabel: string | null;
  enforceWifiIp: boolean;
  isWfhToday: boolean;
  upcomingWfhRequests?: {
    id: number;
    date: string;
    reason: string;
    status: "PENDING" | "APPROVED" | "REJECTED";
    adminRemarks: string | null;
  }[];
  todayReliefs?: {
    id: number;
    leaveType: string;
    durationCategory: string;
    permissionMinutes: number;
    permissionWindow: string | null;
  }[];
  todayHoliday?: { id: number; date: string; title: string; type: string } | null;
  shiftConfig: {
    checkInTime: string;
    minCheckoutTime: string;
    requiredNetMinutes: number;
    graceLateMinutes: number;
  };
  breakRules: BreakRule[];
  todayRecord: AttendanceRecord | null;
  todayBreaks: BreakLogItem[];
  eligibility: {
    elapsedMinutes: number;
    netWorkedMinutes: number;
    remainingNetWorkMinutes: number;
    remainingUntilMinClockMinutes: number;
    earliestUnlock12h: string;
    netWorkMet: boolean;
    minClockMet: boolean;
    canRegularCheckout: boolean;
  } | null;
  hasTodayWorkUpdate: boolean;
  missedCheckouts: AttendanceRecord[];
  recentHistory: AttendanceRecord[];
}

function fmtMins(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
}

function fmt12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr) || 0;
  const m = Number(mStr) || 0;
  const p = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${p}`;
}

export default function StaffPunchHomePage() {
  const { runLocked, isLocked, anyLocked } = useActionLock();
  const [data, setData] = useState<AttendancePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [workSummary, setWorkSummary] = useState("");
  const [earlyReason, setEarlyReason] = useState("");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [wfhOpen, setWfhOpen] = useState(false);
  const [wfhDate, setWfhDate] = useState("");
  const [wfhReason, setWfhReason] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [, setTick] = useState(0);

  const regDialogRef = useRef<HTMLDialogElement>(null);
  const earlyDialogRef = useRef<HTMLDialogElement>(null);
  const [selectedMissed, setSelectedMissed] = useState<AttendanceRecord | null>(null);
  const [reqCheckoutTime, setReqCheckoutTime] = useState("16:30");
  const [regReason, setRegReason] = useState("");

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/attendance", { cache: "no-store" });
      const json = (await res.json()) as AttendancePayload;
      if (res.ok) {
        setData(json);
        setWorkSummary((prev) => prev || json.todayRecord?.dailyWorkSummary || "");
        setWfhDate((prev) => prev || json.todayStr);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    const uiTick = setInterval(() => setTick((t) => t + 1), 15000);
    return () => {
      clearInterval(uiTick);
    };
  }, [fetchStatus]);

  async function runAction(payload: Record<string, unknown>, lockKey: string) {
    await runLocked(lockKey, async () => {
      setFeedback(null);
      try {
        const res = await fetch("/api/attendance", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (!res.ok) {
          setFeedback({ type: "err", text: json.error || "Action failed" });
        } else {
          if (lockKey === "EARLY_EXIT") {
            await closeDialogAnimated(earlyDialogRef.current);
            setEarlyReason("");
          }
          if (lockKey === "REGULARIZE") {
            await closeDialogAnimated(regDialogRef.current);
            setRegReason("");
            setFeedback({
              type: "ok",
              text: "Forgot Check-Out Request submitted to Admin!",
            });
          }
          if (lockKey === "SAVE_SUMMARY") {
            setFeedback({ type: "ok", text: "Today's work note saved." });
          }
          await fetchStatus();
        }
      } catch {
        setFeedback({ type: "err", text: "Network connection issue. Please try again." });
      }
    });
  }

  async function submitWfhRequest(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await runLocked("REQ_WFH", async () => {
      setFeedback(null);
      const res = await fetch("/api/wfh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REQUEST_WFH",
          date: wfhDate || data?.todayStr,
          reason: wfhReason,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Could not submit WFH request." });
        return;
      }
      setWfhReason("");
      setWfhOpen(false);
      setFeedback({
        type: "ok",
        text: "WFH request sent! Once Admin clicks Approve, WFH Check-In unlocks immediately.",
      });
      await fetchStatus();
    });
  }

  if (loading || !data) {
    return (
      <div className="flex items-center justify-center py-20 text-xs text-slate-500 gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-[#0058cc]" />
        Loading workspace...
      </div>
    );
  }

  const att = data.todayRecord;
  const activeBreak = data.todayBreaks.find((b) => !b.endTime) ?? null;

  const nowMs = Date.now();
  const activeBreakLiveMins = activeBreak
    ? Math.max(0, Math.floor((nowMs - new Date(activeBreak.startTime).getTime()) / 60000))
    : 0;
  const completedBreakMins = data.todayBreaks
    .filter((b) => Boolean(b.endTime))
    .reduce((acc, b) => acc + b.actualMinutes, 0);
  const totalBreakLiveMins = completedBreakMins + activeBreakLiveMins;

  const liveNetWorkedMins = att
    ? att.checkOutTime
      ? att.netWorkedMinutes
      : Math.max(
          0,
          Math.floor((nowMs - new Date(att.checkInTime).getTime()) / 60000) - totalBreakLiveMins
        )
    : 0;

  const requiredNetMins = att?.requiredNetMinutes ?? data.shiftConfig.requiredNetMinutes;
  const minCheckoutStr = att?.minCheckoutTime ?? data.shiftConfig.minCheckoutTime;
  const progressPct = Math.min(100, Math.round((liveNetWorkedMins / requiredNetMins) * 100));

  const circleRadius = 76;
  const circumference = 2 * Math.PI * circleRadius;
  const strokeDashoffset = circumference - (progressPct / 100) * circumference;

  const wfhWorkReady = data.hasTodayWorkUpdate || Boolean(workSummary.trim());

  return (
    <div className="space-y-4">
      {/* 1. Frosted Glass Network / Mode Status Pill (Strictly 3 Brand Colors) */}
      <div className="flex items-center justify-between gap-2 rounded-2xl glass-card px-4 py-3 text-xs">
        <div className="flex items-center gap-2 font-semibold text-slate-900">
          {data.isWfhToday ? (
            <>
              <span className="w-2 h-2 rounded-full bg-[#0058cc]" aria-hidden="true" />
              <Home className="w-3.5 h-3.5 text-[#0058cc]" />
              <span>Remote / WFH Active</span>
            </>
          ) : data.ipAllowed ? (
            <>
              <span className="w-2 h-2 rounded-full bg-[#00a6f2]" aria-hidden="true" />
              <Wifi className="w-3.5 h-3.5 text-[#0058cc]" />
              <span>
                Office Wi-Fi{" "}
                {data.matchedWifiLabel ? `(${data.matchedWifiLabel})` : "Verified"}
              </span>
            </>
          ) : (
            <>
              <span className="w-2 h-2 rounded-full bg-slate-400" aria-hidden="true" />
              <WifiOff className="w-3.5 h-3.5 text-slate-500" />
              <span className="text-slate-600">Outside Office Wi-Fi</span>
            </>
          )}
        </div>
        <span className="font-mono text-[11px] text-slate-400 tabular-nums">{data.clientIp}</span>
      </div>

      {/* Holiday or Approved Permission / Half-Day Banner */}
      {data.todayHoliday && (
        <div className="rounded-2xl brand-pill-soft px-4 py-2.5 text-xs font-semibold flex items-center justify-between">
          <span>Official Holiday Today: {data.todayHoliday.title}</span>
          <span className="text-[10px] uppercase">{data.todayHoliday.type}</span>
        </div>
      )}

      {data.todayReliefs && data.todayReliefs.length > 0 && (
        <div className="rounded-2xl brand-pill-soft px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2">
          <span>
            Approved Today:{" "}
            {data.todayReliefs
              .map((r) => r.permissionWindow || `${r.permissionMinutes}m Relief`)
              .join(", ")}
          </span>
          <span className="font-mono tabular-nums">Target {fmtMins(requiredNetMins)}</span>
        </div>
      )}

      {/* Missed Check-Out Regularization Prompt */}
      {data.missedCheckouts && data.missedCheckouts.length > 0 && (
        <section className="space-y-2.5">
          {data.missedCheckouts.map((missed) => (
            <div
              key={missed.id}
              className="rounded-2xl glass-card border-l-4 border-l-[#1b2a80] p-4 space-y-2.5 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-sm text-[#1b2a80]">
                  <Clock className="w-4 h-4 text-[#0058cc] shrink-0" />
                  <span>Missed Check-Out ({missed.date})</span>
                </div>
                <span className="px-2 py-0.5 rounded-lg text-[10px] font-semibold brand-pill-soft">
                  {missed.regularizationStatus === "PENDING"
                    ? "Pending Review"
                    : missed.regularizationStatus === "REJECTED"
                    ? "Resubmit"
                    : "Action Needed"}
                </span>
              </div>

              <p className="text-slate-600 tabular-nums">
                Checked in at{" "}
                <strong className="text-slate-900">
                  {new Date(missed.checkInTime).toLocaleTimeString("en-IN", {
                    timeStyle: "short",
                  })}
                </strong>{" "}
                without check-out.
                {missed.regularizationAdminRemarks && (
                  <span className="block mt-1 text-[#1b2a80] font-medium">
                    Note: {missed.regularizationAdminRemarks}
                  </span>
                )}
              </p>

              {missed.regularizationStatus === "PENDING" ? (
                <p className="text-[11px] font-medium text-slate-500 tabular-nums">
                  Requested Check-Out: {fmt12h(missed.requestedCheckoutTime || "16:30")} — Under
                  Admin review.
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMissed(missed);
                    setReqCheckoutTime(missed.minCheckoutTime || "16:30");
                    setRegReason("");
                    regDialogRef.current?.removeAttribute("data-closing");
                    regDialogRef.current?.showModal();
                  }}
                  className="rounded-xl brand-btn font-semibold px-3.5 py-2 text-xs"
                >
                  Request Check-Out Regularization
                </button>
              )}
            </div>
          ))}
        </section>
      )}

      {feedback && (
        <div
          role="alert"
          aria-live="polite"
          className="rounded-2xl glass-card border-l-4 border-l-[#0058cc] px-4 py-3 text-xs font-medium text-slate-900 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 text-[#0058cc] shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* 2. Apple Lock-Pad Frosted Glass Net Work Ring Card */}
      <section className="glass-card rounded-[28px] p-5 sm:p-6 text-center space-y-5">
        <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 tabular-nums">
          <span>{data.todayStr}</span>
          <span>
            {fmt12h(data.shiftConfig.checkInTime)} – {fmt12h(minCheckoutStr)}
          </span>
        </div>

        {/* Brand Gradient Circular SVG Ring */}
        <div className="relative w-48 h-48 mx-auto flex items-center justify-center">
          <svg className="w-full h-full -rotate-90" viewBox="0 0 180 180" aria-hidden="true">
            <defs>
              <linearGradient id="inspireRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#1b2a80" />
                <stop offset="55%" stopColor="#0058cc" />
                <stop offset="100%" stopColor="#00a6f2" />
              </linearGradient>
            </defs>
            <circle
              cx="90"
              cy="90"
              r={circleRadius}
              stroke="rgba(148, 163, 184, 0.22)"
              strokeWidth="11"
              fill="none"
            />
            <circle
              cx="90"
              cy="90"
              r={circleRadius}
              stroke="url(#inspireRingGrad)"
              strokeWidth="11"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              fill="none"
              className="transition-[stroke-dashoffset] duration-700 ease-out"
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center px-4">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-[#0058cc]">
              {activeBreak ? `On ${activeBreak.breakType}` : "Net Output"}
            </span>
            <span className="text-2xl font-bold text-slate-900 mt-0.5 tabular-nums tracking-tight">
              {fmtMins(liveNetWorkedMins)}
            </span>
            <span className="text-[11px] text-slate-500 tabular-nums">
              Target {fmtMins(requiredNetMins)}
            </span>
          </div>
        </div>

        {!att ? (
          <div className="space-y-3.5">
            <p className="text-xs text-slate-500 tabular-nums">
              Mandatory Work: <strong className="text-slate-900">{fmtMins(requiredNetMins)}</strong>{" "}
              • Min Checkout: <strong className="text-slate-900">{fmt12h(minCheckoutStr)}</strong>
            </p>
            <button
              type="button"
              disabled={anyLocked}
              onClick={() => runAction({ action: "CHECK_IN" }, "CHECK_IN")}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl brand-btn font-semibold text-sm py-3.5 px-6 disabled:opacity-50"
            >
              {isLocked("CHECK_IN") ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LogIn className="w-4 h-4" />
              )}
              Check In {data.isWfhToday ? "(WFH)" : ""}
            </button>
          </div>
        ) : att.checkOutTime ? (
          <div className="rounded-2xl glass-subtle p-4 space-y-1">
            <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1b2a80]">
              <Check className="w-4 h-4 text-[#00a6f2]" />
              Shift Completed
            </div>
            <p className="text-xs text-slate-500 tabular-nums">
              In{" "}
              {new Date(att.checkInTime).toLocaleTimeString("en-IN", { timeStyle: "short" })} • Out{" "}
              {new Date(att.checkOutTime).toLocaleTimeString("en-IN", { timeStyle: "short" })} •
              Breaks {fmtMins(att.totalBreakMinutes)}
            </p>
          </div>
        ) : (
          <div className="space-y-3.5 text-left">
            <div className="grid grid-cols-2 divide-x divide-slate-200/70 text-xs glass-subtle rounded-2xl p-3 tabular-nums">
              <div className="pr-3">
                <span className="text-slate-500 block text-[11px]">Checked In</span>
                <strong className="text-slate-900 text-sm font-semibold">
                  {new Date(att.checkInTime).toLocaleTimeString("en-IN", { timeStyle: "short" })}
                </strong>
              </div>
              <div className="pl-3">
                <span className="text-slate-500 block text-[11px]">Earliest Unlock</span>
                <strong className="text-[#0058cc] text-sm font-semibold">
                  {data.eligibility?.earliestUnlock12h || fmt12h(minCheckoutStr)}
                </strong>
              </div>
            </div>

            {/* Smooth Animated Collapsible Daily Work Note (Closed by default) */}
            <div className="rounded-2xl glass-subtle overflow-clip">
              <button
                type="button"
                aria-expanded={noteOpen}
                onClick={() => setNoteOpen((o) => !o)}
                className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-slate-800"
              >
                <span className="inline-flex items-center gap-2">
                  <FileText className="w-3.5 h-3.5 text-[#0058cc]" />
                  <span>
                    Daily Work Summary{" "}
                    {att.mode === "WFH" && <span className="text-[#0058cc]">(Required)</span>}
                  </span>
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                    noteOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              <div className="collapse-panel" data-open={noteOpen}>
                <div className="collapse-inner px-3.5 pb-3.5 space-y-2">
                  <textarea
                    id="daily-work-summary"
                    aria-label="Daily work summary"
                    rows={2}
                    placeholder="Summarize your key deliverables today..."
                    value={workSummary}
                    onChange={(e) => setWorkSummary(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-xs text-slate-900 focus:border-[#0058cc] focus:outline-none"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={anyLocked}
                      onClick={() =>
                        runAction(
                          { action: "SAVE_WORK_SUMMARY", dailyWorkSummary: workSummary },
                          "SAVE_SUMMARY"
                        )
                      }
                      className="rounded-lg brand-btn px-3 py-1.5 text-[11px] font-semibold disabled:opacity-50"
                    >
                      {isLocked("SAVE_SUMMARY") ? "Saving..." : "Save Summary"}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Check-Out Action */}
            {data.eligibility?.canRegularCheckout && (!data.isWfhToday || wfhWorkReady) ? (
              <button
                type="button"
                disabled={anyLocked}
                onClick={() =>
                  runAction(
                    { action: "CHECK_OUT", dailyWorkSummary: workSummary },
                    "CHECK_OUT"
                  )
                }
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl brand-btn font-semibold text-sm py-3.5 px-6 disabled:opacity-50"
              >
                {isLocked("CHECK_OUT") ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogOut className="w-4 h-4" />
                )}
                Complete Regular Check-Out
              </button>
            ) : (
              <div className="space-y-2">
                <div className="rounded-2xl glass-subtle px-3.5 py-3 text-xs text-slate-600 flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-[#0058cc] shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="font-semibold text-slate-900">Regular Check-Out Locked</div>
                    {activeBreak ? (
                      <p>End your active {activeBreak.breakType} break first.</p>
                    ) : (
                      <p className="tabular-nums">
                        Requires <strong className="text-slate-900">{fmtMins(requiredNetMins)}</strong>{" "}
                        net work & <strong className="text-slate-900">{fmt12h(minCheckoutStr)}</strong>{" "}
                        (Unlocks at{" "}
                        <strong className="text-[#0058cc]">
                          {data.eligibility?.earliestUnlock12h}
                        </strong>
                        ).
                        {att.mode === "WFH" && !wfhWorkReady && (
                          <span className="block text-[#1b2a80] font-medium mt-0.5">
                            • Add a Task or Work Summary above (WFH Rule).
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                </div>

                {!activeBreak && (
                  <button
                    type="button"
                    onClick={() => {
                      earlyDialogRef.current?.removeAttribute("data-closing");
                      earlyDialogRef.current?.showModal();
                    }}
                    className="w-full text-center text-xs font-medium text-slate-500 hover:text-[#1b2a80] underline py-1 transition-colors"
                  >
                    Emergency Early Exit (Requires Reason)
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. Separate Break Glass Cards (Lunch & Tea) */}
      {att && !att.checkOutTime && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Break Allowances
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">
              Used: <strong className="text-[#1b2a80]">{fmtMins(totalBreakLiveMins)}</strong>
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            {data.breakRules.map((rule) => {
              const matchingBreaks = data.todayBreaks.filter((b) => b.breakType === rule.code);
              const activeThisType = matchingBreaks.find((b) => !b.endTime) ?? null;
              const usedCompleted = matchingBreaks
                .filter((b) => Boolean(b.endTime))
                .reduce((acc, b) => acc + b.actualMinutes, 0);
              const usedTotal =
                usedCompleted + (activeThisType ? activeBreakLiveMins : 0);
              const isOverLimit = usedTotal > rule.allowedMinutes;
              const isLunch = rule.code.includes("LUNCH");
              const barPct = Math.min(100, Math.round((usedTotal / rule.allowedMinutes) * 100));

              return (
                <div
                  key={rule.code}
                  className={`rounded-2xl p-4 glass-card space-y-2.5 transition-all ${
                    activeThisType ? "ring-2 ring-[#00a6f2]/60" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {isLunch ? (
                          <Utensils className="w-4 h-4 text-[#0058cc] shrink-0" />
                        ) : (
                          <Coffee className="w-4 h-4 text-[#0058cc] shrink-0" />
                        )}
                        <span className="font-semibold text-sm text-slate-900">{rule.label}</span>
                        <span className="text-xs px-2 py-0.5 rounded-lg brand-pill-soft font-mono tabular-nums">
                          {usedTotal}m / {rule.allowedMinutes}m
                        </span>
                      </div>

                      {isOverLimit && (
                        <p className="text-[11px] font-medium text-[#1b2a80] inline-flex items-center gap-1 mt-1 tabular-nums">
                          <AlertCircle className="w-3.5 h-3.5 text-[#0058cc] shrink-0" />+
                          {usedTotal - rule.allowedMinutes}m over limit (Logged)
                        </p>
                      )}
                    </div>

                    {activeThisType ? (
                      <button
                        type="button"
                        disabled={anyLocked}
                        onClick={() =>
                          runAction(
                            { action: "END_BREAK", breakId: activeThisType.id },
                            `END_${rule.code}`
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl brand-btn px-3.5 py-2 text-xs font-semibold disabled:opacity-50 shrink-0"
                      >
                        <Square className="w-3 h-3" />
                        End
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={anyLocked || Boolean(activeBreak)}
                        onClick={() =>
                          runAction(
                            { action: "START_BREAK", breakCode: rule.code },
                            `START_${rule.code}`
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl glass-subtle text-[#1b2a80] px-3.5 py-2 text-xs font-semibold hover:bg-white/90 disabled:opacity-40 shrink-0"
                      >
                        <Play className="w-3 h-3" />
                        Start
                      </button>
                    )}
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-slate-200/70 overflow-clip">
                    <div
                      style={{ width: `${barPct}%` }}
                      className="h-full rounded-full bg-gradient-to-r from-[#1b2a80] to-[#00a6f2] transition-all duration-300"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4A. Collapsible WFH Request Card (Closed by default) */}
      <section className="glass-card rounded-2xl overflow-clip">
        <button
          type="button"
          aria-expanded={wfhOpen}
          onClick={() => setWfhOpen((o) => !o)}
          className="w-full flex items-center justify-between px-4 py-3.5 text-xs font-semibold text-[#1b2a80] hover:bg-white/50 transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <Home className="w-4 h-4 text-[#0058cc]" />
            <span>Request Work From Home (WFH)</span>
          </span>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
              wfhOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        <div className="collapse-panel" data-open={wfhOpen}>
          <div className="collapse-inner border-t border-slate-200/50 p-4 space-y-3">
            <form method="post" onSubmit={submitWfhRequest} className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="wfh-dt" className="block text-xs font-semibold text-slate-700">
                    WFH Date *
                  </label>
                  <input
                    id="wfh-dt"
                    type="date"
                    required
                    min={data.todayStr}
                    value={wfhDate}
                    onChange={(e) => setWfhDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-xs tabular-nums focus:border-[#0058cc] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="wfh-rsn" className="block text-xs font-semibold text-slate-700">
                    Reason *
                  </label>
                  <input
                    id="wfh-rsn"
                    type="text"
                    required
                    placeholder="e.g. Working from home due to rain / visit"
                    value={wfhReason}
                    onChange={(e) => setWfhReason(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-xs focus:border-[#0058cc] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLocked("REQ_WFH")}
                className="w-full brand-btn rounded-xl py-2.5 text-xs font-semibold disabled:opacity-50"
              >
                {isLocked("REQ_WFH") ? "Submitting..." : "Send WFH Request to Admin"}
              </button>
            </form>

            {data.upcomingWfhRequests && data.upcomingWfhRequests.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-200/50">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Your Upcoming WFH Requests
                </div>
                {data.upcomingWfhRequests.map((w) => (
                  <div
                    key={w.id}
                    className="glass-subtle rounded-xl px-3 py-2 flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-mono font-bold text-slate-800">{w.date}</span>
                      <span className="text-slate-500 ml-2">{w.reason}</span>
                    </div>
                    <span className="brand-pill-soft px-2 py-0.5 rounded-md text-[10px] font-bold">
                      {w.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4B. Smooth Collapsible Recent Attendance Log (Closed by default) */}
      <section className="glass-card rounded-2xl overflow-clip">
        <button
          type="button"
          aria-expanded={historyOpen}
          onClick={() => setHistoryOpen((o) => !o)}
          className="w-full flex items-center justify-between px-4 py-3.5 text-xs font-semibold uppercase tracking-wider text-slate-600 hover:bg-white/50 transition-colors"
        >
          <span>Recent Attendance ({data.recentHistory.slice(0, 7).length})</span>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
              historyOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        <div className="collapse-panel" data-open={historyOpen}>
          <div className="collapse-inner divide-y divide-slate-200/50 border-t border-slate-200/50">
            {data.recentHistory.length === 0 ? (
              <p className="text-xs text-slate-500 p-4">No attendance records yet.</p>
            ) : (
              data.recentHistory.slice(0, 7).map((row) => (
                <div
                  key={row.id}
                  className="px-4 py-3 flex items-center justify-between text-xs tabular-nums"
                >
                  <div>
                    <div className="font-semibold text-slate-900 flex items-center gap-2">
                      <span className="font-mono">{row.date}</span>
                      <span className="px-1.5 py-0.5 rounded brand-pill-soft text-[10px] font-mono">
                        {row.mode}
                      </span>
                      {row.regularizationStatus === "APPROVED" && (
                        <span className="text-[10px] brand-pill-soft px-1.5 py-0.5 rounded font-medium">
                          Regularized
                        </span>
                      )}
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      In{" "}
                      {new Date(row.checkInTime).toLocaleTimeString("en-IN", {
                        timeStyle: "short",
                      })}{" "}
                      →{" "}
                      {row.checkOutTime
                        ? new Date(row.checkOutTime).toLocaleTimeString("en-IN", {
                            timeStyle: "short",
                          })
                        : row.date === data.todayStr
                        ? "Active"
                        : "Missed"}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold text-[#1b2a80]">{fmtMins(row.netWorkedMinutes)}</div>
                    <div className="text-[11px] text-slate-400">Break {row.totalBreakMinutes}m</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Emergency Early Checkout Glass Modal */}
      <dialog
        ref={earlyDialogRef}
        aria-labelledby="early-exit-title"
        onCancel={(e) => {
          e.preventDefault();
          void closeDialogAnimated(earlyDialogRef.current);
        }}
        className="w-[calc(100%-2rem)] max-w-md rounded-3xl glass-card p-0"
      >
        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200/60 pb-3">
            <h1 id="early-exit-title" className="text-base font-semibold text-slate-900">
              Emergency Early Check-Out
            </h1>
            <button
              type="button"
              aria-label="Close modal"
              onClick={() => void closeDialogAnimated(earlyDialogRef.current)}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-900 hover:bg-white/80"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed tabular-nums">
            Records an incomplete shift ({fmtMins(liveNetWorkedMins)} of {fmtMins(requiredNetMins)})
            and dispatches an immediate alert to Management.
          </p>

          <div className="space-y-1.5">
            <label htmlFor="early-reason" className="block text-xs font-semibold text-slate-800">
              Emergency Reason *
            </label>
            <textarea
              id="early-reason"
              rows={3}
              required
              placeholder="Explain why you need to exit early..."
              value={earlyReason}
              onChange={(e) => setEarlyReason(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-sm focus:border-[#0058cc] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => void closeDialogAnimated(earlyDialogRef.current)}
              className="rounded-xl glass-subtle px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isLocked("EARLY_EXIT") || earlyReason.trim().length < 5}
              onClick={() =>
                runAction(
                  {
                    action: "CHECK_OUT",
                    emergencyEarlyExit: true,
                    earlyExitReason: earlyReason,
                    dailyWorkSummary: workSummary,
                  },
                  "EARLY_EXIT"
                )
              }
              className="rounded-xl brand-btn px-4 py-2 text-xs font-semibold disabled:opacity-50"
            >
              {isLocked("EARLY_EXIT") ? "Submitting..." : "Confirm Early Exit"}
            </button>
          </div>
        </div>
      </dialog>

      {/* Missed Check-Out Regularization Glass Modal */}
      <dialog
        ref={regDialogRef}
        aria-labelledby="reg-modal-title"
        onCancel={(e) => {
          e.preventDefault();
          void closeDialogAnimated(regDialogRef.current);
        }}
        className="w-[calc(100%-2rem)] max-w-md rounded-3xl glass-card p-0"
      >
        {selectedMissed && (
          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200/60 pb-3">
              <h1 id="reg-modal-title" className="text-base font-semibold text-slate-900">
                Regularize Shift ({selectedMissed.date})
              </h1>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => void closeDialogAnimated(regDialogRef.current)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-900 hover:bg-white/80"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Provide your actual check-out time on <strong>{selectedMissed.date}</strong> for
              Admin approval.
            </p>

            <div className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="reg-time" className="block text-xs font-semibold text-slate-800">
                  Actual Check-Out Time *
                </label>
                <input
                  id="reg-time"
                  type="time"
                  required
                  value={reqCheckoutTime}
                  onChange={(e) => setReqCheckoutTime(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-sm tabular-nums focus:border-[#0058cc] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="reg-reason" className="block text-xs font-semibold text-slate-800">
                  Reason *
                </label>
                <textarea
                  id="reg-reason"
                  rows={3}
                  required
                  placeholder="e.g. Finished work at 5:00 PM, forgot to tap check-out..."
                  value={regReason}
                  onChange={(e) => setRegReason(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-sm focus:border-[#0058cc] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => void closeDialogAnimated(regDialogRef.current)}
                className="rounded-xl glass-subtle px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isLocked("REGULARIZE") || regReason.trim().length < 5}
                onClick={() =>
                  runAction(
                    {
                      action: "REQUEST_REGULARIZATION",
                      attendanceId: selectedMissed.id,
                      requestedCheckoutTime: reqCheckoutTime,
                      reason: regReason,
                    },
                    "REGULARIZE"
                  )
                }
                className="rounded-xl brand-btn px-4 py-2 text-xs font-semibold disabled:opacity-50"
              >
                {isLocked("REGULARIZE") ? "Sending..." : "Submit Request"}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
