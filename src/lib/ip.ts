import { headers } from "next/headers";
import type { OfficeIpEntry } from "./settings";

export function normalizeIp(rawIp: string | null | undefined): string {
  if (!rawIp) return "127.0.0.1";
  const first = rawIp.split(",")[0].trim();
  if (first === "::1" || first === "0:0:0:0:0:0:0:1") return "127.0.0.1";
  if (first.startsWith("::ffff:")) return first.slice(7);
  return first;
}

export async function getRequestIp(): Promise<string> {
  const h = await headers();
  const xff = h.get("x-forwarded-for");
  if (xff) return normalizeIp(xff);
  const realIp = h.get("x-real-ip");
  if (realIp) return normalizeIp(realIp);
  const cfIp = h.get("cf-connecting-ip");
  if (cfIp) return normalizeIp(cfIp);
  return "127.0.0.1";
}

export function isAllowedOfficeIp(
  clientIp: string,
  officeIps: OfficeIpEntry[],
  enforceWifiIp: boolean
): { allowed: boolean; matchedLabel?: string } {
  if (!enforceWifiIp) {
    return { allowed: true, matchedLabel: "IP Check Disabled" };
  }
  const normalized = normalizeIp(clientIp);
  if (officeIps.length === 0) {
    return { allowed: false };
  }
  const match = officeIps.find((entry) => normalizeIp(entry.ip) === normalized);
  if (match) {
    return { allowed: true, matchedLabel: match.label };
  }
  return { allowed: false };
}
