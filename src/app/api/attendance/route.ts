import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, getSql } from "@/db";
import { ensureSchemaOnce } from "@/db/bootstrap";
import {
  attendanceLogs,
  breakLogs,
  leaveRequests,
  tasks,
  users,
  wfhRequests,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getAppConfig } from "@/lib/settings";
import { getRequestIp, isAllowedOfficeIp } from "@/lib/ip";
import { logAudit } from "@/lib/audit";
import { sendSystemEmail } from "@/lib/mail";
import {
  evaluateCheckoutEligibility,
  formatHhMm12Hour,
  formatMinutesToDuration,
  getLocalDateAndTime,
  parseHhMmToMinutes,
} from "@/lib/time";

function minutesToHhMm(mins: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(mins)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

interface ApprovedReliefItem {
  id: number;
  leaveType: string;
  durationCategory: string;
  permissionMinutes: number;
  permissionWindow: string | null;
}

function resolveEffectiveShiftWithReliefs(
  baseRequiredNetMinutes: number,
  baseMinCheckoutTime: string,
  reliefs: ApprovedReliefItem[]
): { requiredNetMinutes: number; minCheckoutTime: string; totalReliefMinutes: number } {
  const totalReliefMinutes = reliefs.reduce(
    (acc, r) => acc + Math.max(0, Number(r.permissionMinutes) || 0),
    0
  );
  if (totalReliefMinutes <= 0) {
    return {
      requiredNetMinutes: baseRequiredNetMinutes,
      minCheckoutTime: baseMinCheckoutTime,
      totalReliefMinutes: 0,
    };
  }

  const requiredNetMinutes = Math.max(60, baseRequiredNetMinutes - totalReliefMinutes);
  const earlyExitReliefMins = reliefs
    .filter((r) => r.durationCategory !== "HALF_DAY_FIRST")
    .reduce((acc, r) => acc + Math.max(0, Number(r.permissionMinutes) || 0), 0);

  const minCheckoutTime =
    earlyExitReliefMins > 0
      ? minutesToHhMm(parseHhMmToMinutes(baseMinCheckoutTime) - earlyExitReliefMins)
      : baseMinCheckoutTime;

  return { requiredNetMinutes, minCheckoutTime, totalReliefMinutes };
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await ensureSchemaOnce();
  const config = await getAppConfig();
  const clientIp = await getRequestIp();
  const { dateStr: todayStr } = getLocalDateAndTime(new Date(), config.timezone);

  const ipCheck = isAllowedOfficeIp(clientIp, config.officeIps, config.enforceWifiIp);

  // Single combined SQL round-trip for Neon Free Tier speed!
  const sql = getSql();
  const resultRows = (await sql`
    SELECT
      (
        SELECT COALESCE(json_agg(row_to_json(r)), '[]'::json)
        FROM (
          SELECT
            id,
            user_id AS "userId",
            date::text AS date,
            mode,
            check_in_time AS "checkInTime",
            check_in_ip AS "checkInIp",
            check_out_time AS "checkOutTime",
            check_out_ip AS "checkOutIp",
            required_net_minutes AS "requiredNetMinutes",
            min_checkout_time AS "minCheckoutTime",
            total_break_minutes AS "totalBreakMinutes",
            net_worked_minutes AS "netWorkedMinutes",
            has_break_alert AS "hasBreakAlert",
            early_exit_flag AS "earlyExitFlag",
            early_exit_reason AS "earlyExitReason",
            daily_work_summary AS "dailyWorkSummary",
            regularization_status AS "regularizationStatus",
            requested_checkout_time AS "requestedCheckoutTime",
            regularization_reason AS "regularizationReason",
            regularization_admin_remarks AS "regularizationAdminRemarks"
          FROM attendance_logs
          WHERE user_id = ${user.id}
          ORDER BY date DESC
          LIMIT 14
        ) r
      ) AS recent_history,
      (
        SELECT COALESCE(json_agg(row_to_json(b)), '[]'::json)
        FROM (
          SELECT
            bl.id,
            bl.attendance_id AS "attendanceId",
            bl.break_type AS "breakType",
            bl.allowed_minutes AS "allowedMinutes",
            bl.start_time AS "startTime",
            bl.end_time AS "endTime",
            bl.actual_minutes AS "actualMinutes",
            bl.variance_minutes AS "varianceMinutes",
            bl.exceeded_alert AS "exceededAlert"
          FROM break_logs bl
          INNER JOIN attendance_logs al ON al.id = bl.attendance_id
          WHERE al.user_id = ${user.id} AND al.date = ${todayStr}
          ORDER BY bl.start_time DESC
        ) b
      ) AS today_breaks,
      (
        SELECT COALESCE(json_agg(row_to_json(w)), '[]'::json)
        FROM (
          SELECT
            id,
            date::text AS date,
            reason,
            status,
            admin_remarks AS "adminRemarks"
          FROM wfh_requests
          WHERE user_id = ${user.id} AND date >= ${todayStr}
          ORDER BY date ASC
          LIMIT 6
        ) w
      ) AS upcoming_wfh_requests,
      (
        SELECT COALESCE(json_agg(row_to_json(p)), '[]'::json)
        FROM (
          SELECT
            id,
            leave_type AS "leaveType",
            duration_category AS "durationCategory",
            permission_minutes AS "permissionMinutes",
            permission_window AS "permissionWindow"
          FROM leave_requests
          WHERE user_id = ${user.id}
            AND status = 'APPROVED'
            AND start_date <= ${todayStr}
            AND end_date >= ${todayStr}
            AND permission_minutes > 0
        ) p
      ) AS today_reliefs,
      (
        SELECT row_to_json(h)
        FROM (
          SELECT id, date::text AS date, title, type
          FROM office_holidays
          WHERE date = ${todayStr}
          LIMIT 1
        ) h
      ) AS today_holiday,
      EXISTS (
        SELECT 1 FROM tasks WHERE user_id = ${user.id} AND date = ${todayStr}
      ) AS has_today_task;
  `) as unknown as {
    recent_history: (typeof attendanceLogs.$inferSelect)[];
    today_breaks: (typeof breakLogs.$inferSelect)[];
    upcoming_wfh_requests: {
      id: number;
      date: string;
      reason: string;
      status: "PENDING" | "APPROVED" | "REJECTED";
      adminRemarks: string | null;
    }[];
    today_reliefs: ApprovedReliefItem[];
    today_holiday: { id: number; date: string; title: string; type: string } | null;
    has_today_task: boolean;
  }[];

  const payload = resultRows[0] ?? {
    recent_history: [],
    today_breaks: [],
    upcoming_wfh_requests: [],
    today_reliefs: [],
    today_holiday: null,
    has_today_task: false,
  };

  const recentHistory = payload.recent_history ?? [];
  const todayBreaks = payload.today_breaks ?? [];
  const upcomingWfhRequests = payload.upcoming_wfh_requests ?? [];
  const todayReliefs = payload.today_reliefs ?? [];

  const hasApprovedWfhToday = upcomingWfhRequests.some(
    (w) => w.date === todayStr && w.status === "APPROVED"
  );
  const isWfhToday =
    user.defaultWfh ||
    (config.wfhDateOverrides[todayStr] ?? []).includes(user.id) ||
    hasApprovedWfhToday;

  const effectiveShift = resolveEffectiveShiftWithReliefs(
    config.shift.requiredNetMinutes,
    config.shift.minCheckoutTime,
    todayReliefs
  );

  const rawTodayRecord = recentHistory.find((r) => r.date === todayStr) ?? null;
  const todayRecord = rawTodayRecord
    ? {
        ...rawTodayRecord,
        requiredNetMinutes: Math.min(
          rawTodayRecord.requiredNetMinutes,
          effectiveShift.requiredNetMinutes
        ),
        minCheckoutTime:
          effectiveShift.minCheckoutTime < rawTodayRecord.minCheckoutTime
            ? effectiveShift.minCheckoutTime
            : rawTodayRecord.minCheckoutTime,
      }
    : null;

  const missedCheckouts = recentHistory
    .filter((r) => r.date < todayStr && !r.checkOutTime)
    .slice(0, 5);

  let eligibility = null;
  if (todayRecord) {
    const now = new Date();
    const activeBreak = todayBreaks.find((b) => !b.endTime) ?? null;
    const liveActiveBreakMins = activeBreak
      ? Math.max(0, Math.floor((now.getTime() - new Date(activeBreak.startTime).getTime()) / 60000))
      : 0;
    const completedBreakMins = todayBreaks
      .filter((b) => Boolean(b.endTime))
      .reduce((acc, b) => acc + b.actualMinutes, 0);

    eligibility = evaluateCheckoutEligibility({
      checkInTime: new Date(todayRecord.checkInTime),
      now: todayRecord.checkOutTime ? new Date(todayRecord.checkOutTime) : now,
      totalBreakMinutes: completedBreakMins + liveActiveBreakMins,
      hasActiveBreak: Boolean(activeBreak),
      requiredNetMinutes: todayRecord.requiredNetMinutes,
      minCheckoutTime: todayRecord.minCheckoutTime,
      timeZone: config.timezone,
    });
  }

  const hasTodayWorkUpdate =
    Boolean(payload.has_today_task) || Boolean(todayRecord?.dailyWorkSummary?.trim());

  return NextResponse.json({
    todayStr,
    clientIp,
    ipAllowed: ipCheck.allowed,
    matchedWifiLabel: ipCheck.matchedLabel ?? null,
    enforceWifiIp: config.enforceWifiIp,
    isWfhToday,
    upcomingWfhRequests,
    todayReliefs,
    todayHoliday: payload.today_holiday ?? null,
    shiftConfig: {
      ...config.shift,
      requiredNetMinutes: effectiveShift.requiredNetMinutes,
      minCheckoutTime: effectiveShift.minCheckoutTime,
    },
    breakRules: config.breaks,
    todayRecord,
    todayBreaks,
    eligibility,
    hasTodayWorkUpdate,
    missedCheckouts,
    recentHistory,
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await ensureSchemaOnce();
  const db = getDb();
  const config = await getAppConfig();
  const clientIp = await getRequestIp();
  const now = new Date();
  const { dateStr: todayStr, timeStr: nowHhMm, minutesSinceMidnight } = getLocalDateAndTime(
    now,
    config.timezone
  );

  const [approvedWfhRows, approvedReliefRows] = await Promise.all([
    db
      .select({ id: wfhRequests.id })
      .from(wfhRequests)
      .where(
        and(
          eq(wfhRequests.userId, user.id),
          eq(wfhRequests.date, todayStr),
          eq(wfhRequests.status, "APPROVED")
        )
      )
      .limit(1),
    db
      .select({
        id: leaveRequests.id,
        leaveType: leaveRequests.leaveType,
        durationCategory: leaveRequests.durationCategory,
        permissionMinutes: leaveRequests.permissionMinutes,
        permissionWindow: leaveRequests.permissionWindow,
      })
      .from(leaveRequests)
      .where(
        and(
          eq(leaveRequests.userId, user.id),
          eq(leaveRequests.status, "APPROVED"),
          eq(leaveRequests.startDate, todayStr)
        )
      ),
  ]);

  const isWfhToday =
    user.defaultWfh ||
    (config.wfhDateOverrides[todayStr] ?? []).includes(user.id) ||
    approvedWfhRows.length > 0;

  const ipCheck = isAllowedOfficeIp(clientIp, config.officeIps, config.enforceWifiIp);

  const effectiveShift = resolveEffectiveShiftWithReliefs(
    config.shift.requiredNetMinutes,
    config.shift.minCheckoutTime,
    approvedReliefRows.filter((r) => r.permissionMinutes > 0)
  );

  try {
    const body = await req.json();
    const { action } = body as { action: string };

    if (action === "CHECK_IN") {
      if (!isWfhToday && !ipCheck.allowed) {
        await logAudit({
          actorUserId: user.id,
          category: "ATTENDANCE",
          severity: "WARNING",
          actionTitle: "Check-In Blocked — Invalid Wi-Fi IP",
          message: `${user.name} attempted Check-In from unauthorized IP ${clientIp}.`,
          ipAddress: clientIp,
        });
        return NextResponse.json(
          {
            error: `Office Wi-Fi Required! Your current IP (${clientIp}) is not in the approved Office Wi-Fi list.`,
          },
          { status: 403 }
        );
      }

      const existing = await db
        .select()
        .from(attendanceLogs)
        .where(and(eq(attendanceLogs.userId, user.id), eq(attendanceLogs.date, todayStr)))
        .limit(1);

      if (existing.length > 0) {
        return NextResponse.json(
          { error: "You have already checked in today." },
          { status: 400 }
        );
      }

      const mode = isWfhToday ? "WFH" : "OFFICE";
      const hasMorningHalfDay = approvedReliefRows.some(
        (r) => r.durationCategory === "HALF_DAY_FIRST"
      );
      const scheduledCheckInMins = parseHhMmToMinutes(config.shift.checkInTime);
      const isLate =
        !hasMorningHalfDay &&
        minutesSinceMidnight > scheduledCheckInMins + config.shift.graceLateMinutes;

      const [created] = await db
        .insert(attendanceLogs)
        .values({
          userId: user.id,
          date: todayStr,
          mode,
          checkInTime: now,
          checkInIp: clientIp,
          requiredNetMinutes: effectiveShift.requiredNetMinutes,
          minCheckoutTime: effectiveShift.minCheckoutTime,
        })
        .returning();

      await logAudit({
        actorUserId: user.id,
        category: "ATTENDANCE",
        severity: isLate ? "WARNING" : "INFO",
        actionTitle: isLate ? `Late Check-In (${mode})` : `Checked In (${mode})`,
        message: `${user.name} checked in at ${formatHhMm12Hour(nowHhMm)} (${mode} mode${
          ipCheck.matchedLabel ? ` via ${ipCheck.matchedLabel}` : ""
        }).`,
        ipAddress: clientIp,
        metadata: { mode, scheduledCheckIn: config.shift.checkInTime, actualTime: nowHhMm, isLate },
      });

      return NextResponse.json({ ok: true, record: created });
    }

    if (action === "START_BREAK") {
      const { breakCode } = body as { breakCode: string };
      const [att] = await db
        .select()
        .from(attendanceLogs)
        .where(and(eq(attendanceLogs.userId, user.id), eq(attendanceLogs.date, todayStr)))
        .limit(1);

      if (!att || att.checkOutTime) {
        return NextResponse.json(
          { error: "Active check-in required before starting a break." },
          { status: 400 }
        );
      }

      const openBreaks = await db
        .select()
        .from(breakLogs)
        .where(and(eq(breakLogs.attendanceId, att.id), isNull(breakLogs.endTime)));

      if (openBreaks.length > 0) {
        return NextResponse.json(
          { error: `Please end your ongoing ${openBreaks[0].breakType} break first.` },
          { status: 400 }
        );
      }

      const rule = config.breaks.find((b) => b.code === breakCode) ?? {
        code: breakCode || "BREAK",
        label: breakCode || "Break",
        allowedMinutes: 15,
      };

      const [started] = await db
        .insert(breakLogs)
        .values({
          attendanceId: att.id,
          breakType: rule.code,
          allowedMinutes: rule.allowedMinutes,
          startTime: now,
        })
        .returning();

      await logAudit({
        actorUserId: user.id,
        category: "BREAK",
        severity: "INFO",
        actionTitle: `${rule.label} Started`,
        message: `${user.name} started ${rule.label} at ${formatHhMm12Hour(nowHhMm)} (Allowed: ${rule.allowedMinutes}m).`,
        ipAddress: clientIp,
      });

      return NextResponse.json({ ok: true, breakLog: started });
    }

    if (action === "END_BREAK") {
      const { breakId } = body as { breakId?: number };
      const [att] = await db
        .select()
        .from(attendanceLogs)
        .where(and(eq(attendanceLogs.userId, user.id), eq(attendanceLogs.date, todayStr)))
        .limit(1);

      if (!att) {
        return NextResponse.json({ error: "No attendance record found today." }, { status: 400 });
      }

      const openBreaks = await db
        .select()
        .from(breakLogs)
        .where(
          breakId
            ? and(eq(breakLogs.id, Number(breakId)), isNull(breakLogs.endTime))
            : and(eq(breakLogs.attendanceId, att.id), isNull(breakLogs.endTime))
        );

      if (openBreaks.length === 0) {
        return NextResponse.json({ ok: true });
      }

      const active = openBreaks[0];
      const actualMinutes = Math.max(
        1,
        Math.round((now.getTime() - new Date(active.startTime).getTime()) / 60000)
      );

      const allBreaksToday = await db
        .select()
        .from(breakLogs)
        .where(eq(breakLogs.attendanceId, att.id));

      const priorSameTypeMins = allBreaksToday
        .filter((b) => b.id !== active.id && b.breakType === active.breakType && b.endTime)
        .reduce((acc, b) => acc + b.actualMinutes, 0);

      const cumulativeTypeMins = priorSameTypeMins + actualMinutes;
      const varianceMinutes = cumulativeTypeMins - active.allowedMinutes;
      const exceededAlert = cumulativeTypeMins > active.allowedMinutes;

      await db
        .update(breakLogs)
        .set({
          endTime: now,
          actualMinutes,
          varianceMinutes,
          exceededAlert,
        })
        .where(eq(breakLogs.id, active.id));

      const totalBreakMinutes =
        allBreaksToday
          .filter((b) => b.id !== active.id && b.endTime)
          .reduce((acc, b) => acc + b.actualMinutes, 0) + actualMinutes;

      const anyAlert =
        exceededAlert || allBreaksToday.some((b) => b.id !== active.id && b.exceededAlert);

      await db
        .update(attendanceLogs)
        .set({
          totalBreakMinutes,
          hasBreakAlert: anyAlert,
        })
        .where(eq(attendanceLogs.id, att.id));

      await logAudit({
        actorUserId: user.id,
        category: "BREAK",
        severity: exceededAlert ? "WARNING" : "INFO",
        actionTitle: exceededAlert
          ? `Break Limit Alert — ${active.breakType}`
          : `${active.breakType} Ended`,
        message: exceededAlert
          ? `${user.name} took ${cumulativeTypeMins}m for ${active.breakType} (Allowed: ${active.allowedMinutes}m, +${varianceMinutes}m extra).`
          : `${user.name} completed ${active.breakType} (${cumulativeTypeMins}m / ${active.allowedMinutes}m allowed).`,
        ipAddress: clientIp,
      });

      return NextResponse.json({ ok: true, exceededAlert, cumulativeTypeMins });
    }

    if (action === "SAVE_WORK_SUMMARY") {
      const { dailyWorkSummary } = body as { dailyWorkSummary: string };
      const [att] = await db
        .select()
        .from(attendanceLogs)
        .where(and(eq(attendanceLogs.userId, user.id), eq(attendanceLogs.date, todayStr)))
        .limit(1);

      if (!att) {
        return NextResponse.json(
          { error: "Please check in first before saving today's work summary." },
          { status: 400 }
        );
      }

      await db
        .update(attendanceLogs)
        .set({ dailyWorkSummary: dailyWorkSummary?.trim() || null })
        .where(eq(attendanceLogs.id, att.id));

      await logAudit({
        actorUserId: user.id,
        category: "TASK",
        severity: "INFO",
        actionTitle: "Daily Work Summary Updated",
        message: `${user.name} updated their work log for ${todayStr}.`,
        ipAddress: clientIp,
      });

      return NextResponse.json({ ok: true });
    }

    if (action === "REQUEST_REGULARIZATION") {
      const { attendanceId, requestedCheckoutTime, reason } = body as {
        attendanceId: number;
        requestedCheckoutTime: string;
        reason: string;
      };

      if (!requestedCheckoutTime || !reason || reason.trim().length < 5) {
        return NextResponse.json(
          { error: "Requested Check-Out Time and a clear reason (min 5 chars) are required." },
          { status: 400 }
        );
      }

      const [att] = await db
        .select()
        .from(attendanceLogs)
        .where(
          and(
            eq(attendanceLogs.id, Number(attendanceId)),
            eq(attendanceLogs.userId, user.id)
          )
        )
        .limit(1);

      if (!att || att.checkOutTime) {
        return NextResponse.json(
          { error: "Attendance record not eligible for missed check-out regularization." },
          { status: 400 }
        );
      }

      await db
        .update(attendanceLogs)
        .set({
          regularizationStatus: "PENDING",
          requestedCheckoutTime: requestedCheckoutTime.trim(),
          regularizationReason: reason.trim(),
        })
        .where(eq(attendanceLogs.id, att.id));

      await logAudit({
        actorUserId: user.id,
        category: "ATTENDANCE",
        severity: "WARNING",
        actionTitle: "Missed Check-Out Regularization Requested",
        message: `${user.name} requested missed check-out regularization for ${att.date} at ${formatHhMm12Hour(
          requestedCheckoutTime
        )}: "${reason.trim()}".`,
        ipAddress: clientIp,
      });

      return NextResponse.json({ ok: true });
    }

    if (action === "REVIEW_REGULARIZATION") {
      if (user.role !== "ADMIN") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      const { attendanceId, decision, adminRemarks } = body as {
        attendanceId: number;
        decision: "APPROVED" | "REJECTED";
        adminRemarks?: string;
      };

      const [att] = await db
        .select()
        .from(attendanceLogs)
        .where(eq(attendanceLogs.id, Number(attendanceId)))
        .limit(1);

      if (!att) {
        return NextResponse.json({ error: "Attendance record not found." }, { status: 404 });
      }

      const [staff] = await db
        .select()
        .from(users)
        .where(eq(users.id, att.userId))
        .limit(1);

      if (decision === "APPROVED") {
        const hhmm = att.requestedCheckoutTime || config.shift.minCheckoutTime;
        const resolvedCheckout = new Date(`${att.date}T${hhmm}:00+05:30`);

        const breaks = await db
          .select()
          .from(breakLogs)
          .where(eq(breakLogs.attendanceId, att.id));

        for (const b of breaks) {
          if (!b.endTime) {
            await db
              .update(breakLogs)
              .set({
                endTime: new Date(
                  new Date(b.startTime).getTime() + b.allowedMinutes * 60000
                ),
                actualMinutes: b.allowedMinutes,
              })
              .where(eq(breakLogs.id, b.id));
          }
        }

        const totalBreakMinutes = breaks.reduce(
          (acc, b) => acc + (b.endTime ? b.actualMinutes : b.allowedMinutes),
          0
        );
        const elapsedMins = Math.max(
          0,
          Math.floor((resolvedCheckout.getTime() - new Date(att.checkInTime).getTime()) / 60000)
        );
        const netWorkedMinutes = Math.max(0, elapsedMins - totalBreakMinutes);

        await db
          .update(attendanceLogs)
          .set({
            checkOutTime: resolvedCheckout,
            checkOutIp: "ADMIN_REGULARIZED",
            totalBreakMinutes,
            netWorkedMinutes,
            regularizationStatus: "APPROVED",
            regularizationAdminRemarks: adminRemarks?.trim() || null,
          })
          .where(eq(attendanceLogs.id, att.id));

        await logAudit({
          actorUserId: user.id,
          targetUserId: att.userId,
          category: "ATTENDANCE",
          severity: "INFO",
          actionTitle: "Missed Check-Out Regularized",
          message: `Admin "${user.name}" approved missed check-out for ${staff?.name || att.userId} on ${
            att.date
          } (${formatHhMm12Hour(hhmm)} -> Net Worked: ${formatMinutesToDuration(netWorkedMinutes)}).`,
          ipAddress: clientIp,
        });
      } else {
        await db
          .update(attendanceLogs)
          .set({
            regularizationStatus: "REJECTED",
            regularizationAdminRemarks: adminRemarks?.trim() || null,
          })
          .where(eq(attendanceLogs.id, att.id));

        await logAudit({
          actorUserId: user.id,
          targetUserId: att.userId,
          category: "ATTENDANCE",
          severity: "WARNING",
          actionTitle: "Missed Check-Out Request Rejected",
          message: `Admin "${user.name}" rejected missed check-out request for ${
            staff?.name || att.userId
          } on ${att.date}.`,
          ipAddress: clientIp,
        });
      }

      return NextResponse.json({ ok: true });
    }

    if (action === "CHECK_OUT") {
      const { emergencyEarlyExit, earlyExitReason, dailyWorkSummary } = body as {
        emergencyEarlyExit?: boolean;
        earlyExitReason?: string;
        dailyWorkSummary?: string;
      };

      const [att] = await db
        .select()
        .from(attendanceLogs)
        .where(and(eq(attendanceLogs.userId, user.id), eq(attendanceLogs.date, todayStr)))
        .limit(1);

      if (!att) {
        return NextResponse.json({ error: "You have not checked in today." }, { status: 400 });
      }
      if (att.checkOutTime) {
        return NextResponse.json({ error: "You have already checked out today." }, { status: 400 });
      }

      const breaks = await db
        .select()
        .from(breakLogs)
        .where(eq(breakLogs.attendanceId, att.id));

      if (breaks.some((b) => !b.endTime)) {
        return NextResponse.json(
          { error: "Please end your ongoing break before checking out." },
          { status: 400 }
        );
      }

      const finalSummary = dailyWorkSummary?.trim() || att.dailyWorkSummary?.trim() || "";

      if (att.mode === "WFH") {
        const todayTasks = await db
          .select({ id: tasks.id })
          .from(tasks)
          .where(and(eq(tasks.userId, user.id), eq(tasks.date, todayStr)))
          .limit(1);

        if (todayTasks.length === 0 && !finalSummary) {
          return NextResponse.json(
            {
              error:
                "WFH Rule: You must create/update at least one Task today or enter your Daily Work Summary before checking out.",
            },
            { status: 400 }
          );
        }
      }

      if (att.mode === "OFFICE" && !emergencyEarlyExit && !ipCheck.allowed) {
        await logAudit({
          actorUserId: user.id,
          category: "ATTENDANCE",
          severity: "WARNING",
          actionTitle: "Check-Out Blocked — Invalid Wi-Fi IP",
          message: `${user.name} attempted Check-Out from non-office IP ${clientIp}.`,
          ipAddress: clientIp,
        });
        return NextResponse.json(
          {
            error: `Office Wi-Fi Required! Connect to Office Wi-Fi to Check-Out (Current IP: ${clientIp}).`,
          },
          { status: 403 }
        );
      }

      const effectiveReqMins = Math.min(
        att.requiredNetMinutes,
        effectiveShift.requiredNetMinutes
      );
      const effectiveMinOut =
        effectiveShift.minCheckoutTime < att.minCheckoutTime
          ? effectiveShift.minCheckoutTime
          : att.minCheckoutTime;

      const totalBreakMinutes = breaks.reduce((acc, b) => acc + b.actualMinutes, 0);
      const eligibility = evaluateCheckoutEligibility({
        checkInTime: new Date(att.checkInTime),
        now,
        totalBreakMinutes,
        hasActiveBreak: false,
        requiredNetMinutes: effectiveReqMins,
        minCheckoutTime: effectiveMinOut,
        timeZone: config.timezone,
      });

      if (!eligibility.canRegularCheckout && !emergencyEarlyExit) {
        const reasons: string[] = [];
        if (!eligibility.netWorkMet) {
          reasons.push(
            `${formatMinutesToDuration(eligibility.remainingNetWorkMinutes)} net work remaining`
          );
        }
        if (!eligibility.minClockMet) {
          reasons.push(
            `minimum checkout time is ${formatHhMm12Hour(effectiveMinOut)}`
          );
        }
        return NextResponse.json(
          {
            error: `Regular Check-Out Locked: ${reasons.join(" and ")}. Unlocks at ${eligibility.earliestUnlock12h}.`,
          },
          { status: 400 }
        );
      }

      if (emergencyEarlyExit && (!earlyExitReason || earlyExitReason.trim().length < 5)) {
        return NextResponse.json(
          { error: "Please enter a clear reason (at least 5 characters) for Emergency Early Exit." },
          { status: 400 }
        );
      }

      await db
        .update(attendanceLogs)
        .set({
          checkOutTime: now,
          checkOutIp: clientIp,
          requiredNetMinutes: effectiveReqMins,
          minCheckoutTime: effectiveMinOut,
          totalBreakMinutes,
          netWorkedMinutes: eligibility.netWorkedMinutes,
          earlyExitFlag: Boolean(emergencyEarlyExit),
          earlyExitReason: emergencyEarlyExit ? earlyExitReason?.trim() : null,
          dailyWorkSummary: finalSummary || null,
        })
        .where(eq(attendanceLogs.id, att.id));

      if (emergencyEarlyExit) {
        await logAudit({
          actorUserId: user.id,
          category: "ATTENDANCE",
          severity: "CRITICAL",
          actionTitle: "Emergency Early Check-Out",
          message: `${user.name} exited early at ${formatHhMm12Hour(nowHhMm)} (Net Worked: ${formatMinutesToDuration(
            eligibility.netWorkedMinutes
          )} / ${formatMinutesToDuration(effectiveReqMins)}). Reason: "${earlyExitReason?.trim()}"`,
          ipAddress: clientIp,
        });

        if (config.leavePolicy.forwardingEmail) {
          void sendSystemEmail({
            to: config.leavePolicy.forwardingEmail,
            subject: `[ALERT: Early Exit] ${user.name} (${user.staffCode})`,
            text: `${user.name} (${user.staffCode}) used Emergency Early Check-Out at ${formatHhMm12Hour(
              nowHhMm
            )}.\nNet Worked: ${formatMinutesToDuration(eligibility.netWorkedMinutes)} / ${formatMinutesToDuration(
              effectiveReqMins
            )}\nReason: ${earlyExitReason?.trim()}`,
            html: `<div style="font-family:sans-serif;padding:20px;border:1px solid #cbd5e1;background:#f8fafc;border-radius:12px;">
              <h3 style="margin-top:0;color:#1b2a80;">Emergency Early Check-Out Alert</h3>
              <p><strong>Staff:</strong> ${user.name} (${user.staffCode})</p>
              <p><strong>Time:</strong> ${formatHhMm12Hour(nowHhMm)}</p>
              <p><strong>Net Worked:</strong> ${formatMinutesToDuration(eligibility.netWorkedMinutes)} (Required: ${formatMinutesToDuration(effectiveReqMins)})</p>
              <p><strong>Reason:</strong> ${earlyExitReason?.trim()}</p>
            </div>`,
            actorUserId: user.id,
            contextLabel: "Emergency Early Checkout Alert",
          });
        }
      } else {
        await logAudit({
          actorUserId: user.id,
          category: "ATTENDANCE",
          severity: "INFO",
          actionTitle: `Regular Check-Out Completed (${att.mode})`,
          message: `${user.name} checked out at ${formatHhMm12Hour(nowHhMm)} — Net Work: ${formatMinutesToDuration(
            eligibility.netWorkedMinutes
          )}, Total Break: ${formatMinutesToDuration(totalBreakMinutes)}.`,
          ipAddress: clientIp,
        });
      }

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown attendance action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Attendance operation failed" },
      { status: 500 }
    );
  }
}
