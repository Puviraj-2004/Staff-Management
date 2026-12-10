import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq, asc, desc } from "drizzle-orm";
import { getDb } from "@/db";
import { users, staffExperiences } from "@/db/schema";
import { getCurrentUser, invalidateUserSessionCache } from "@/lib/auth";
import { getAppConfig, saveAppConfig } from "@/lib/settings";
import { getRequestIp } from "@/lib/ip";
import { logAudit } from "@/lib/audit";
import { getLocalDateAndTime } from "@/lib/time";

export async function GET() {
  const sessionUser = await getCurrentUser();
  if (!sessionUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  const config = await getAppConfig();
  const { dateStr: todayStr } = getLocalDateAndTime(new Date(), config.timezone);

  const [allUsers, allExp] = await Promise.all([
    db
      .select({
        id: users.id,
        staffCode: users.staffCode,
        name: users.name,
        dob: users.dob,
        email: users.email,
        mobileNumber: users.mobileNumber,
        role: users.role,
        designation: users.designation,
        department: users.department,
        joiningDate: users.joiningDate,
        managerId: users.managerId,
        defaultWfh: users.defaultWfh,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(asc(users.id)),
    db.select().from(staffExperiences).orderBy(desc(staffExperiences.startDate)),
  ]);

  const todayWfhUserIds = config.wfhDateOverrides[todayStr] ?? [];

  const staff = allUsers.map((u) => ({
    ...u,
    wfhTodayOverride: todayWfhUserIds.includes(u.id),
    effectiveWfhToday: u.defaultWfh || todayWfhUserIds.includes(u.id),
    experiences: allExp.filter((e) => e.userId === u.id),
  }));

  return NextResponse.json({ staff, todayStr });
}

export async function POST(req: Request) {
  const sessionUser = await getCurrentUser();
  if (!sessionUser || sessionUser.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ip = await getRequestIp();
  const db = getDb();

  try {
    const body = await req.json();
    const { action } = body as { action: string };

    if (action === "CREATE_STAFF") {
      const {
        staffCode,
        name,
        dob,
        email,
        mobileNumber,
        password,
        role,
        designation,
        department,
        joiningDate,
        managerId,
        defaultWfh,
      } = body as {
        staffCode?: string;
        name: string;
        dob?: string;
        email: string;
        mobileNumber: string;
        password: string;
        role?: "ADMIN" | "STAFF";
        designation: string;
        department?: string;
        joiningDate: string;
        managerId?: number | null;
        defaultWfh?: boolean;
      };

      if (!name?.trim() || !email?.trim() || !mobileNumber?.trim() || !password || password.length < 6) {
        return NextResponse.json(
          { error: "Name, Email, Mobile Number, and Password (min 6 chars) are required." },
          { status: 400 }
        );
      }

      const existingAll = await db
        .select({ id: users.id, staffCode: users.staffCode })
        .from(users);
      const usedCodes = new Set(existingAll.map((u) => u.staffCode.toUpperCase()));
      let nextNum =
        existingAll.reduce((max, u) => {
          const match = u.staffCode.match(/(\d+)$/);
          const codeNum = match ? Number(match[1]) : 0;
          return Math.max(max, u.id, codeNum);
        }, 0) + 1;

      let generatedCode = `IAM-${String(nextNum).padStart(3, "0")}`;
      while (usedCodes.has(generatedCode)) {
        nextNum += 1;
        generatedCode = `IAM-${String(nextNum).padStart(3, "0")}`;
      }

      const finalCode = staffCode?.trim().toUpperCase() || generatedCode;

      const passwordHash = await bcrypt.hash(password, 10);
      const config = await getAppConfig();

      const [created] = await db
        .insert(users)
        .values({
          staffCode: finalCode,
          name: name.trim(),
          dob: dob || null,
          email: email.trim().toLowerCase(),
          mobileNumber: mobileNumber.trim(),
          passwordHash,
          role: role === "ADMIN" ? "ADMIN" : "STAFF",
          designation: designation?.trim() || "Associate",
          department: department?.trim() || "General",
          joiningDate: joiningDate || getLocalDateAndTime().dateStr,
          managerId: managerId ? Number(managerId) : null,
          defaultWfh: Boolean(defaultWfh),
          isActive: true,
          sessionVersion: 1,
        })
        .returning();

      // Seed initial Internal Role entry on Staff Work Tree
      await db.insert(staffExperiences).values({
        userId: created.id,
        type: "INTERNAL_ROLE",
        organizationName: config.companyName,
        roleTitle: created.designation,
        startDate: created.joiningDate,
        description: `Joined as ${created.designation}`,
      });

      await logAudit({
        actorUserId: sessionUser.id,
        targetUserId: created.id,
        category: "STAFF",
        severity: "INFO",
        actionTitle: "New Staff Account Created",
        message: `Created ${created.role} "${created.name}" (${created.staffCode}) — ${created.designation}.`,
        ipAddress: ip,
        metadata: { email: created.email, mobileNumber: created.mobileNumber, dob: created.dob },
      });

      return NextResponse.json({ ok: true, user: created });
    }

    if (action === "UPDATE_STAFF") {
      const {
        id,
        name,
        dob,
        email,
        mobileNumber,
        role,
        designation,
        department,
        joiningDate,
        managerId,
        defaultWfh,
        isActive,
      } = body;

      const [target] = await db.select().from(users).where(eq(users.id, Number(id))).limit(1);
      if (!target) {
        return NextResponse.json({ error: "Staff not found" }, { status: 404 });
      }

      const nextSessionVer =
        isActive === false && target.isActive ? target.sessionVersion + 1 : target.sessionVersion;

      await db
        .update(users)
        .set({
          name: name?.trim() ?? target.name,
          dob: dob === "" ? null : dob ?? target.dob,
          email: email?.trim().toLowerCase() ?? target.email,
          mobileNumber: mobileNumber?.trim() ?? target.mobileNumber,
          role: role ?? target.role,
          designation: designation?.trim() ?? target.designation,
          department: department?.trim() ?? target.department,
          joiningDate: joiningDate ?? target.joiningDate,
          managerId: managerId === null || managerId === "" ? null : Number(managerId),
          defaultWfh: typeof defaultWfh === "boolean" ? defaultWfh : target.defaultWfh,
          isActive: typeof isActive === "boolean" ? isActive : target.isActive,
          sessionVersion: nextSessionVer,
        })
        .where(eq(users.id, target.id));

      invalidateUserSessionCache(target.id);

      await logAudit({
        actorUserId: sessionUser.id,
        targetUserId: target.id,
        category: "STAFF",
        severity: isActive === false ? "WARNING" : "INFO",
        actionTitle: "Staff Profile Updated",
        message: `Updated details for "${name ?? target.name}" (${target.staffCode}). Active: ${isActive ?? target.isActive}, Permanent WFH: ${defaultWfh ?? target.defaultWfh}.`,
        ipAddress: ip,
      });

      return NextResponse.json({ ok: true });
    }

    if (action === "RESET_PASSWORD") {
      const { userId, newPassword } = body as { userId: number; newPassword: string };
      if (!newPassword || newPassword.length < 6) {
        return NextResponse.json(
          { error: "New password must be at least 6 characters." },
          { status: 400 }
        );
      }
      const [target] = await db.select().from(users).where(eq(users.id, Number(userId))).limit(1);
      if (!target) {
        return NextResponse.json({ error: "Staff not found" }, { status: 404 });
      }
      const passwordHash = await bcrypt.hash(newPassword, 10);
      await db
        .update(users)
        .set({ passwordHash, sessionVersion: target.sessionVersion + 1 })
        .where(eq(users.id, target.id));

      invalidateUserSessionCache(target.id);

      await logAudit({
        actorUserId: sessionUser.id,
        targetUserId: target.id,
        category: "AUTH",
        severity: "WARNING",
        actionTitle: "Admin Reset Staff Password",
        message: `Admin "${sessionUser.name}" reset password for "${target.name}" (${target.staffCode}) and revoked previous active sessions.`,
        ipAddress: ip,
      });

      return NextResponse.json({ ok: true });
    }

    if (action === "TOGGLE_DATE_WFH") {
      const { userId, date, enabled } = body as {
        userId: number;
        date?: string;
        enabled: boolean;
      };
      const config = await getAppConfig();
      const targetDate = date || getLocalDateAndTime(new Date(), config.timezone).dateStr;
      const currentList = config.wfhDateOverrides[targetDate] ?? [];
      const nextList = enabled
        ? Array.from(new Set([...currentList, Number(userId)]))
        : currentList.filter((id) => id !== Number(userId));

      const nextOverrides = { ...config.wfhDateOverrides, [targetDate]: nextList };
      await saveAppConfig({ ...config, wfhDateOverrides: nextOverrides });

      const [target] = await db.select().from(users).where(eq(users.id, Number(userId))).limit(1);

      await logAudit({
        actorUserId: sessionUser.id,
        targetUserId: Number(userId),
        category: "ATTENDANCE",
        severity: "INFO",
        actionTitle: enabled ? "Work From Home Enabled" : "Work From Home Disabled",
        message: `Admin "${sessionUser.name}" ${enabled ? "enabled" : "disabled"} WFH for "${target?.name ?? userId}" on ${targetDate}.`,
        ipAddress: ip,
        metadata: { date: targetDate, enabled },
      });

      return NextResponse.json({ ok: true });
    }

    if (action === "ADD_EXPERIENCE") {
      const { userId, type, organizationName, roleTitle, startDate, endDate, description } =
        body as {
          userId: number;
          type: "INTERNAL_ROLE" | "PAST_COMPANY";
          organizationName: string;
          roleTitle: string;
          startDate: string;
          endDate?: string;
          description?: string;
        };

      if (!organizationName?.trim() || !roleTitle?.trim() || !startDate) {
        return NextResponse.json(
          { error: "Organization, Role Title, and Start Date are required." },
          { status: 400 }
        );
      }

      await db.insert(staffExperiences).values({
        userId: Number(userId),
        type,
        organizationName: organizationName.trim(),
        roleTitle: roleTitle.trim(),
        startDate,
        endDate: endDate || null,
        description: description?.trim() || null,
      });

      await logAudit({
        actorUserId: sessionUser.id,
        targetUserId: Number(userId),
        category: "STAFF",
        severity: "INFO",
        actionTitle: "Experience / Career Line Added",
        message: `Added ${type === "INTERNAL_ROLE" ? "Internal Role" : "Past Experience"} "${roleTitle}" at "${organizationName}".`,
        ipAddress: ip,
      });

      return NextResponse.json({ ok: true });
    }

    if (action === "DELETE_EXPERIENCE") {
      const { experienceId } = body as { experienceId: number };
      await db.delete(staffExperiences).where(eq(staffExperiences.id, Number(experienceId)));
      await logAudit({
        actorUserId: sessionUser.id,
        category: "STAFF",
        severity: "INFO",
        actionTitle: "Experience Entry Removed",
        message: `Removed experience timeline record #${experienceId}.`,
        ipAddress: ip,
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Staff operation failed" },
      { status: 500 }
    );
  }
}
