"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Coffee,
  Database,
  Loader2,
  Mail,
  Plus,
  Save,
  Send,
  Trash2,
  Wifi,
} from "lucide-react";
import type { AppConfig } from "@/lib/settings";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useActionLock } from "@/lib/useActionLock";

export default function AdminMasterSettingsPage() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [currentIp, setCurrentIp] = useState("");
  const [newIpValue, setNewIpValue] = useState("");
  const [newIpLabel, setNewIpLabel] = useState("Office Router");
  const [newBreakCode, setNewBreakCode] = useState("");
  const [newBreakLabel, setNewBreakLabel] = useState("");
  const [newBreakMins, setNewBreakMins] = useState(15);

  const [testRecipient, setTestRecipient] = useState("");
  const [newDbUrl, setNewDbUrl] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingMail, setTestingMail] = useState(false);
  const [updatingDb, setUpdatingDb] = useState(false);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [pendingRemoveIp, setPendingRemoveIp] = useState<string | null>(null);
  const [pendingRemoveBreakCode, setPendingRemoveBreakCode] = useState<string | null>(null);
  const { runLocked } = useActionLock();

  useEffect(() => {
    fetch("/api/admin/settings", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (data.config) setConfig(data.config);
        if (data.currentIp) {
          setCurrentIp(data.currentIp);
          setNewIpValue(data.currentIp);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleSaveAll(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!config) return;
    await runLocked("SAVE_SETTINGS", async () => {
      setSaving(true);
      setBanner(null);

      try {
        const res = await fetch("/api/admin/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(config),
        });
        const data = await res.json();
        if (!res.ok) {
          setBanner({ type: "error", text: data.error || "Failed to save settings" });
        } else {
          setConfig(data.config);
          setBanner({
            type: "success",
            text: "All Master Settings saved immediately and recorded in 360° Audit Logs!",
          });
        }
      } catch {
        setBanner({ type: "error", text: "Network error while saving settings." });
      } finally {
        setSaving(false);
      }
    });
  }

  function addCurrentIpOneClick() {
    if (!config || !currentIp) return;
    if (config.officeIps.some((x) => x.ip.trim() === currentIp.trim())) {
      setBanner({
        type: "success",
        text: `Current IP (${currentIp}) is already in the Office Wi-Fi list.`,
      });
      return;
    }
    setConfig({
      ...config,
      officeIps: [...config.officeIps, { ip: currentIp, label: "Office Wi-Fi (Current)" }],
    });
    setBanner({
      type: "success",
      text: `Added ${currentIp} to list. Click "Save All Master Settings" below to save changes.`,
    });
  }

  function addManualIp() {
    if (!config || !newIpValue.trim()) return;
    if (config.officeIps.some((x) => x.ip.trim() === newIpValue.trim())) return;
    setConfig({
      ...config,
      officeIps: [
        ...config.officeIps,
        { ip: newIpValue.trim(), label: newIpLabel.trim() || "Office Wi-Fi" },
      ],
    });
    setNewIpValue("");
  }

  function removeIp(ipToRemove: string) {
    if (!config) return;
    setConfig({
      ...config,
      officeIps: config.officeIps.filter((x) => x.ip !== ipToRemove),
    });
  }

  function addBreakRule() {
    if (!config || !newBreakCode.trim() || !newBreakLabel.trim()) return;
    const cleanCode = newBreakCode.trim().toUpperCase().replace(/\s+/g, "_");
    if (config.breaks.some((b) => b.code === cleanCode)) return;
    setConfig({
      ...config,
      breaks: [
        ...config.breaks,
        { code: cleanCode, label: newBreakLabel.trim(), allowedMinutes: Number(newBreakMins) || 15 },
      ],
    });
    setNewBreakCode("");
    setNewBreakLabel("");
  }

  async function handleTestEmail() {
    setTestingMail(true);
    setBanner(null);
    try {
      // Save current SMTP config first so test uses latest typed values
      if (config) {
        await fetch("/api/admin/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(config),
        });
      }
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "TEST_EMAIL", testRecipient }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || "SMTP test failed" });
      } else {
        setBanner({ type: "success", text: data.message });
      }
    } finally {
      setTestingMail(false);
    }
  }

  async function handleUpdateDbUrl() {
    if (!newDbUrl.trim()) return;
    setUpdatingDb(true);
    setBanner(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "UPDATE_DB_URL", newDatabaseUrl: newDbUrl }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || "Failed to update database URL" });
      } else {
        setBanner({ type: "success", text: data.message });
        setNewDbUrl("");
      }
    } finally {
      setUpdatingDb(false);
    }
  }

  if (loading || !config) {
    return (
      <div className="flex items-center gap-2 text-slate-600 text-sm p-8">
        <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
        Loading Master Settings...
      </div>
    );
  }

  const netWorkHoursDisplay = (config.shift.requiredNetMinutes / 60).toFixed(2).replace(/\.00$/, "");

  return (
    <div className="max-w-5xl space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Master Settings Panel (Zero .env)
          </h1>
          <p className="text-sm text-slate-600">
            Modify Office Wi-Fi IPs, Shift & Break rules, Leave Policies, and SMTP Email anytime —
            changes take effect immediately.
          </p>
        </div>
      </header>

      {banner && (
        <div
          role="status"
          aria-live="polite"
          className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          {banner.type === "success" && <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{banner.text}</span>
        </div>
      )}

      <form method="post" onSubmit={handleSaveAll} className="space-y-6">
        {/* 1. Office Wi-Fi IP Config */}
        <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                <Wifi className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-bold text-slate-900">Office Wi-Fi IP Validation</h2>
                <p className="text-xs text-slate-500">
                  Detected Current IP: <code className="font-mono font-semibold text-slate-800">{currentIp}</code>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={addCurrentIpOneClick}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold px-4 py-2.5 hover:bg-emerald-700 transition-colors"
            >
              <Wifi className="w-3.5 h-3.5" />
              1-Click Add Current Office IP ({currentIp})
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="cfg-company" className="block text-sm font-medium text-slate-800">
                Company / Office Name
              </label>
              <input
                id="cfg-company"
                name="companyName"
                type="text"
                value={config.companyName}
                onChange={(e) => setConfig({ ...config, companyName: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div className="flex items-center gap-3 pt-5">
              <input
                id="cfg-enforce-ip"
                name="enforceWifiIp"
                type="checkbox"
                checked={config.enforceWifiIp}
                onChange={(e) => setConfig({ ...config, enforceWifiIp: e.target.checked })}
                className="h-4 w-4 accent-indigo-600 rounded"
              />
              <label htmlFor="cfg-enforce-ip" className="text-sm font-medium text-slate-800 cursor-pointer">
                Enforce Office Wi-Fi IP for In-Office Check-In & Check-Out
              </label>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Approved Office Public IPs ({config.officeIps.length})
            </div>
            {config.officeIps.length === 0 ? (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
                No Office IP added yet! Click &ldquo;1-Click Add Current Office IP&rdquo; while connected to
                your office Wi-Fi, then Save Settings.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {config.officeIps.map((item) => (
                  <div
                    key={item.ip}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
                  >
                    <span className="font-mono font-semibold text-slate-900">{item.ip}</span>
                    <span className="text-slate-500">({item.label})</span>
                    <button
                      type="button"
                      aria-label={`Remove IP ${item.ip}`}
                      onClick={() => setPendingRemoveIp(item.ip)}
                      className="text-slate-400 hover:text-red-600 p-0.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <input
                aria-label="Office IP address"
                type="text"
                placeholder="IP Address (e.g. 122.164.10.25)"
                value={newIpValue}
                onChange={(e) => setNewIpValue(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono sm:w-56"
              />
              <input
                aria-label="Wi-Fi label"
                type="text"
                placeholder="Label (e.g. Airtel Fiber 1st Floor)"
                value={newIpLabel}
                onChange={(e) => setNewIpLabel(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm flex-1"
              />
              <button
                type="button"
                onClick={addManualIp}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Plus className="w-4 h-4" />
                Add IP
              </button>
            </div>
          </div>
        </section>

        {/* 2. Shift, 7h Net Work & Separate Lunch/Tea Breaks */}
        <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 shadow-2xs">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
            <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-900">
                Shift Timings, Mandatory Net Work & Separate Breaks
              </h2>
              <p className="text-xs text-slate-500">
                Staff must complete <strong>{netWorkHoursDisplay} hours</strong> ({config.shift.requiredNetMinutes} mins) of net work AND reach{" "}
                <strong>{config.shift.minCheckoutTime}</strong> for regular Check-Out.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="cfg-checkin" className="block text-xs font-semibold text-slate-700">
                Shift Check-In Time
              </label>
              <input
                id="cfg-checkin"
                type="time"
                value={config.shift.checkInTime}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    shift: { ...config.shift, checkInTime: e.target.value },
                  })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cfg-mincheckout" className="block text-xs font-semibold text-slate-700">
                Min Regular Check-Out
              </label>
              <input
                id="cfg-mincheckout"
                type="time"
                value={config.shift.minCheckoutTime}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    shift: { ...config.shift, minCheckoutTime: e.target.value },
                  })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cfg-netmins" className="block text-xs font-semibold text-slate-700">
                Mandatory Net Work (Mins)
              </label>
              <input
                id="cfg-netmins"
                type="number"
                min={60}
                max={900}
                value={config.shift.requiredNetMinutes}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    shift: { ...config.shift, requiredNetMinutes: Number(e.target.value) },
                  })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <span className="text-[11px] text-slate-500">420 mins = 7 Hours</span>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cfg-grace" className="block text-xs font-semibold text-slate-700">
                Late Grace (Mins)
              </label>
              <input
                id="cfg-grace"
                type="number"
                min={0}
                max={120}
                value={config.shift.graceLateMinutes}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    shift: { ...config.shift, graceLateMinutes: Number(e.target.value) },
                  })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-3 pt-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
              <Coffee className="w-4 h-4 text-amber-600" />
              Separate Break Configurations (Exceeding limit logs an Admin Warning Alert)
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {config.breaks.map((brk, idx) => (
                <div
                  key={brk.code}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-slate-900">{brk.label}</div>
                    <div className="text-[11px] font-mono text-slate-500">Code: {brk.code}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      aria-label={`${brk.label} allowed minutes`}
                      type="number"
                      min={1}
                      max={180}
                      value={brk.allowedMinutes}
                      onChange={(e) => {
                        const updated = [...config.breaks];
                        updated[idx] = { ...brk, allowedMinutes: Number(e.target.value) };
                        setConfig({ ...config, breaks: updated });
                      }}
                      className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-center font-semibold"
                    />
                    <span className="text-xs text-slate-600">mins</span>
                    {config.breaks.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove ${brk.label}`}
                        onClick={() => setPendingRemoveBreakCode(brk.code)}
                        className="p-1.5 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <input
                aria-label="New break code"
                type="text"
                placeholder="Code (e.g. EVENING_TEA)"
                value={newBreakCode}
                onChange={(e) => setNewBreakCode(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:w-44"
              />
              <input
                aria-label="New break label"
                type="text"
                placeholder="Display Name (e.g. Evening Snack)"
                value={newBreakLabel}
                onChange={(e) => setNewBreakLabel(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm flex-1"
              />
              <input
                aria-label="Allowed minutes"
                type="number"
                min={1}
                value={newBreakMins}
                onChange={(e) => setNewBreakMins(Number(e.target.value))}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:w-28"
              />
              <button
                type="button"
                onClick={addBreakRule}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Plus className="w-4 h-4" />
                Add Break Type
              </button>
            </div>
          </div>
        </section>

        {/* 3. Leave Rules & Dual Email SMTP Configuration */}
        <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 shadow-2xs">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
            <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-900">
                Leave Advance Notice & Email Forwarding (SMTP)
              </h2>
              <p className="text-xs text-slate-500">
                Leave letters forward automatically to the specified Admin/HR email and Staff email.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="cfg-leave-days" className="block text-xs font-semibold text-slate-700">
                Prior Notice Days (Planned Leave)
              </label>
              <input
                id="cfg-leave-days"
                type="number"
                min={0}
                max={30}
                value={config.leavePolicy.advanceNoticeDays}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    leavePolicy: {
                      ...config.leavePolicy,
                      advanceNoticeDays: Number(e.target.value),
                    },
                  })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="cfg-forward-mail" className="block text-xs font-semibold text-slate-700">
                Specific Admin / HR Leave Forwarding Email
              </label>
              <input
                id="cfg-forward-mail"
                type="email"
                spellCheck={false}
                placeholder="hr@inspireassociates.com"
                value={config.leavePolicy.forwardingEmail}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    leavePolicy: {
                      ...config.leavePolicy,
                      forwardingEmail: e.target.value,
                    },
                  })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cfg-paid-quota" className="block text-xs font-semibold text-slate-700">
                Yearly Paid Leave Quota (Days)
              </label>
              <input
                id="cfg-paid-quota"
                type="number"
                min={0}
                max={60}
                value={config.leavePolicy.annualPaidLeaveQuota ?? 14}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    leavePolicy: {
                      ...config.leavePolicy,
                      annualPaidLeaveQuota: Number(e.target.value),
                    },
                  })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cfg-sick-quota" className="block text-xs font-semibold text-slate-700">
                Yearly Sick / Emergency Quota (Days)
              </label>
              <input
                id="cfg-sick-quota"
                type="number"
                min={0}
                max={30}
                value={config.leavePolicy.annualSickLeaveQuota ?? 7}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    leavePolicy: {
                      ...config.leavePolicy,
                      annualSickLeaveQuota: Number(e.target.value),
                    },
                  })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cfg-perm-limit" className="block text-xs font-semibold text-slate-700">
                Monthly Short Permission Limit (1h–2h)
              </label>
              <input
                id="cfg-perm-limit"
                type="number"
                min={0}
                max={10}
                value={config.leavePolicy.monthlyPermissionLimitCount ?? 2}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    leavePolicy: {
                      ...config.leavePolicy,
                      monthlyPermissionLimitCount: Number(e.target.value),
                    },
                  })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex items-center gap-3">
              <input
                id="cfg-allow-emerg"
                type="checkbox"
                checked={config.leavePolicy.allowSameDayEmergency}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    leavePolicy: {
                      ...config.leavePolicy,
                      allowSameDayEmergency: e.target.checked,
                    },
                  })
                }
                className="h-4 w-4 accent-[#0058cc] rounded"
              />
              <label htmlFor="cfg-allow-emerg" className="text-sm text-slate-700 cursor-pointer">
                Allow Same-Day <strong>Emergency / Sick Leave</strong>
              </label>
            </div>

            <div className="flex items-center gap-3">
              <input
                id="cfg-excl-sun"
                type="checkbox"
                checked={config.leavePolicy.excludeSundaysInLeave ?? true}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    leavePolicy: {
                      ...config.leavePolicy,
                      excludeSundaysInLeave: e.target.checked,
                    },
                  })
                }
                className="h-4 w-4 accent-[#0058cc] rounded"
              />
              <label htmlFor="cfg-excl-sun" className="text-sm text-slate-700 cursor-pointer">
                Automatically exclude <strong>Sundays &amp; Holidays</strong> in leave count
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-100">
            <div className="space-y-1.5">
              <label htmlFor="smtp-host" className="block text-xs font-semibold text-slate-700">
                SMTP Host
              </label>
              <input
                id="smtp-host"
                type="text"
                spellCheck={false}
                placeholder="smtp.gmail.com"
                value={config.smtp.host}
                onChange={(e) =>
                  setConfig({ ...config, smtp: { ...config.smtp, host: e.target.value } })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="smtp-port" className="block text-xs font-semibold text-slate-700">
                SMTP Port
              </label>
              <input
                id="smtp-port"
                type="number"
                value={config.smtp.port}
                onChange={(e) =>
                  setConfig({ ...config, smtp: { ...config.smtp, port: Number(e.target.value) } })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="smtp-fromname" className="block text-xs font-semibold text-slate-700">
                Sender Display Name
              </label>
              <input
                id="smtp-fromname"
                type="text"
                value={config.smtp.fromName}
                onChange={(e) =>
                  setConfig({ ...config, smtp: { ...config.smtp, fromName: e.target.value } })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="smtp-user" className="block text-xs font-semibold text-slate-700">
                SMTP Username / Email
              </label>
              <input
                id="smtp-user"
                type="email"
                spellCheck={false}
                autoComplete="off"
                placeholder="office@gmail.com"
                value={config.smtp.user}
                onChange={(e) =>
                  setConfig({ ...config, smtp: { ...config.smtp, user: e.target.value } })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="smtp-pass" className="block text-xs font-semibold text-slate-700">
                SMTP Password / Gmail App Password
              </label>
              <input
                id="smtp-pass"
                type="password"
                autoComplete="new-password"
                placeholder="16-char Gmail App Password"
                value={config.smtp.pass}
                onChange={(e) =>
                  setConfig({ ...config, smtp: { ...config.smtp, pass: e.target.value } })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="smtp-fromemail" className="block text-xs font-semibold text-slate-700">
                From Email (Optional)
              </label>
              <input
                id="smtp-fromemail"
                type="email"
                spellCheck={false}
                placeholder="Defaults to SMTP User"
                value={config.smtp.fromEmail}
                onChange={(e) =>
                  setConfig({ ...config, smtp: { ...config.smtp, fromEmail: e.target.value } })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <input
              aria-label="Test recipient email"
              type="email"
              placeholder="Recipient for test email (optional)"
              value={testRecipient}
              onChange={(e) => setTestRecipient(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm flex-1"
            />
            <button
              type="button"
              disabled={testingMail}
              onClick={handleTestEmail}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 px-4 py-2 text-xs font-semibold hover:bg-indigo-100 disabled:opacity-60"
            >
              {testingMail ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Save & Send Test Email
            </button>
          </div>
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 text-white font-semibold text-sm px-6 py-3 hover:bg-slate-800 disabled:opacity-60 shadow-xs"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save All Master Settings
          </button>
        </div>
      </form>

      {/* Optional Local Neon DB Connection Switcher */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3 shadow-2xs">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Database className="w-4 h-4 text-slate-600" />
          Update Local Neon PostgreSQL Connection URL (Optional)
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            aria-label="New Neon PostgreSQL URL"
            type="url"
            spellCheck={false}
            placeholder="postgresql://..."
            value={newDbUrl}
            onChange={(e) => setNewDbUrl(e.target.value)}
            className="rounded-xl border border-slate-300 px-3.5 py-2 text-sm flex-1 font-mono"
          />
          <button
            type="button"
            disabled={updatingDb || !newDbUrl.trim()}
            onClick={handleUpdateDbUrl}
            className="rounded-xl border border-slate-300 bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-200 disabled:opacity-50"
          >
            {updatingDb ? "Verifying..." : "Verify & Switch DB"}
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={pendingRemoveIp !== null}
        title="Remove Office Wi-Fi IP?"
        description={`Remove "${pendingRemoveIp}" from the approved Office Wi-Fi IP list? Remember to click Save All Master Settings afterwards.`}
        confirmLabel="Remove IP"
        onConfirm={() => {
          if (pendingRemoveIp) removeIp(pendingRemoveIp);
          setPendingRemoveIp(null);
        }}
        onCancel={() => setPendingRemoveIp(null)}
      />

      <ConfirmDialog
        open={pendingRemoveBreakCode !== null}
        title="Remove Break Configuration?"
        description={`Remove break type "${pendingRemoveBreakCode}"? Remember to click Save All Master Settings afterwards.`}
        confirmLabel="Remove Break"
        onConfirm={() => {
          if (pendingRemoveBreakCode && config) {
            setConfig({
              ...config,
              breaks: config.breaks.filter((x) => x.code !== pendingRemoveBreakCode),
            });
          }
          setPendingRemoveBreakCode(null);
        }}
        onCancel={() => setPendingRemoveBreakCode(null)}
      />
    </div>
  );
}
