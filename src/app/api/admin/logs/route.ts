import { NextResponse } from "next/server";
import { desc, eq, and, gte, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { auditLogs, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

export async function GET(req: Request) {
  const sessionUser = await getCurrentUser();
  if (!sessionUser || sessionUser.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const category = searchParams.get("category");
  const severity = searchParams.get("severity");
  const userId = searchParams.get("userId");
  const dateFrom = searchParams.get("dateFrom");
  const dateTo = searchParams.get("dateTo");
  const limit = Math.min(500, Number(searchParams.get("limit")) || 200);

  const db = getDb();
  const conditions = [];

  if (category && category !== "ALL") {
    conditions.push(eq(auditLogs.category, category as typeof auditLogs.$inferSelect.category));
  }
  if (severity && severity !== "ALL") {
    conditions.push(eq(auditLogs.severity, severity as typeof auditLogs.$inferSelect.severity));
  }
  if (userId && userId !== "ALL") {
    conditions.push(eq(auditLogs.actorUserId, Number(userId)));
  }
  if (dateFrom) {
    conditions.push(gte(auditLogs.createdAt, new Date(`${dateFrom}T00:00:00`)));
  }
  if (dateTo) {
    conditions.push(lte(auditLogs.createdAt, new Date(`${dateTo}T23:59:59`)));
  }

  const [allUsers, logs] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, staffCode: users.staffCode, role: users.role })
      .from(users),
    db
      .select()
      .from(auditLogs)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit),
  ]);

  const userMap = new Map(allUsers.map((u) => [u.id, u]));

  const enriched = logs.map((l) => ({
    ...l,
    actor: l.actorUserId ? userMap.get(l.actorUserId) ?? null : null,
    target: l.targetUserId ? userMap.get(l.targetUserId) ?? null : null,
  }));

  return NextResponse.json({ logs: enriched, staffList: allUsers });
}
