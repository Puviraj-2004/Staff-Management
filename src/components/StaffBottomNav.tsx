"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarPlus,
  CheckSquare,
  Clock,
  UserCircle2,
} from "lucide-react";

const TABS = [
  { href: "/app", label: "Punch", icon: Clock },
  { href: "/app/tasks", label: "Tasks", icon: CheckSquare },
  { href: "/app/leaves", label: "Leaves", icon: CalendarPlus },
  { href: "/app/profile", label: "Profile", icon: UserCircle2 },
];

export function StaffBottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Staff mobile navigation"
      className="pwa-dock-safe fixed bottom-0 left-0 right-0 z-30 pointer-events-none"
    >
      <div className="max-w-lg mx-auto pointer-events-auto rounded-[26px] glass-dock p-1.5 grid grid-cols-4 gap-1">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active =
            tab.href === "/app" ? pathname === "/app" : pathname.startsWith(tab.href);

          return (
            <Link
              key={tab.href}
              href={tab.href}
              prefetch={false}
              aria-current={active ? "page" : undefined}
              className={`relative flex flex-col items-center justify-center py-2 px-1 rounded-[20px] text-[10px] sm:text-[11px] font-semibold transition-all duration-200 active:scale-95 ${
                active
                  ? "brand-btn text-white"
                  : "text-slate-500 hover:text-[#1b2a80] hover:bg-white/60"
              }`}
            >
              <Icon
                strokeWidth={active ? 2.4 : 1.9}
                className={`w-[17px] h-[17px] mb-0.5 transition-transform duration-200 ${
                  active ? "text-white scale-105" : "text-slate-500"
                }`}
              />
              <span className="tracking-tight truncate">{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
