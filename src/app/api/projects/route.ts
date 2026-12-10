import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureSchemaOnce } from "@/db/bootstrap";
import { projects } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getRequestIp } from "@/lib/ip";
import { logAudit } from "@/lib/audit";

function sanitizeStaffIds(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw
        .map((x) => Number(x))
        .filter((n) => Number.isInteger(n) && n > 0)
    )
  );
}

export async function GET(req: Request) {
  const sessionUser = await getCurrentUser();
  if (!sessionUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await ensureSchemaOnce();
  const db = getDb();
  const { searchParams } = new URL(req.url);
  const activeOnly = searchParams.get("active") === "1";

  const rows = activeOnly
    ? await db
        .select()
        .from(projects)
        .where(eq(projects.status, "ACTIVE"))
        .orderBy(asc(projects.name))
    : await db.select().from(projects).orderBy(asc(projects.id));

  const visibleProjects =
    sessionUser.role === "ADMIN"
      ? rows
      : rows.filter((p) => (p.assignedStaffIds ?? []).includes(sessionUser.id));

  return NextResponse.json({ projects: visibleProjects });
}

export async function POST(req: Request) {
  const sessionUser = await getCurrentUser();
  if (!sessionUser || sessionUser.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await ensureSchemaOnce();
  const ip = await getRequestIp();
  const db = getDb();

  try {
    const body = await req.json();
    const { action } = body as { action: string };

    if (action === "CREATE_PROJECT") {
      const { name, clientName, code, assignedStaffIds } = body as {
        name: string;
        clientName?: string;
        code?: string;
        assignedStaffIds?: number[];
      };

      if (!name?.trim()) {
        return NextResponse.json({ error: "Project Name is required." }, { status: 400 });
      }

      const existing = await db
        .select({ id: projects.id, code: projects.code })
        .from(projects);
      const usedCodes = new Set(existing.map((p) => p.code.toUpperCase()));
      let nextNum =
        existing.reduce((max, p) => {
          const match = p.code.match(/(\d+)$/);
          const codeNum = match ? Number(match[1]) : 0;
          return Math.max(max, p.id, codeNum);
        }, 0) + 1;

      let generatedCode = `PRJ-${String(nextNum).padStart(3, "0")}`;
      while (usedCodes.has(generatedCode)) {
        nextNum += 1;
        generatedCode = `PRJ-${String(nextNum).padStart(3, "0")}`;
      }

      const finalCode = code?.trim().toUpperCase() || generatedCode;
      if (usedCodes.has(finalCode)) {
        return NextResponse.json(
          { error: `Project code "${finalCode}" already exists.` },
          { status: 400 }
        );
      }

      const cleanIds = sanitizeStaffIds(assignedStaffIds);

      const [created] = await db
        .insert(projects)
        .values({
          code: finalCode,
          name: name.trim(),
          clientName: clientName?.trim() || null,
          status: "ACTIVE",
          assignedStaffIds: cleanIds,
          createdBy: sessionUser.id,
        })
        .returning();

      await logAudit({
        actorUserId: sessionUser.id,
        category: "TASK",
        severity: "INFO",
        actionTitle: "Running Project Created",
        message: `Admin "${sessionUser.name}" created project "${created.name}" (${created.code}) with ${cleanIds.length} assigned staff.`,
        ipAddress: ip,
      });

      return NextResponse.json({ ok: true, project: created });
    }

    if (action === "UPDATE_PROJECT") {
      const { id, name, clientName, status, assignedStaffIds } = body as {
        id: number;
        name?: string;
        clientName?: string;
        status?: "ACTIVE" | "ON_HOLD" | "COMPLETED";
        assignedStaffIds?: number[];
      };

      const [existing] = await db
        .select()
        .from(projects)
        .where(eq(projects.id, Number(id)))
        .limit(1);

      if (!existing) {
        return NextResponse.json({ error: "Project not found" }, { status: 404 });
      }

      const nextStaffIds =
        assignedStaffIds !== undefined
          ? sanitizeStaffIds(assignedStaffIds)
          : existing.assignedStaffIds ?? [];

      const [updated] = await db
        .update(projects)
        .set({
          name: name?.trim() || existing.name,
          clientName:
            clientName !== undefined ? clientName.trim() || null : existing.clientName,
          status: status ?? existing.status,
          assignedStaffIds: nextStaffIds,
        })
        .where(eq(projects.id, existing.id))
        .returning();

      await logAudit({
        actorUserId: sessionUser.id,
        category: "TASK",
        severity: "INFO",
        actionTitle: `Project Updated (${updated.status})`,
        message: `Updated project "${updated.name}" (${updated.code}) — Status: ${updated.status}, Assigned Staff: ${nextStaffIds.length}.`,
        ipAddress: ip,
      });

      return NextResponse.json({ ok: true, project: updated });
    }

    if (action === "DELETE_PROJECT") {
      const { id } = body as { id: number };
      const [existing] = await db
        .select()
        .from(projects)
        .where(eq(projects.id, Number(id)))
        .limit(1);

      if (existing) {
        await db.delete(projects).where(eq(projects.id, existing.id));
        await logAudit({
          actorUserId: sessionUser.id,
          category: "TASK",
          severity: "WARNING",
          actionTitle: "Project Removed",
          message: `Admin "${sessionUser.name}" removed project "${existing.name}" (${existing.code}).`,
          ipAddress: ip,
        });
      }

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown project action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Project operation failed" },
      { status: 500 }
    );
  }
}
