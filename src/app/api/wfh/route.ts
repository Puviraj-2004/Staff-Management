import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSchemaOnce } from "@/db/bootstrap";
import { users, wfhRequests } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getAppConfig, saveAppConfig } from "@/lib/settings";
import { getRequestIp } from "@/lib/ip";
import { logAudit } from "@/lib/audit";
import { getLocalDateAndTime } from "@/lib/time";

export async function GET(req: Request) {
  const sessionUser = await getCurrentUser();
  if (!sessionUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await ensureSchemaOnce();
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const allFlag = searchParams.get("all") === "1" && sessionUser.role === "ADMIN";

  const [rows, allUsers] = await Promise.all([
    allFlag
      ? db.select().from(wfhRequests).orderBy(desc(wfhRequests.createdAt)).limit(100)
      : db
          .select()
          .from(wfhRequests)
          .where(eq(wfhRequests.userId, sessionUser.id))
          .orderBy(desc(wfhRequests.createdAt))
          .limit(30),
    db
      .select({
        id: users.id,
        name: users.name,
        staffCode: users.staffCode,
        designation: users.designation,
      })
      .from(users),
  ]);

  const userMap = new Map(allUsers.map((u) => [u.id, u]));
  const enriched = rows.map((r) => ({
    ...r,
    staff: userMap.get(r.userId) ?? null,
    reviewer: r.reviewedBy ? userMap.get(r.reviewedBy) ?? null : null,
  }));

  return NextResponse.json({ wfhRequests: enriched });
}

export async function POST(req: Request) {
  const sessionUser = await getCurrentUser();
  if (!sessionUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await ensureSchemaOnce();
  const db = getDb();
  const config = await getAppConfig();
  const ip = await getRequestIp();
  const { dateStr: todayStr } = getLocalDateAndTime(new Date(), config.timezone);

  try {
    const body = await req.json();
    const { action } = body as { action: string };

    if (action === "REQUEST_WFH") {
      const { date, reason } = body as { date: string; reason: string };
      if (!date || !reason?.trim() || reason.trim().length < 4) {
        return NextResponse.json(
          { error: "WFH Date and a short reason (min 4 characters) are required." },
          { status: 400 }
        );
      }

      if (date < todayStr) {
        return NextResponse.json(
          { error: "WFH requests can only be submitted for today or upcoming dates." },
          { status: 400 }
        );
      }

      const existing = await db
        .select()
        .from(wfhRequests)
        .where(
          and(eq(wfhRequests.userId, sessionUser.id), eq(wfhRequests.date, date))
        );

      const activeReq = existing.find((x) => x.status !== "REJECTED");
      if (activeReq) {
        return NextResponse.json(
          {
            error: `You already have a ${activeReq.status.toLowerCase()} WFH request for ${date}.`,
          },
          { status: 400 }
        );
      }

      const [created] = await db
        .insert(wfhRequests)
        .values({
          userId: sessionUser.id,
          date,
          reason: reason.trim(),
          status: "PENDING",
        })
        .returning();

      await logAudit({
        actorUserId: sessionUser.id,
        category: "WFH",
        severity: "INFO",
        actionTitle: "WFH Request Submitted",
        message: `${sessionUser.name} requested Work From Home for ${date}: "${reason.trim()}".`,
        ipAddress: ip,
      });

      return NextResponse.json({ ok: true, wfhRequest: created });
    }

    if (action === "REVIEW_WFH") {
      if (sessionUser.role !== "ADMIN") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      const { requestId, decision, adminRemarks } = body as {
        requestId: number;
        decision: "APPROVED" | "REJECTED";
        adminRemarks?: string;
      };

      const [reqRow] = await db
        .select()
        .from(wfhRequests)
        .where(eq(wfhRequests.id, Number(requestId)))
        .limit(1);

      if (!reqRow) {
        return NextResponse.json({ error: "WFH request not found." }, { status: 404 });
      }

      const [staff] = await db
        .select()
        .from(users)
        .where(eq(users.id, reqRow.userId))
        .limit(1);

      await db
        .update(wfhRequests)
        .set({
          status: decision,
          adminRemarks: adminRemarks?.trim() || null,
          reviewedBy: sessionUser.id,
        })
        .where(eq(wfhRequests.id, reqRow.id));

      // Keep wfhDateOverrides synced for 1-click immediate unlock!
      if (decision === "APPROVED") {
        const currentIds = config.wfhDateOverrides[reqRow.date] ?? [];
        if (!currentIds.includes(reqRow.userId)) {
          await saveAppConfig({
            ...config,
            wfhDateOverrides: {
              ...config.wfhDateOverrides,
              [reqRow.date]: [...currentIds, reqRow.userId],
            },
          });
        }
      } else {
        const currentIds = config.wfhDateOverrides[reqRow.date] ?? [];
        if (currentIds.includes(reqRow.userId)) {
          await saveAppConfig({
            ...config,
            wfhDateOverrides: {
              ...config.wfhDateOverrides,
              [reqRow.date]: currentIds.filter((id) => id !== reqRow.userId),
            },
          });
        }
      }

      await logAudit({
        actorUserId: sessionUser.id,
        targetUserId: reqRow.userId,
        category: "WFH",
        severity: decision === "REJECTED" ? "WARNING" : "INFO",
        actionTitle: `WFH Request ${decision}`,
        message: `Admin "${sessionUser.name}" ${decision.toLowerCase()} WFH for ${
          staff?.name ?? `Staff #${reqRow.userId}`
        } on ${reqRow.date}.`,
        ipAddress: ip,
      });

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown WFH action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "WFH operation failed" },
      { status: 500 }
    );
  }
}
