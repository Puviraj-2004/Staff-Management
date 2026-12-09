import { NextResponse } from "next/server";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb, getSql } from "@/db";
import { ensureSchemaOnce } from "@/db/bootstrap";
import { projects, tasks, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getAppConfig } from "@/lib/settings";
import { getRequestIp } from "@/lib/ip";
import { logAudit } from "@/lib/audit";
import { getLocalDateAndTime } from "@/lib/time";

export async function GET(req: Request) {
  const sessionUser = await getCurrentUser();
  if (!sessionUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await ensureSchemaOnce();
  const { searchParams } = new URL(req.url);
  const allFlag = searchParams.get("all") === "1" && sessionUser.role === "ADMIN";
  const filterDate = searchParams.get("date");
  const filterUserId = searchParams.get("userId");
  const filterProjectId = searchParams.get("projectId");

  const db = getDb();
  const sql = getSql();
  const conditions = [];

  if (!allFlag) {
    conditions.push(eq(tasks.userId, sessionUser.id));
  } else if (filterUserId && filterUserId !== "ALL") {
    conditions.push(eq(tasks.userId, Number(filterUserId)));
  }

  if (filterDate) {
    conditions.push(eq(tasks.date, filterDate));
  }

  if (filterProjectId && filterProjectId !== "ALL") {
    conditions.push(eq(tasks.projectId, Number(filterProjectId)));
  }

  const [rows, allUsers, allProjects, projectHourRollups] = await Promise.all([
    db
      .select()
      .from(tasks)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(tasks.date), desc(tasks.updatedAt))
      .limit(300),
    db
      .select({
        id: users.id,
        name: users.name,
        staffCode: users.staffCode,
        designation: users.designation,
        role: users.role,
        isActive: users.isActive,
      })
      .from(users)
      .orderBy(asc(users.name)),
    db.select().from(projects).orderBy(asc(projects.name)),
    sql`
      SELECT
        project_id AS "projectId",
        COUNT(*)::int AS "totalTasks",
        COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS "completedTasks",
        COALESCE(SUM(time_spent_minutes), 0)::int AS "totalMinutes"
      FROM tasks
      WHERE project_id IS NOT NULL
      GROUP BY project_id;
    ` as unknown as Promise<
      {
        projectId: number;
        totalTasks: number;
        completedTasks: number;
        totalMinutes: number;
      }[]
    >,
  ]);

  const userMap = new Map(allUsers.map((s) => [s.id, s]));
  const rollupMap = new Map(projectHourRollups.map((r) => [Number(r.projectId), r]));

  const enrichedProjects = allProjects.map((p) => {
    const ids = Array.isArray(p.assignedStaffIds) ? p.assignedStaffIds : [];
    const stats = rollupMap.get(p.id);
    return {
      ...p,
      assignedStaffIds: ids,
      assignedStaff: ids
        .map((uid) => userMap.get(uid))
        .filter((u): u is NonNullable<typeof u> => Boolean(u)),
      totalTasks: stats?.totalTasks ?? 0,
      completedTasks: stats?.completedTasks ?? 0,
      totalMinutes: stats?.totalMinutes ?? 0,
    };
  });

  const projectMap = new Map(enrichedProjects.map((p) => [p.id, p]));

  const enriched = rows.map((t) => ({
    ...t,
    staff: userMap.get(t.userId) ?? null,
    assigner: t.assignedBy ? userMap.get(t.assignedBy) ?? null : null,
    project: t.projectId ? projectMap.get(t.projectId) ?? null : null,
  }));

  // Staff only see ACTIVE projects to which they have been assigned by Admin!
  const staffRunningProjects =
    sessionUser.role === "ADMIN"
      ? enrichedProjects.filter((p) => p.status === "ACTIVE")
      : enrichedProjects.filter(
          (p) => p.status === "ACTIVE" && p.assignedStaffIds.includes(sessionUser.id)
        );

  return NextResponse.json({
    tasks: enriched,
    staffList: allUsers.filter((u) => u.isActive),
    projects: allFlag ? enrichedProjects : staffRunningProjects,
    runningProjects: staffRunningProjects,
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

    if (action === "CREATE_TASK") {
      const {
        targetUserId,
        projectId,
        title,
        description,
        priority,
        deadline,
        status,
        timeSpentMinutes,
        date,
      } = body as {
        targetUserId?: number;
        projectId?: number | null;
        title: string;
        description?: string;
        priority?: "LOW" | "NORMAL" | "HIGH" | "URGENT";
        deadline?: string | null;
        status?: "TODO" | "IN_PROGRESS" | "COMPLETED" | "BLOCKED";
        timeSpentMinutes?: number;
        date?: string;
      };

      if (!title?.trim()) {
        return NextResponse.json({ error: "Task title is required." }, { status: 400 });
      }

      const assignedToId =
        sessionUser.role === "ADMIN" && targetUserId
          ? Number(targetUserId)
          : sessionUser.id;

      let resolvedCategory = "General / Internal";
      let validProjectId: number | null = null;
      if (projectId) {
        const [proj] = await db
          .select()
          .from(projects)
          .where(eq(projects.id, Number(projectId)))
          .limit(1);
        if (proj) {
          const assignedIds = Array.isArray(proj.assignedStaffIds)
            ? proj.assignedStaffIds
            : [];
          if (
            sessionUser.role !== "ADMIN" &&
            !assignedIds.includes(sessionUser.id)
          ) {
            return NextResponse.json(
              { error: "You are not assigned to the selected project." },
              { status: 403 }
            );
          }
          validProjectId = proj.id;
          resolvedCategory = proj.name;
        }
      }

      const isAdminAssignment = assignedToId !== sessionUser.id;

      const [created] = await db
        .insert(tasks)
        .values({
          userId: assignedToId,
          assignedBy: sessionUser.id,
          projectId: validProjectId,
          date: date || todayStr,
          deadline: sessionUser.role === "ADMIN" ? deadline || null : null,
          priority: sessionUser.role === "ADMIN" ? priority || "NORMAL" : "NORMAL",
          title: title.trim(),
          description: description?.trim() || null,
          category: resolvedCategory,
          status: status || (isAdminAssignment ? "TODO" : "IN_PROGRESS"),
          timeSpentMinutes: Math.max(0, Number(timeSpentMinutes) || 0),
          updatedAt: new Date(),
        })
        .returning();

      await logAudit({
        actorUserId: sessionUser.id,
        targetUserId: assignedToId,
        category: "TASK",
        severity: created.priority === "URGENT" ? "WARNING" : "INFO",
        actionTitle: isAdminAssignment
          ? `Task Assigned to Staff [${created.priority}]`
          : "Own Task Created",
        message: isAdminAssignment
          ? `Admin "${sessionUser.name}" assigned "${created.title}" (${resolvedCategory}, Priority: ${created.priority}${
              created.deadline ? `, Due: ${created.deadline}` : ""
            }) to Staff #${assignedToId}.`
          : `${sessionUser.name} created task "${created.title}" under "${resolvedCategory}".`,
        ipAddress: ip,
      });

      return NextResponse.json({ ok: true, task: created });
    }

    if (action === "UPDATE_TASK") {
      const { id, title, description, projectId, priority, deadline, status, timeSpentMinutes } =
        body as {
          id: number;
          title?: string;
          description?: string;
          projectId?: number | null;
          priority?: "LOW" | "NORMAL" | "HIGH" | "URGENT";
          deadline?: string | null;
          status?: "TODO" | "IN_PROGRESS" | "COMPLETED" | "BLOCKED";
          timeSpentMinutes?: number;
        };

      const [existing] = await db
        .select()
        .from(tasks)
        .where(eq(tasks.id, Number(id)))
        .limit(1);

      if (!existing) {
        return NextResponse.json({ error: "Task not found" }, { status: 404 });
      }
      if (existing.userId !== sessionUser.id && sessionUser.role !== "ADMIN") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      let nextCategory = existing.category;
      let nextProjectId = existing.projectId;
      if (projectId !== undefined) {
        if (projectId === null) {
          nextProjectId = null;
          nextCategory = "General / Internal";
        } else {
          const [proj] = await db
            .select()
            .from(projects)
            .where(eq(projects.id, Number(projectId)))
            .limit(1);
          if (proj) {
            nextProjectId = proj.id;
            nextCategory = proj.name;
          }
        }
      }

      const [updated] = await db
        .update(tasks)
        .set({
          title: title?.trim() ?? existing.title,
          description:
            description !== undefined ? description.trim() || null : existing.description,
          projectId: nextProjectId,
          category: nextCategory,
          priority: priority ?? existing.priority,
          deadline: deadline !== undefined ? deadline || null : existing.deadline,
          status: status ?? existing.status,
          timeSpentMinutes:
            timeSpentMinutes !== undefined
              ? Math.max(0, Number(timeSpentMinutes) || 0)
              : existing.timeSpentMinutes,
          updatedAt: new Date(),
        })
        .where(eq(tasks.id, existing.id))
        .returning();

      await logAudit({
        actorUserId: sessionUser.id,
        targetUserId: existing.userId,
        category: "TASK",
        severity: "INFO",
        actionTitle: `Task Moved / Updated (${updated.status})`,
        message: `${sessionUser.name} updated "${updated.title}" -> ${updated.status}.`,
        ipAddress: ip,
      });

      return NextResponse.json({ ok: true, task: updated });
    }

    if (action === "DELETE_TASK") {
      const { id } = body as { id: number };
      const [existing] = await db
        .select()
        .from(tasks)
        .where(eq(tasks.id, Number(id)))
        .limit(1);

      if (!existing) {
        return NextResponse.json({ ok: true });
      }
      if (existing.userId !== sessionUser.id && sessionUser.role !== "ADMIN") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      await db.delete(tasks).where(eq(tasks.id, existing.id));
      await logAudit({
        actorUserId: sessionUser.id,
        targetUserId: existing.userId,
        category: "TASK",
        severity: "INFO",
        actionTitle: "Task Deleted",
        message: `${sessionUser.name} deleted task "${existing.title}".`,
        ipAddress: ip,
      });

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown task action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Task operation failed" },
      { status: 500 }
    );
  }
}
