import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { getDb, resolveDatabaseUrl } from "@/db";
import { ensureDatabaseSchema, saveLocalDatabaseUrl } from "@/db/bootstrap";
import { users } from "@/db/schema";
import {
  DEFAULT_APP_CONFIG,
  isSystemInitialized,
  saveAppConfig,
  getOrCreateJwtSecret,
} from "@/lib/settings";
import { createSessionToken, setSessionCookie } from "@/lib/auth";
import { getRequestIp } from "@/lib/ip";
import { logAudit } from "@/lib/audit";
import { getLocalDateAndTime } from "@/lib/time";

export async function GET() {
  const status = await isSystemInitialized();
  const currentIp = await getRequestIp();
  return NextResponse.json({
    ...status,
    hasEnvDbUrl: Boolean(process.env.DATABASE_URL),
    currentIp,
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      databaseUrl,
      companyName,
      adminName,
      adminEmail,
      adminMobile,
      adminDob,
      adminPassword,
      addCurrentIpAsOffice,
    } = body as {
      databaseUrl?: string;
      companyName?: string;
      adminName?: string;
      adminEmail?: string;
      adminMobile?: string;
      adminDob?: string;
      adminPassword?: string;
      addCurrentIpAsOffice?: boolean;
    };

    let activeDbUrl = resolveDatabaseUrl();
    if (databaseUrl && databaseUrl.trim()) {
      activeDbUrl = databaseUrl.trim();
      saveLocalDatabaseUrl(activeDbUrl);
    }

    if (!activeDbUrl) {
      return NextResponse.json(
        { error: "Please provide a valid Neon PostgreSQL Connection URL." },
        { status: 400 }
      );
    }

    // Create tables automatically if not yet created
    await ensureDatabaseSchema(activeDbUrl);

    const db = getDb();
    const existingAdmins = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, "ADMIN"))
      .limit(1);

    if (existingAdmins.length > 0) {
      return NextResponse.json(
        {
          error:
            "Super Admin is already initialized. Please sign in and use Admin Master Settings to modify configurations anytime.",
        },
        { status: 403 }
      );
    }

    if (!adminName?.trim() || !adminEmail?.trim() || !adminPassword || adminPassword.length < 6) {
      return NextResponse.json(
        { error: "Admin Name, Email, and Password (min 6 chars) are required." },
        { status: 400 }
      );
    }

    const clientIp = await getRequestIp();
    const passwordHash = await bcrypt.hash(adminPassword, 10);
    const { dateStr } = getLocalDateAndTime();

    const [createdAdmin] = await db
      .insert(users)
      .values({
        staffCode: "IAM-001",
        name: adminName.trim(),
        dob: adminDob || null,
        email: adminEmail.trim().toLowerCase(),
        mobileNumber: adminMobile?.trim() || "0000000000",
        passwordHash,
        role: "ADMIN",
        designation: "Managing Director / Super Admin",
        department: "Management",
        joiningDate: dateStr,
        defaultWfh: true,
        isActive: true,
        sessionVersion: 1,
      })
      .returning();

    const initialConfig = {
      ...DEFAULT_APP_CONFIG,
      companyName: companyName?.trim() || "Inspire Associates",
      officeIps: addCurrentIpAsOffice
        ? [{ ip: clientIp, label: "Main Office Wi-Fi" }]
        : [],
      leavePolicy: {
        ...DEFAULT_APP_CONFIG.leavePolicy,
        forwardingEmail: adminEmail.trim().toLowerCase(),
      },
    };

    await saveAppConfig(initialConfig);
    await getOrCreateJwtSecret();

    const token = await createSessionToken({
      userId: createdAdmin.id,
      role: "ADMIN",
      sessionVersion: 1,
    });
    await setSessionCookie(token);

    await logAudit({
      actorUserId: createdAdmin.id,
      category: "SETTINGS",
      severity: "INFO",
      actionTitle: "Initial System Setup Completed",
      message: `Super Admin "${createdAdmin.name}" (${createdAdmin.email}) initialized Inspire Associates Management.`,
      ipAddress: clientIp,
      metadata: { companyName: initialConfig.companyName, initialOfficeIp: clientIp },
    });

    return NextResponse.json({ ok: true, redirectTo: "/admin" });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to initialize system" },
      { status: 500 }
    );
  }
}
