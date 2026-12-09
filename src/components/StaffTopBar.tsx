"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { BrandLogo } from "./BrandLogo";

export function StaffTopBar({
  name,
  staffCode,
  designation,
  isAdmin,
}: {
  name: string;
  staffCode: string;
  designation: string;
  isAdmin: boolean;
}) {
  const [clock, setClock] = useState("");

  useEffect(() => {
    const tick = () => {
      setClock(
        new Date().toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        })
      );
    };
    tick();
    const id = setInterval(tick, 15000);
    return () => clearInterval(id);
  }, []);

  return (
    <header className="sticky top-2.5 z-20 px-3 pt-2.5">
      <div className="max-w-lg mx-auto rounded-2xl glass-card px-3.5 py-2.5 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandLogo size={38} />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 truncate leading-tight">
              {name}
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              <span className="font-mono text-[#0058cc] font-medium">{staffCode}</span> •{" "}
              {designation}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isAdmin && (
            <Link
              href="/admin"
              prefetch={false}
              className="inline-flex items-center gap-1 rounded-xl glass-subtle px-2.5 py-1.5 text-[11px] font-semibold text-[#1b2a80] hover:bg-white/80 transition-colors"
            >
              <span>Console</span>
              <ArrowUpRight className="w-3 h-3 text-[#0058cc]" />
            </Link>
          )}

          {clock && (
            <div className="inline-flex items-center gap-1.5 rounded-xl brand-pill-soft px-2.5 py-1 text-xs font-mono font-semibold tabular-nums">
              <span
                className="w-1.5 h-1.5 rounded-full bg-[#00a6f2] animate-pulse"
                aria-hidden="true"
              />
              <span>{clock}</span>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
