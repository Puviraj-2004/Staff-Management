import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { getOrCreateJwtSecret } from "./settings";

export const SESSION_COOKIE_NAME = "inspire_session";
export const THIRTY_DAYS_SECONDS = 60 * 60 * 24 * 30;

export interface SessionUser {
  id: number;
  staffCode: string;
  name: string;
  email: string;
  mobileNumber: string;
  dob: string | null;
  role: "ADMIN" | "STAFF";
  designation: string;
  department: string;
  joiningDate: string;
  managerId: number | null;
  defaultWfh: boolean;
}

interface JwtPayloadShape {
  uid: number;
  role: "ADMIN" | "STAFF";
  sv: number;
}

// 10-minute globalThis session cache — invalidated in 0ms when Admin edits/deactivates/resets a user!
const SESSION_CACHE_TTL_MS = 10 * 60 * 1000;

const g = globalThis as unknown as {
  __inspireSessionCache?: Map<string, { user: SessionUser; expiresAt: number }>;
};
if (!g.__inspireSessionCache) {
  g.__inspireSessionCache = new Map();
}
const sessionUserCache = g.__inspireSessionCache;

export function invalidateUserSessionCache(userId?: number): void {
  if (!userId) {
    sessionUserCache.clear();
    return;
  }
  for (const key of sessionUserCache.keys()) {
    if (key.startsWith(`${userId}:`)) {
      sessionUserCache.delete(key);
    }
  }
}

export async function createSessionToken(params: {
  userId: number;
  role: "ADMIN" | "STAFF";
  sessionVersion: number;
}): Promise<string> {
  const secretStr = await getOrCreateJwtSecret();
  const key = new TextEncoder().encode(secretStr);

  return new SignJWT({
    uid: params.userId,
    role: params.role,
    sv: params.sessionVersion,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(key);
}

export async function setSessionCookie(token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: THIRTY_DAYS_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;

    const secretStr = await getOrCreateJwtSecret();
    const key = new TextEncoder().encode(secretStr);
    const { payload } = await jwtVerify(token, key);
    const data = payload as unknown as JwtPayloadShape;

    if (!data?.uid) return null;

    const cacheKey = `${data.uid}:${data.sv}`;
    const hit = sessionUserCache.get(cacheKey);
    if (hit && Date.now() < hit.expiresAt) {
      return hit.user;
    }

    const db = getDb();
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.id, data.uid))
      .limit(1);

    if (rows.length === 0) return null;
    const u = rows[0];
    if (!u.isActive || u.sessionVersion !== data.sv) {
      sessionUserCache.delete(cacheKey);
      return null;
    }

    const sessionUser: SessionUser = {
      id: u.id,
      staffCode: u.staffCode,
      name: u.name,
      email: u.email,
      mobileNumber: u.mobileNumber,
      dob: u.dob,
      role: u.role,
      designation: u.designation,
      department: u.department,
      joiningDate: u.joiningDate,
      managerId: u.managerId,
      defaultWfh: u.defaultWfh,
    };

    sessionUserCache.set(cacheKey, {
      user: sessionUser,
      expiresAt: Date.now() + SESSION_CACHE_TTL_MS,
    });

    return sessionUser;
  } catch {
    return null;
  }
}
