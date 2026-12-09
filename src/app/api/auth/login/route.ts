import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { createSessionToken, setSessionCookie } from "@/lib/auth";
import { getRequestIp } from "@/lib/ip";
import { logAudit } from "@/lib/audit";

export async function POST(req: Request) {
  const clientIp = await getRequestIp();
  try {
    const { email, password } = (await req.json()) as {
      email?: string;
      password?: string;
    };

    if (!email?.trim() || !password) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    const db = getDb();
    const normalizedEmail = email.trim().toLowerCase();
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (rows.length === 0) {
      await logAudit({
        category: "AUTH",
        severity: "WARNING",
        actionTitle: "Failed Login — Unknown Email",
        message: `Login attempt failed for unknown email "${normalizedEmail}".`,
        ipAddress: clientIp,
      });
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const user = rows[0];
    if (!user.isActive) {
      await logAudit({
        targetUserId: user.id,
        category: "AUTH",
        severity: "WARNING",
        actionTitle: "Blocked Login — Inactive Staff",
        message: `Deactivated user "${user.name}" attempted to sign in.`,
        ipAddress: clientIp,
      });
      return NextResponse.json(
        { error: "Your account is currently deactivated. Contact Admin." },
        { status: 403 }
      );
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      await logAudit({
        targetUserId: user.id,
        category: "AUTH",
        severity: "WARNING",
        actionTitle: "Failed Login — Wrong Password",
        message: `Invalid password entered for "${user.name}" (${user.email}).`,
        ipAddress: clientIp,
      });
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const token = await createSessionToken({
      userId: user.id,
      role: user.role,
      sessionVersion: user.sessionVersion,
    });
    await setSessionCookie(token);

    await logAudit({
      actorUserId: user.id,
      category: "AUTH",
      severity: "INFO",
      actionTitle: "User Signed In (30-Day Session)",
      message: `${user.name} (${user.role}) signed in successfully.`,
      ipAddress: clientIp,
    });

    return NextResponse.json({
      ok: true,
      role: user.role,
      redirectTo: user.role === "ADMIN" ? "/admin" : "/app",
    });
  } catch (err) {
    if (err instanceof Error && err.message === "DATABASE_NOT_CONFIGURED") {
      return NextResponse.json(
        { error: "System is not initialized yet. Please complete /setup first.", needsSetup: true },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Login failed" },
      { status: 500 }
    );
  }
}
