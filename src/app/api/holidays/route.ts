import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSchemaOnce } from "@/db/bootstrap";
import { officeHolidays } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getRequestIp } from "@/lib/ip";
import { logAudit } from "@/lib/audit";

export async function GET() {
  const sessionUser = await getCurrentUser();
  if (!sessionUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await ensureSchemaOnce();
  const db = getDb();
  const rows = await db
    .select()
    .from(officeHolidays)
    .orderBy(asc(officeHolidays.date));

  return NextResponse.json({ holidays: rows });
}

export async function POST(req: Request) {
  const sessionUser = await getCurrentUser();
  if (!sessionUser || sessionUser.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await ensureSchemaOnce();
  const ip = await getRequestIp();
  const db = getDb();

  try {
    const body = await req.json();
    const { action } = body as { action: string };

    if (action === "ADD_HOLIDAY") {
      const { date, title, type } = body as {
        date: string;
        title: string;
        type?: "PUBLIC" | "COMPANY";
      };

      if (!date || !title?.trim()) {
        return NextResponse.json(
          { error: "Holiday Date and Title are required." },
          { status: 400 }
        );
      }

      const [saved] = await db
        .insert(officeHolidays)
        .values({
          date,
          title: title.trim(),
          type: type === "COMPANY" ? "COMPANY" : "PUBLIC",
          createdBy: sessionUser.id,
        })
        .onConflictDoUpdate({
          target: officeHolidays.date,
          set: {
            title: title.trim(),
            type: type === "COMPANY" ? "COMPANY" : "PUBLIC",
          },
        })
        .returning();

      await logAudit({
        actorUserId: sessionUser.id,
        category: "HOLIDAY",
        severity: "INFO",
        actionTitle: "Office Holiday Saved",
        message: `Admin "${sessionUser.name}" added/updated holiday "${saved.title}" on ${saved.date}.`,
        ipAddress: ip,
      });

      return NextResponse.json({ ok: true, holiday: saved });
    }

    if (action === "DELETE_HOLIDAY") {
      const { id } = body as { id: number };
      const [existing] = await db
        .select()
        .from(officeHolidays)
        .where(eq(officeHolidays.id, Number(id)))
        .limit(1);

      if (existing) {
        await db.delete(officeHolidays).where(eq(officeHolidays.id, existing.id));
        await logAudit({
          actorUserId: sessionUser.id,
          category: "HOLIDAY",
          severity: "INFO",
          actionTitle: "Office Holiday Removed",
          message: `Admin "${sessionUser.name}" removed holiday "${existing.title}" (${existing.date}).`,
          ipAddress: ip,
        });
      }

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown holiday action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Holiday operation failed" },
      { status: 500 }
    );
  }
}
