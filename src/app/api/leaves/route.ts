import { after, NextResponse } from "next/server";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSchemaOnce } from "@/db/bootstrap";
import {
  attendanceLogs,
  leaveRequests,
  officeHolidays,
  users,
  type LeaveDurationCategory,
  type LeaveRequestType,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getAppConfig } from "@/lib/settings";
import { getRequestIp } from "@/lib/ip";
import { logAudit } from "@/lib/audit";
import { sendSystemEmail } from "@/lib/mail";
import { getLocalDateAndTime, parseHhMmToMinutes } from "@/lib/time";

function daysBetween(dateA: string, dateB: string): number {
  const a = new Date(`${dateA}T00:00:00Z`).getTime();
  const b = new Date(`${dateB}T00:00:00Z`).getTime();
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

function minutesToHhMm(mins: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(mins)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toNativeGmailHtml(plainText: string): string {
  return `<div dir="ltr">${escapeHtml(plainText).replace(/\r?\n/g, "<br>")}</div>`;
}

function buildLeaveMessageIds(leaveId: number) {
  return {
    adminMsgId: `<leave-${leaveId}-admin@inspire-associate.com>`,
    staffMsgId: `<leave-${leaveId}-staff@inspire-associate.com>`,
  };
}

function countWorkingLeaveDays(
  startDate: string,
  endDate: string,
  holidaySet: Set<string>,
  excludeSundays: boolean
): { workingDays: number; excludedHolidays: number; excludedSundays: number } {
  const startMs = new Date(`${startDate}T00:00:00Z`).getTime();
  const endMs = new Date(`${endDate}T00:00:00Z`).getTime();
  let workingDays = 0;
  let excludedHolidays = 0;
  let excludedSundays = 0;

  for (let ms = startMs; ms <= endMs; ms += 86400000) {
    const d = new Date(ms);
    const iso = d.toISOString().slice(0, 10);
    const isSunday = d.getUTCDay() === 0;
    if (excludeSundays && isSunday) {
      excludedSundays += 1;
      continue;
    }
    if (holidaySet.has(iso)) {
      excludedHolidays += 1;
      continue;
    }
    workingDays += 1;
  }

  return { workingDays, excludedHolidays, excludedSundays };
}

export interface UserLeaveBalanceSummary {
  year: string;
  paidQuota: number;
  paidUsed: number;
  paidRemaining: number;
  sickQuota: number;
  sickUsed: number;
  sickRemaining: number;
  monthlyPermissionLimit: number;
  permissionsUsedThisMonth: number;
}

function computeLeaveBalanceForUser(
  userLeaves: (typeof leaveRequests.$inferSelect)[],
  todayStr: string,
  policy: {
    annualPaidLeaveQuota: number;
    annualSickLeaveQuota: number;
    monthlyPermissionLimitCount: number;
  }
): UserLeaveBalanceSummary {
  const yearPrefix = todayStr.slice(0, 4);
  const monthPrefix = todayStr.slice(0, 7);

  let paidUsed = 0;
  let sickUsed = 0;
  let permissionsUsedThisMonth = 0;

  for (const lv of userLeaves) {
    if (lv.status !== "APPROVED") continue;
    if (!lv.startDate.startsWith(yearPrefix)) continue;

    if (lv.leaveType === "PERMISSION" || lv.durationCategory.startsWith("PERMISSION")) {
      if (lv.startDate.startsWith(monthPrefix)) {
        permissionsUsedThisMonth += 1;
      }
    } else if (lv.leaveType === "HALF_DAY" || lv.durationCategory.startsWith("HALF_DAY")) {
      paidUsed += 0.5;
    } else if (lv.leaveType === "SICK_EMERGENCY") {
      sickUsed += lv.totalDays;
    } else {
      paidUsed += lv.totalDays;
    }
  }

  return {
    year: yearPrefix,
    paidQuota: policy.annualPaidLeaveQuota,
    paidUsed,
    paidRemaining: Math.max(0, Number((policy.annualPaidLeaveQuota - paidUsed).toFixed(1))),
    sickQuota: policy.annualSickLeaveQuota,
    sickUsed,
    sickRemaining: Math.max(0, policy.annualSickLeaveQuota - sickUsed),
    monthlyPermissionLimit: policy.monthlyPermissionLimitCount,
    permissionsUsedThisMonth,
  };
}

export async function GET(req: Request) {
  const sessionUser = await getCurrentUser();
  if (!sessionUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await ensureSchemaOnce();
  const { searchParams } = new URL(req.url);
  const allFlag = searchParams.get("all") === "1" && sessionUser.role === "ADMIN";

  const db = getDb();
  const config = await getAppConfig();
  const { dateStr: todayStr } = getLocalDateAndTime(new Date(), config.timezone);

  const [rows, staffList, holidays] = await Promise.all([
    allFlag
      ? db.select().from(leaveRequests).orderBy(desc(leaveRequests.createdAt))
      : db
          .select()
          .from(leaveRequests)
          .where(eq(leaveRequests.userId, sessionUser.id))
          .orderBy(desc(leaveRequests.createdAt)),
    db
      .select({
        id: users.id,
        name: users.name,
        staffCode: users.staffCode,
        email: users.email,
        designation: users.designation,
      })
      .from(users),
    db.select().from(officeHolidays).orderBy(asc(officeHolidays.date)),
  ]);

  const userMap = new Map(staffList.map((u) => [u.id, u]));
  const enriched = rows.map((r) => ({
    ...r,
    staff: userMap.get(r.userId) ?? null,
    reviewer: r.reviewedBy ? userMap.get(r.reviewedBy) ?? null : null,
  }));

  const leaveBalance = computeLeaveBalanceForUser(
    allFlag ? rows.filter((r) => r.userId === sessionUser.id) : rows,
    todayStr,
    config.leavePolicy
  );

  const balancesByUser: Record<number, UserLeaveBalanceSummary> = {};
  if (allFlag) {
    const grouped = new Map<number, (typeof leaveRequests.$inferSelect)[]>();
    for (const r of rows) {
      const list = grouped.get(r.userId) ?? [];
      list.push(r);
      grouped.set(r.userId, list);
    }
    for (const u of staffList) {
      balancesByUser[u.id] = computeLeaveBalanceForUser(
        grouped.get(u.id) ?? [],
        todayStr,
        config.leavePolicy
      );
    }
  }

  return NextResponse.json({
    leaves: enriched,
    holidays,
    leaveBalance,
    balancesByUser,
    leavePolicy: config.leavePolicy,
    todayStr,
  });
}

export async function POST(req: Request) {
  const sessionUser = await getCurrentUser();
  if (!sessionUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await ensureSchemaOnce();
  const ip = await getRequestIp();
  const db = getDb();
  const config = await getAppConfig();
  const { dateStr: todayStr } = getLocalDateAndTime(new Date(), config.timezone);

  try {
    const body = await req.json();
    const { action } = body as { action: string };

    if (action === "APPLY_LEAVE") {
      const {
        leaveType,
        durationCategory = "FULL_DAY",
        permissionWindow,
        startDate,
        endDate,
        subject,
        reason,
      } = body as {
        leaveType: LeaveRequestType;
        durationCategory?: LeaveDurationCategory;
        permissionWindow?: string;
        startDate: string;
        endDate?: string;
        subject: string;
        reason: string;
      };

      const isSingleDayMode =
        leaveType === "HALF_DAY" ||
        leaveType === "PERMISSION" ||
        durationCategory !== "FULL_DAY";

      const resolvedEndDate = isSingleDayMode ? startDate : endDate || startDate;

      if (!startDate || !resolvedEndDate || !subject?.trim() || !reason?.trim()) {
        return NextResponse.json(
          { error: "Date, Subject, and Reason are required." },
          { status: 400 }
        );
      }

      if (resolvedEndDate < startDate) {
        return NextResponse.json(
          { error: "End Date cannot be earlier than Start Date." },
          { status: 400 }
        );
      }

      const advanceDays = daysBetween(todayStr, startDate);
      const minDays = config.leavePolicy.advanceNoticeDays;

      if (leaveType === "PLANNED" && durationCategory === "FULL_DAY" && advanceDays < minDays) {
        return NextResponse.json(
          {
            error: `Planned Full-Day Leave requires at least ${minDays} days prior notice. For urgent medical situations, Half-Day, or Short Permission, choose the appropriate request type.`,
          },
          { status: 400 }
        );
      }

      if (
        leaveType === "SICK_EMERGENCY" &&
        !config.leavePolicy.allowSameDayEmergency &&
        advanceDays < minDays
      ) {
        return NextResponse.json(
          { error: `All leaves require ${minDays} days prior notice per Admin policy.` },
          { status: 400 }
        );
      }

      const allHolidays = await db.select().from(officeHolidays);
      const holidaySet = new Set(allHolidays.map((h) => h.date));

      let totalDays = 1;
      let permissionMinutes = 0;
      let resolvedWindow: string | null = permissionWindow?.trim() || null;
      let categoryLabel = "Planned Full-Day Leave";

      if (leaveType === "HALF_DAY" || durationCategory.startsWith("HALF_DAY")) {
        totalDays = 1; // Tracked as 0.5 day in balance
        permissionMinutes = Math.round(config.shift.requiredNetMinutes / 2);
        const isFirstHalf = durationCategory === "HALF_DAY_FIRST";
        resolvedWindow = resolvedWindow || (isFirstHalf ? "First Half" : "Second Half");
        categoryLabel = `Half-Day Leave (${resolvedWindow})`;
      } else if (leaveType === "PERMISSION" || durationCategory.startsWith("PERMISSION")) {
        totalDays = 0;
        permissionMinutes = durationCategory === "PERMISSION_2H" ? 120 : 60;
        const hrsLabel = permissionMinutes === 120 ? "2 Hours" : "1 Hour";
        resolvedWindow = resolvedWindow ? `${hrsLabel} — ${resolvedWindow}` : hrsLabel;
        categoryLabel = `Short Permission (${resolvedWindow})`;
      } else {
        const calc = countWorkingLeaveDays(
          startDate,
          resolvedEndDate,
          holidaySet,
          config.leavePolicy.excludeSundaysInLeave
        );
        if (calc.workingDays <= 0) {
          return NextResponse.json(
            {
              error:
                "Selected dates fall entirely on Sundays or Official Holidays — no leave deduction needed!",
            },
            { status: 400 }
          );
        }
        totalDays = calc.workingDays;
        categoryLabel =
          leaveType === "SICK_EMERGENCY"
            ? "Emergency / Sick Leave"
            : "Planned Full-Day Leave";
      }

      const durationDisplay =
        leaveType === "PERMISSION"
          ? `${permissionMinutes === 120 ? "2 Hours" : "1 Hour"} on ${startDate}${
              permissionWindow?.trim() ? ` (${permissionWindow.trim()})` : ""
            }`
          : leaveType === "HALF_DAY"
          ? `0.5 Day (${resolvedWindow}) on ${startDate}`
          : `${startDate} to ${resolvedEndDate} (${totalDays} working day${
              totalDays > 1 ? "s" : ""
            })`;

      // Pure user-composed message body — no hardcoded salutation, no hardcoded ending, no card boxes!
      const cleanSubject = subject.trim();
      const cleanBody = reason.trim();

      const [created] = await db
        .insert(leaveRequests)
        .values({
          userId: sessionUser.id,
          leaveType,
          durationCategory,
          permissionMinutes,
          permissionWindow: resolvedWindow,
          startDate,
          endDate: resolvedEndDate,
          totalDays,
          subject: cleanSubject,
          letterBody: cleanBody,
          status: "PENDING",
        })
        .returning();

      await logAudit({
        actorUserId: sessionUser.id,
        category: "LEAVE",
        severity: leaveType === "SICK_EMERGENCY" ? "WARNING" : "INFO",
        actionTitle: `${categoryLabel} Submitted`,
        message: `${sessionUser.name} requested ${categoryLabel} (${durationDisplay}): "${cleanSubject}".`,
        ipAddress: ip,
      });

      const { adminMsgId, staffMsgId } = buildLeaveMessageIds(created.id);
      const hrEmail = config.leavePolicy.forwardingEmail?.trim() || "";
      const isSameInbox =
        Boolean(hrEmail) &&
        Boolean(sessionUser.email) &&
        hrEmail.toLowerCase() === sessionUser.email.trim().toLowerCase();
      const nativeHtml = toNativeGmailHtml(cleanBody);

      after(async () => {
        if (hrEmail) {
          await sendSystemEmail({
            to: hrEmail,
            fromName: sessionUser.name,
            replyTo: sessionUser.email,
            messageId: adminMsgId,
            subject: cleanSubject,
            text: cleanBody,
            html: nativeHtml,
            actorUserId: sessionUser.id,
            contextLabel: "Leave/Permission Forward to Admin",
          });
        }

        if (sessionUser.email && !isSameInbox) {
          await sendSystemEmail({
            to: sessionUser.email,
            fromName: sessionUser.name,
            messageId: staffMsgId,
            subject: cleanSubject,
            text: cleanBody,
            html: nativeHtml,
            actorUserId: sessionUser.id,
            targetUserId: sessionUser.id,
            contextLabel: "Leave/Permission Submission Copy to Staff",
          });
        }
      });

      return NextResponse.json({ ok: true, leave: created });
    }

    if (action === "REVIEW_LEAVE") {
      if (sessionUser.role !== "ADMIN") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      const { leaveId, decision, adminRemarks } = body as {
        leaveId: number;
        decision: "APPROVED" | "REJECTED";
        adminRemarks?: string;
      };

      const [leave] = await db
        .select()
        .from(leaveRequests)
        .where(eq(leaveRequests.id, Number(leaveId)))
        .limit(1);

      if (!leave) {
        return NextResponse.json({ error: "Leave request not found" }, { status: 404 });
      }

      const [staff] = await db
        .select()
        .from(users)
        .where(eq(users.id, leave.userId))
        .limit(1);

      await db
        .update(leaveRequests)
        .set({
          status: decision,
          adminRemarks: adminRemarks?.trim() || null,
          reviewedBy: sessionUser.id,
        })
        .where(eq(leaveRequests.id, leave.id));

      // Automatically adjust active attendance target if a Half-Day or Permission is APPROVED!
      if (
        decision === "APPROVED" &&
        leave.permissionMinutes > 0
      ) {
        const [existingAtt] = await db
          .select()
          .from(attendanceLogs)
          .where(
            and(
              eq(attendanceLogs.userId, leave.userId),
              eq(attendanceLogs.date, leave.startDate)
            )
          )
          .limit(1);

        if (existingAtt && !existingAtt.checkOutTime) {
          const nextReqMins = Math.max(
            60,
            config.shift.requiredNetMinutes - leave.permissionMinutes
          );
          const baseMinOut = parseHhMmToMinutes(config.shift.minCheckoutTime);
          const nextMinOut =
            leave.durationCategory === "HALF_DAY_FIRST"
              ? config.shift.minCheckoutTime
              : minutesToHhMm(baseMinOut - leave.permissionMinutes);

          await db
            .update(attendanceLogs)
            .set({
              requiredNetMinutes: nextReqMins,
              minCheckoutTime: nextMinOut,
            })
            .where(eq(attendanceLogs.id, existingAtt.id));
        }
      }

      await logAudit({
        actorUserId: sessionUser.id,
        targetUserId: leave.userId,
        category: "LEAVE",
        severity: decision === "REJECTED" ? "WARNING" : "INFO",
        actionTitle: `Request ${decision} (${leave.leaveType})`,
        message: `Admin "${sessionUser.name}" ${decision.toLowerCase()} ${
          staff?.name ?? "Staff"
        }'s ${leave.leaveType} (${leave.startDate}).`,
        ipAddress: ip,
        metadata: { decision, adminRemarks },
      });

      if (staff) {
        const replySubject = /^re:/i.test(leave.subject.trim())
          ? leave.subject.trim()
          : `Re: ${leave.subject.trim()}`;
        const { adminMsgId, staffMsgId } = buildLeaveMessageIds(leave.id);
        const hrEmail = config.leavePolicy.forwardingEmail?.trim() || "";
        const isSameInbox =
          Boolean(hrEmail) &&
          hrEmail.toLowerCase() === staff.email.trim().toLowerCase();

        const statusWord = decision === "APPROVED" ? "Approved" : "Rejected";
        const trimmedRemarks = adminRemarks?.trim();
        const replyText = trimmedRemarks
          ? `${trimmedRemarks}\n\nStatus: ${statusWord}`
          : `Hi ${staff.name},\n\nYour request has been ${statusWord.toLowerCase()}.`;
        const replyHtml = toNativeGmailHtml(replyText);

        after(async () => {
          await sendSystemEmail({
            to: staff.email,
            fromName: sessionUser.name,
            inReplyTo: isSameInbox ? adminMsgId : staffMsgId,
            references: [staffMsgId, adminMsgId],
            subject: replySubject,
            text: replyText,
            html: replyHtml,
            actorUserId: sessionUser.id,
            targetUserId: staff.id,
            contextLabel: `Leave ${decision} Reply to Staff`,
          });

          if (hrEmail && !isSameInbox) {
            await sendSystemEmail({
              to: hrEmail,
              fromName: sessionUser.name,
              inReplyTo: adminMsgId,
              references: [adminMsgId],
              subject: replySubject,
              text: replyText,
              html: replyHtml,
              actorUserId: sessionUser.id,
              targetUserId: staff.id,
              contextLabel: `Leave ${decision} Thread Copy to Admin`,
            });
          }
        });
      }

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown leave action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Leave operation failed" },
      { status: 500 }
    );
  }
}
