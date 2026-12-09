"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, AlertTriangle, Info, Loader2, RefreshCw, ShieldAlert } from "lucide-react";

interface AuditLogRow {
  id: number;
  createdAt: string;
  category: string;
  severity: "INFO" | "WARNING" | "CRITICAL";
  actionTitle: string;
  message: string;
  ipAddress: string | null;
  metadata: Record<string, unknown> | null;
  actor: { id: number; name: string; staffCode: string } | null;
  target: { id: number; name: string; staffCode: string } | null;
}

const CATEGORIES = [
  "ALL",
  "ATTENDANCE",
  "BREAK",
  "TASK",
  "LEAVE",
  "WFH",
  "HOLIDAY",
  "ASSET",
  "STAFF",
  "SETTINGS",
  "AUTH",
  "MAIL",
];

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [staffList, setStaffList] = useState<{ id: number; name: string; staffCode: string }[]>([]);
  const [category, setCategory] = useState("ALL");
  const [severity, setSeverity] = useState("ALL");
  const [userId, setUserId] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(true);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        category,
        severity,
        userId,
      });
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);

      const res = await fetch(`/api/admin/logs?${params.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (data.logs) setLogs(data.logs);
      if (data.staffList) setStaffList(data.staffList);
    } finally {
      setLoading(false);
    }
  }, [category, severity, userId, dateFrom, dateTo]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Activity className="w-6 h-6 text-indigo-600" />
            360° Master Activity & Audit Logs
          </h1>
          <p className="text-sm text-slate-600">
            Clear chronological trail of every Check-in, Wi-Fi IP block, Lunch/Tea Break alert,
            Task, Leave, Email, Asset handover, and Admin config update.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchLogs}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Logs
        </button>
      </header>

      <search className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="space-y-1">
            <label htmlFor="log-cat" className="block text-xs font-semibold text-slate-700">
              Module / Category
            </label>
            <select
              id="log-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c === "ALL" ? "All Categories" : c}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="log-sev" className="block text-xs font-semibold text-slate-700">
              Alert Level
            </label>
            <select
              id="log-sev"
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="ALL">All Levels</option>
              <option value="INFO">Info (Normal)</option>
              <option value="WARNING">Warning (Break Exceed / Late / IP Block)</option>
              <option value="CRITICAL">Critical (Early Exit / Failed Mail / Config)</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="log-user" className="block text-xs font-semibold text-slate-700">
              Staff Member
            </label>
            <select
              id="log-user"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="ALL">All Staff</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.staffCode})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="log-from" className="block text-xs font-semibold text-slate-700">
              From Date
            </label>
            <input
              id="log-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="log-to" className="block text-xs font-semibold text-slate-700">
              To Date
            </label>
            <input
              id="log-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
      </search>

      <div
        tabIndex={0}
        role="region"
        aria-label="Master activity logs table"
        className="table-region bg-white rounded-2xl border border-slate-200 shadow-2xs"
      >
        {loading ? (
          <div className="flex items-center gap-2 p-8 text-sm text-slate-600">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
            Loading activity logs...
          </div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No activity logs match the selected filters.
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-sm">
            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 text-xs uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4 font-semibold">Time</th>
                <th className="py-3 px-4 font-semibold">Level</th>
                <th className="py-3 px-4 font-semibold">Module</th>
                <th className="py-3 px-4 font-semibold">Staff / Actor</th>
                <th className="py-3 px-4 font-semibold">Event & Clear Details</th>
                <th className="py-3 px-4 font-semibold">IP Address</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((log) => {
                const timeFormatted = new Date(log.createdAt).toLocaleString("en-IN", {
                  dateStyle: "medium",
                  timeStyle: "short",
                });

                return (
                  <tr
                    key={log.id}
                    className={
                      log.severity === "CRITICAL"
                        ? "bg-red-50/40 hover:bg-red-50/70"
                        : log.severity === "WARNING"
                        ? "bg-amber-50/30 hover:bg-amber-50/60"
                        : "hover:bg-slate-50"
                    }
                  >
                    <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-600 font-mono">
                      {timeFormatted}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {log.severity === "CRITICAL" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 text-red-800 px-2.5 py-0.5 text-xs font-semibold">
                          <ShieldAlert className="w-3 h-3" />
                          CRITICAL
                        </span>
                      ) : log.severity === "WARNING" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-xs font-semibold">
                          <AlertTriangle className="w-3 h-3" />
                          WARNING
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 text-slate-700 px-2.5 py-0.5 text-xs font-medium">
                          <Info className="w-3 h-3" />
                          INFO
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="text-xs font-semibold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">
                        {log.category}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs">
                      {log.actor ? (
                        <div>
                          <div className="font-semibold text-slate-900">{log.actor.name}</div>
                          <div className="text-slate-500 font-mono">{log.actor.staffCode}</div>
                        </div>
                      ) : (
                        <span className="text-slate-400">System / Guest</span>
                      )}
                    </td>
                    <td className="py-3 px-4 min-w-72">
                      <div className="font-semibold text-slate-900">{log.actionTitle}</div>
                      <div className="text-xs text-slate-600 mt-0.5">{log.message}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-xs text-slate-500">
                      {log.ipAddress || "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
