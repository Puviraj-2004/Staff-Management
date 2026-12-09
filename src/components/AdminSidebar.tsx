"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ArrowUpRight,
  CalendarCheck2,
  ClipboardList,
  Laptop,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Smartphone,
  Users,
} from "lucide-react";
import { ConfirmDialog } from "./ConfirmDialog";
import { BrandLogo } from "./BrandLogo";

const NAV_GROUPS = [
  {
    heading: "Overview",
    items: [{ href: "/admin", label: "Command Center", icon: LayoutDashboard }],
  },
  {
    heading: "Workforce & Operations",
    items: [
      { href: "/admin/staff", label: "Staff & Org Tree", icon: Users },
      { href: "/admin/tasks", label: "Projects & Kanban", icon: ClipboardList },
      { href: "/admin/leaves", label: "Leave Desk", icon: CalendarCheck2 },
      { href: "/admin/assets", label: "Asset Inventory", icon: Laptop },
    ],
  },
  {
    heading: "System & Governance",
    items: [
      { href: "/admin/logs", label: "Audit Trail", icon: Activity },
      { href: "/admin/settings", label: "Master Settings", icon: Settings },
    ],
  },
];

const STORAGE_KEY = "inspire_admin_sidebar_collapsed";

function getInitials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

export function AdminSidebar({
  adminName,
  adminEmail,
}: {
  adminName: string;
  adminEmail: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "1") setCollapsed(true);
    } catch {
      // Ignore storage errors
    }
  }, []);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  async function executeLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setConfirmLogout(false);
    router.push("/login");
    router.refresh();
  }

  return (
    <>
      {/* Fixed / Sticky Apple Lock-Pad Frosted Rounded Sidebar Rail */}
      <aside
        className={`shrink-0 glass-dock rounded-2xl mx-3 mt-3 lg:mx-0 lg:my-3 lg:ml-3 lg:sticky lg:top-3 lg:h-[calc(100dvh-1.5rem)] flex flex-col justify-between overflow-clip transition-[width] duration-250 ease-out ${
          collapsed ? "lg:w-[4.75rem]" : "lg:w-64"
        }`}
      >
        {/* Top Brand + Collapse Button + Scrollable Nav */}
        <div className="flex flex-col min-h-0 flex-1">
          {/* Header */}
          <div
            className={`p-3.5 lg:p-4 border-b border-slate-200/60 flex ${
              collapsed
                ? "lg:flex-col lg:items-center lg:gap-2 justify-between items-center"
                : "items-center justify-between gap-2"
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <BrandLogo size={collapsed ? 34 : 38} />
              <div className={`min-w-0 ${collapsed ? "lg:hidden" : ""}`}>
                <div className="font-bold text-sm text-[#1b2a80] truncate tracking-tight">
                  Inspire Associates
                </div>
                <div className="text-[11px] text-slate-500 font-medium truncate">
                  Enterprise Console
                </div>
              </div>
            </div>

            {/* Desktop Collapse / Expand Toggle */}
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="hidden lg:inline-flex items-center justify-center w-8 h-8 rounded-xl text-slate-500 hover:text-[#1b2a80] hover:bg-white/75 transition-colors shrink-0"
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>

            {/* Mobile Sign Out Button */}
            <button
              type="button"
              onClick={() => setConfirmLogout(true)}
              aria-label="Sign out"
              className="lg:hidden inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-xl glass-subtle text-slate-700 hover:text-[#1b2a80]"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>

          {/* Mobile Horizontal Nav */}
          <nav
            aria-label="Admin mobile navigation"
            className="flex lg:hidden gap-1.5 overflow-x-auto px-3 py-2.5"
          >
            {NAV_GROUPS.flatMap((g) => g.items).map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/admin"
                  ? pathname === "/admin"
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                    active
                      ? "brand-btn text-white"
                      : "text-slate-600 hover:bg-white/75 hover:text-[#1b2a80]"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Desktop Grouped Navigation */}
          <nav
            aria-label="Admin sections"
            className={`hidden lg:flex flex-col flex-1 overflow-y-auto py-4 ${
              collapsed ? "px-2 space-y-3" : "px-3 space-y-5"
            }`}
          >
            {NAV_GROUPS.map((group, groupIdx) => (
              <div key={group.heading} className="space-y-1">
                {collapsed ? (
                  groupIdx > 0 && <div className="h-px bg-slate-200/70 mx-2 my-1" />
                ) : (
                  <div className="px-2.5 pb-0.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    {group.heading}
                  </div>
                )}

                <div className="space-y-1">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active =
                      item.href === "/admin"
                        ? pathname === "/admin"
                        : pathname.startsWith(item.href);

                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        prefetch={false}
                        title={collapsed ? item.label : undefined}
                        aria-label={collapsed ? item.label : undefined}
                        aria-current={active ? "page" : undefined}
                        className={`flex items-center rounded-xl text-[13px] font-semibold transition-all ${
                          collapsed
                            ? "justify-center w-11 h-10 mx-auto"
                            : "gap-2.5 px-3 py-2.5"
                        } ${
                          active
                            ? "brand-btn text-white"
                            : "text-slate-600 hover:bg-white/75 hover:text-[#1b2a80]"
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? "text-white" : "text-slate-500"
                          }`}
                        />
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>

        {/* Desktop Pinned Footer */}
        <div
          className={`hidden lg:flex flex-col border-t border-slate-200/60 bg-white/40 ${
            collapsed ? "p-2 items-center space-y-2" : "p-3.5 space-y-3"
          }`}
        >
          {collapsed ? (
            <>
              <Link
                href="/app"
                prefetch={false}
                title="Switch to Staff Mobile PWA"
                aria-label="Switch to Staff Mobile PWA"
                className="w-10 h-10 rounded-xl glass-subtle text-[#0058cc] hover:text-[#1b2a80] flex items-center justify-center transition-colors"
              >
                <Smartphone className="w-4 h-4" />
              </Link>

              <div
                title={`${adminName} (${adminEmail})`}
                className="w-9 h-9 rounded-full bg-[#1b2a80] text-white text-xs font-bold flex items-center justify-center shadow-xs"
              >
                {getInitials(adminName)}
              </div>

              <button
                type="button"
                onClick={() => setConfirmLogout(true)}
                aria-label="Sign out"
                title="Sign Out"
                className="w-10 h-9 rounded-xl text-slate-400 hover:text-[#1b2a80] hover:bg-white/70 flex items-center justify-center transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </>
          ) : (
            <>
              <Link
                href="/app"
                prefetch={false}
                className="flex items-center justify-between px-3 py-2 rounded-xl glass-subtle text-xs font-semibold text-[#1b2a80] hover:bg-white/85 transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <Smartphone className="w-3.5 h-3.5 text-[#0058cc]" />
                  Staff Mobile PWA
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#00a6f2]" />
              </Link>

              <div className="flex items-center justify-between gap-2 px-0.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-[#1b2a80] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {getInitials(adminName)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">
                      {adminName}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{adminEmail}</div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setConfirmLogout(true)}
                  aria-label="Sign out"
                  title="Sign Out"
                  className="p-2 rounded-xl text-slate-400 hover:text-[#1b2a80] hover:bg-white/75 transition-colors shrink-0"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </>
          )}
        </div>
      </aside>

      <ConfirmDialog
        open={confirmLogout}
        title="Sign Out of Console?"
        description="Are you sure you want to end your administrative session on this browser?"
        confirmLabel="Sign Out"
        cancelLabel="Cancel"
        tone="warning"
        onConfirm={executeLogout}
        onCancel={() => setConfirmLogout(false)}
      />
    </>
  );
}
