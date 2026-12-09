import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, resolveDatabaseUrl } from "@/db";
import { ensureSchemaOnce } from "@/db/bootstrap";
import { systemSettings, users } from "@/db/schema";

export interface OfficeIpEntry {
  ip: string;
  label: string;
}

export interface BreakRuleConfig {
  code: string;
  label: string;
  allowedMinutes: number;
}

export interface AppConfig {
  companyName: string;
  timezone: string;
  enforceWifiIp: boolean;
  officeIps: OfficeIpEntry[];
  shift: {
    checkInTime: string;
    minCheckoutTime: string;
    requiredNetMinutes: number;
    graceLateMinutes: number;
  };
  breaks: BreakRuleConfig[];
  leavePolicy: {
    advanceNoticeDays: number;
    allowSameDayEmergency: boolean;
    forwardingEmail: string;
    annualPaidLeaveQuota: number;
    annualSickLeaveQuota: number;
    monthlyPermissionLimitCount: number;
    excludeSundaysInLeave: boolean;
  };
  smtp: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
    fromName: string;
    fromEmail: string;
  };
  wfhDateOverrides: Record<string, number[]>;
}

export const DEFAULT_APP_CONFIG: AppConfig = {
  companyName: "Inspire Associates",
  timezone: "Asia/Kolkata",
  enforceWifiIp: true,
  officeIps: [],
  shift: {
    checkInTime: "08:30",
    minCheckoutTime: "16:30",
    requiredNetMinutes: 420,
    graceLateMinutes: 10,
  },
  breaks: [
    { code: "LUNCH", label: "Lunch Break", allowedMinutes: 45 },
    { code: "TEA", label: "Tea Break", allowedMinutes: 15 },
  ],
  leavePolicy: {
    advanceNoticeDays: 2,
    allowSameDayEmergency: true,
    forwardingEmail: "",
    annualPaidLeaveQuota: 14,
    annualSickLeaveQuota: 7,
    monthlyPermissionLimitCount: 2,
    excludeSundaysInLeave: true,
  },
  smtp: {
    host: "smtp.gmail.com",
    port: 587,
    secure: false,
    user: "",
    pass: "",
    fromName: "Inspire Associates HR",
    fromEmail: "",
  },
  wfhDateOverrides: {},
};

const APP_CONFIG_KEY = "app_config";
const AUTH_SECRET_KEY = "auth_jwt_secret";
const CONFIG_TTL_MS = 10 * 60 * 1000;

interface GlobalSettingsCache {
  hasAdmin: boolean;
  jwtSecret: string | null;
  config: { data: AppConfig; expiresAt: number } | null;
}

const g = globalThis as unknown as { __inspireSettingsCacheV3?: GlobalSettingsCache };
if (!g.__inspireSettingsCacheV3) {
  g.__inspireSettingsCacheV3 = {
    hasAdmin: false,
    jwtSecret: null,
    config: null,
  };
}
const state = g.__inspireSettingsCacheV3;

export function resetSettingsCache(): void {
  state.hasAdmin = false;
  state.jwtSecret = null;
  state.config = null;
}

export async function isSystemInitialized(): Promise<{
  dbConfigured: boolean;
  hasAdmin: boolean;
  error?: string;
}> {
  const url = resolveDatabaseUrl();
  if (!url) {
    return { dbConfigured: false, hasAdmin: false };
  }
  if (state.hasAdmin) {
    await ensureSchemaOnce();
    return { dbConfigured: true, hasAdmin: true };
  }
  try {
    await ensureSchemaOnce();
    const db = getDb();
    const adminList = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, "ADMIN"))
      .limit(1);
    const hasAdmin = adminList.length > 0;
    if (hasAdmin) state.hasAdmin = true;
    return { dbConfigured: true, hasAdmin };
  } catch (err) {
    return {
      dbConfigured: true,
      hasAdmin: false,
      error: err instanceof Error ? err.message : "Database check failed",
    };
  }
}

export async function getAppConfig(): Promise<AppConfig> {
  if (state.config && Date.now() < state.config.expiresAt) {
    return state.config.data;
  }

  await ensureSchemaOnce();
  const db = getDb();
  const rows = await db
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, APP_CONFIG_KEY))
    .limit(1);

  if (rows.length === 0) {
    await db.insert(systemSettings).values({
      key: APP_CONFIG_KEY,
      value: DEFAULT_APP_CONFIG,
    });
    state.config = { data: DEFAULT_APP_CONFIG, expiresAt: Date.now() + CONFIG_TTL_MS };
    return DEFAULT_APP_CONFIG;
  }

  const stored = rows[0].value as Partial<AppConfig>;
  const merged: AppConfig = {
    ...DEFAULT_APP_CONFIG,
    ...stored,
    shift: { ...DEFAULT_APP_CONFIG.shift, ...(stored.shift ?? {}) },
    leavePolicy: { ...DEFAULT_APP_CONFIG.leavePolicy, ...(stored.leavePolicy ?? {}) },
    smtp: { ...DEFAULT_APP_CONFIG.smtp, ...(stored.smtp ?? {}) },
    breaks: stored.breaks && stored.breaks.length > 0 ? stored.breaks : DEFAULT_APP_CONFIG.breaks,
    officeIps: stored.officeIps ?? [],
    wfhDateOverrides: stored.wfhDateOverrides ?? {},
  };

  state.config = { data: merged, expiresAt: Date.now() + CONFIG_TTL_MS };
  return merged;
}

export async function saveAppConfig(nextConfig: AppConfig): Promise<AppConfig> {
  const db = getDb();
  await db
    .insert(systemSettings)
    .values({
      key: APP_CONFIG_KEY,
      value: nextConfig,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: systemSettings.key,
      set: {
        value: nextConfig,
        updatedAt: new Date(),
      },
    });
  state.config = { data: nextConfig, expiresAt: Date.now() + CONFIG_TTL_MS };
  return nextConfig;
}

export async function getOrCreateJwtSecret(): Promise<string> {
  if (state.jwtSecret) {
    return state.jwtSecret;
  }

  const db = getDb();
  const rows = await db
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, AUTH_SECRET_KEY))
    .limit(1);

  if (rows.length > 0) {
    const val = rows[0].value as { secret?: string };
    if (val?.secret) {
      state.jwtSecret = val.secret;
      return val.secret;
    }
  }

  const secret = crypto.randomBytes(48).toString("hex");
  await db
    .insert(systemSettings)
    .values({
      key: AUTH_SECRET_KEY,
      value: { secret },
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: systemSettings.key,
      set: { value: { secret }, updatedAt: new Date() },
    });

  state.jwtSecret = secret;
  return secret;
}
