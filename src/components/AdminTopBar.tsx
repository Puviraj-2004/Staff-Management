"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

const ROUTE_TITLES: Record<string, string> = {
  "/admin": "Overview / Live Command Center",
  "/admin/staff": "Workforce / Staff & Org Tree",
  "/admin/tasks": "Operations / Projects & Kanban",
  "/admin/leaves": "Operations / Leave Desk",
  "/admin/assets": "Operations / Asset Inventory",
  "/admin/logs": "Governance / 360° Audit Trail",
  "/admin/settings": "Governance / Master Settings",
};

export function AdminTopBar({ staffCode }: { staffCode: string }) {
  const pathname = usePathname();
  const [clockText, setClockText] = useState("");

  useEffect(() => {
    const updateClock = () => {
      setClockText(
        new Date().toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        })
      );
    };
    updateClock();
    const id = setInterval(updateClock, 1000);
    return () => clearInterval(id);
  }, []);

  const breadcrumb = ROUTE_TITLES[pathname] || "Admin Console";

  return (
    <header className="sticky top-3 z-20 mx-3 lg:mx-0 mt-3 rounded-2xl glass-card px-4 sm:px-6 h-13 flex items-center justify-between gap-4">
      <div className="text-xs font-semibold text-[#1b2a80] truncate">{breadcrumb}</div>

      <div className="flex items-center gap-3 shrink-0">
        {clockText && (
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl glass-subtle text-xs font-mono font-semibold text-[#1b2a80] tabular-nums">
            <span className="w-1.5 h-1.5 rounded-full bg-[#00a6f2] animate-pulse" aria-hidden="true" />
            <span>{clockText}</span>
          </div>
        )}
        <span className="hidden sm:inline-block text-[11px] font-mono font-medium text-slate-400">
          {staffCode}
        </span>
      </div>
    </header>
  );
}
