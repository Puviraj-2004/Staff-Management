"use client";

import { useEffect } from "react";

/**
 * Registers PWA service worker and performs at most ONE Neon warmup ping
 * per browser tab session so page switches stay instant and quota-friendly.
 */
export function NeonPreWarmer() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    try {
      const last = Number(sessionStorage.getItem("inspire_neon_warm_ts") || "0");
      if (Date.now() - last > 15 * 60 * 1000) {
        sessionStorage.setItem("inspire_neon_warm_ts", String(Date.now()));
        fetch("/api/health", { cache: "no-store" }).catch(() => {});
      }
    } catch {
      // Ignore storage restrictions
    }
  }, []);

  return null;
}
