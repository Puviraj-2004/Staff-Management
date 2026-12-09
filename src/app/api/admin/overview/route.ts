import { NextResponse } from "next/server";
import { and, desc, eq, gte, inArray, isNull, lt, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSchemaOnce } from "@/db/bootstrap";
import {
  attendanceLogs,
  breakLogs,
  leaveRequests,
  users,
  wfhRequests,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getAppConfig } from "@/lib/settings";
import { evaluateCheckoutEligibility, getLocalDateAndTime } from "@/lib/time";

export async function GET(req: Request) {
  const sessionUser = await getCurrentUser();
  if (!sessionUser || sessionUser.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await ensureSchemaOnce();
  const { searchParams } = new URL(req.url);
  const config = await getAppConfig();
  const now = new Date();
  const { dateStr: todayStr } = getLocalDateAndTime(now, config.timezone);

  const dateFrom = searchParams.get("dateFrom") || todayStr;
  const dateTo = searchParams.get("dateTo") || todayStr;

  const db = getDb();

  const [
    allStaff,
    rangeAttendance,
    todayAttendance,
    pendingLeaves,
    approvedLeavesToday,
    missedRegularizations,
    pendingWfhRows,
    approvedWfhTodayRows,
  ] = await Promise.all([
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
        defaultWfh: users.defaultWfh,
        isActive: users.isActive,
      })
      .from(users),
    db
      .select()
      .from(attendanceLogs)
      .where(and(gte(attendanceLogs.date, dateFrom), lte(attendanceLogs.date, dateTo)))
      .orderBy(desc(attendanceLogs.date), desc(attendanceLogs.checkInTime)),
    db.select().from(attendanceLogs).where(eq(attendanceLogs.date, todayStr)),
    db.select({ id: leaveRequests.id }).from(leaveRequests).where(eq(leaveRequests.status, "PENDING")),
    db
      .select({
        userId: leaveRequests.userId,
        leaveType: leaveRequests.leaveType,
        durationCategory: leaveRequests.durationCategory,
        permissionWindow: leaveRequests.permissionWindow,
      })
      .from(leaveRequests)
      .where(
        and(
          eq(leaveRequests.status, "APPROVED"),
          lte(leaveRequests.startDate, todayStr),
          gte(leaveRequests.endDate, todayStr)
        )
      ),
    db
      .select()
      .from(attendanceLogs)
      .where(
        and(
          lt(attendanceLogs.date, todayStr),
          isNull(attendanceLogs.checkOutTime),
          eq(attendanceLogs.regularizationStatus, "PENDING")
        )
      )
      .orderBy(desc(attendanceLogs.date)),
    db
      .select()
      .from(wfhRequests)
      .where(eq(wfhRequests.status, "PENDING"))
      .orderBy(desc(wfhRequests.createdAt)),
    db
      .select({ userId: wfhRequests.userId })
      .from(wfhRequests)
      .where(
        and(eq(wfhRequests.date, todayStr), eq(wfhRequests.status, "APPROVED"))
      ),
  ]);

  const combinedAttIds = Array.from(
    new Set([...rangeAttendance.map((a) => a.id), ...todayAttendance.map((a) => a.id)])
  );

  const relevantBreaks =
    combinedAttIds.length > 0
      ? await db
          .select()
          .from(breakLogs)
          .where(inArray(breakLogs.attendanceId, combinedAttIds))
      : [];

  const breaksByAttId = new Map<number, (typeof breakLogs.$inferSelect)[]>();
  for (const b of relevantBreaks) {
    const arr = breaksByAttId.get(b.attendanceId) ?? [];
    arr.push(b);
    breaksByAttId.set(b.attendanceId, arr);
  }

  const staffMap = new Map(allStaff.map((s) => [s.id, s]));
  const todayWfhIds = new Set([
    ...(config.wfhDateOverrides[todayStr] ?? []),
    ...approvedWfhTodayRows.map((w) => w.userId),
  ]);

  const fullLeaveUserIds = new Set(
    approvedLeavesToday
      .filter((l) => l.durationCategory === "FULL_DAY")
      .map((l) => l.userId)
  );
  const partialReliefByUser = new Map<number, string>();
  for (const l of approvedLeavesToday) {
    if (l.durationCategory !== "FULL_DAY") {
      partialReliefByUser.set(
        l.userId,
        l.permissionWindow ||
          (l.leaveType === "HALF_DAY" ? "Half-Day" : "Permission")
      );
    }
  }

  const todayAttByUser = new Map(todayAttendance.map((a) => [a.userId, a]));

  const liveBoard = allStaff
    .filter((s) => s.isActive)
    .map((s) => {
      const att = todayAttByUser.get(s.id) ?? null;
      const breaks = att ? breaksByAttId.get(att.id) ?? [] : [];
      const activeBreak = breaks.find((b) => !b.endTime) ?? null;
      const liveBreakMins = activeBreak
        ? Math.max(0, Math.floor((now.getTime() - new Date(activeBreak.startTime).getTime()) / 60000))
        : 0;
      const completedBreakMins = breaks
        .filter((b) => Boolean(b.endTime))
        .reduce((acc, b) => acc + b.actualMinutes, 0);

      const liveCalc = att
        ? evaluateCheckoutEligibility({
            checkInTime: new Date(att.checkInTime),
            now: att.checkOutTime ? new Date(att.checkOutTime) : now,
            totalBreakMinutes: completedBreakMins + liveBreakMins,
            hasActiveBreak: Boolean(activeBreak),
            requiredNetMinutes: att.requiredNetMinutes,
            minCheckoutTime: att.minCheckoutTime,
            timeZone: config.timezone,
          })
        : null;

      let liveStatus:
        | "ON_BREAK"
        | "WORKING"
        | "CHECKED_OUT"
        | "ON_LEAVE"
        | "NOT_CHECKED_IN" = "NOT_CHECKED_IN";

      if (att) {
        if (att.checkOutTime) liveStatus = "CHECKED_OUT";
        else if (activeBreak) liveStatus = "ON_BREAK";
        else liveStatus = "WORKING";
      } else if (fullLeaveUserIds.has(s.id)) {
        liveStatus = "ON_LEAVE";
      }

      const isBirthdayToday = s.dob ? s.dob.slice(5) === todayStr.slice(5) : false;

      return {
        staff: s,
        liveStatus,
        isWfhToday: s.defaultWfh || todayWfhIds.has(s.id),
        partialReliefLabel: partialReliefByUser.get(s.id) ?? null,
        isBirthdayToday,
        attendance: att,
        breaks,
        activeBreak,
        netWorkedMinutes: liveCalc?.netWorkedMinutes ?? 0,
        totalBreakMinutes: completedBreakMins + liveBreakMins,
        hasBreakAlert:
          Boolean(att?.hasBreakAlert) ||
          (activeBreak ? liveBreakMins > activeBreak.allowedMinutes : false),
      };
    });

  const reportRows = rangeAttendance.map((a) => {
    const breaks = breaksByAttId.get(a.id) ?? [];
    const lunchMins = breaks
      .filter((b) => b.breakType === "LUNCH")
      .reduce((acc, b) => acc + b.actualMinutes, 0);
    const teaMins = breaks
      .filter((b) => b.breakType === "TEA")
      .reduce((acc, b) => acc + b.actualMinutes, 0);

    return {
      ...a,
      staff: staffMap.get(a.userId) ?? null,
      breaks,
      lunchMins,
      teaMins,
    };
  });

  const pendingRegularizations = missedRegularizations.map((r) => ({
    ...r,
    staff: staffMap.get(r.userId) ?? null,
  }));

  const pendingWfhRequests = pendingWfhRows.map((w) => ({
    ...w,
    staff: staffMap.get(w.userId) ?? null,
  }));

  return NextResponse.json({
    todayStr,
    companyName: config.companyName,
    shift: config.shift,
    breaksConfig: config.breaks,
    pendingLeavesCount: pendingLeaves.length,
    pendingRegularizations,
    pendingWfhRequests,
    liveBoard,
    reportRows,
  });
}
