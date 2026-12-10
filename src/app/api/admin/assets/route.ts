import { NextResponse } from "next/server";
import { eq, desc, and, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { officeAssets, assetAssignments, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getRequestIp } from "@/lib/ip";
import { logAudit } from "@/lib/audit";
import { getLocalDateAndTime } from "@/lib/time";

export async function GET() {
  const sessionUser = await getCurrentUser();
  if (!sessionUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  const [assets, history, staffList] = await Promise.all([
    db.select().from(officeAssets).orderBy(desc(officeAssets.id)),
    db.select().from(assetAssignments).orderBy(desc(assetAssignments.id)),
    db
      .select({ id: users.id, name: users.name, staffCode: users.staffCode, designation: users.designation })
      .from(users),
  ]);

  const userMap = new Map(staffList.map((u) => [u.id, u]));

  const filteredAssets =
    sessionUser.role === "ADMIN"
      ? assets
      : assets.filter((a) => a.currentHolderId === sessionUser.id);

  const enrichedAssets = filteredAssets.map((a) => ({
    ...a,
    holder: a.currentHolderId ? userMap.get(a.currentHolderId) ?? null : null,
    history: history
      .filter((h) => h.assetId === a.id)
      .map((h) => ({
        ...h,
        staff: userMap.get(h.userId) ?? null,
      })),
  }));

  return NextResponse.json({ assets: enrichedAssets, staffList });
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

    if (action === "CREATE_ASSET") {
      const { assetCode, name, category, serialNumber, condition, notes } = body as {
        assetCode?: string;
        name: string;
        category: string;
        serialNumber?: string;
        condition?: string;
        notes?: string;
      };

      if (!name?.trim() || !category?.trim()) {
        return NextResponse.json(
          { error: "Asset Name and Category are required." },
          { status: 400 }
        );
      }

      const existing = await db
        .select({ id: officeAssets.id, assetCode: officeAssets.assetCode })
        .from(officeAssets);
      const usedCodes = new Set(existing.map((a) => a.assetCode.toUpperCase()));
      const catPrefix = category.trim().slice(0, 3).toUpperCase() || "GEN";
      let nextNum =
        existing.reduce((max, a) => {
          const match = a.assetCode.match(/(\d+)$/);
          const codeNum = match ? Number(match[1]) : 0;
          return Math.max(max, a.id, codeNum);
        }, 0) + 1;

      let generatedCode = `AST-${catPrefix}-${String(nextNum).padStart(3, "0")}`;
      while (usedCodes.has(generatedCode)) {
        nextNum += 1;
        generatedCode = `AST-${catPrefix}-${String(nextNum).padStart(3, "0")}`;
      }

      const code = assetCode?.trim().toUpperCase() || generatedCode;

      const [created] = await db
        .insert(officeAssets)
        .values({
          assetCode: code,
          name: name.trim(),
          category: category.trim(),
          serialNumber: serialNumber?.trim() || null,
          condition: condition?.trim() || "New",
          status: "AVAILABLE",
          notes: notes?.trim() || null,
        })
        .returning();

      await logAudit({
        actorUserId: sessionUser.id,
        category: "ASSET",
        severity: "INFO",
        actionTitle: "Office Asset Added",
        message: `Added ${created.category} "${created.name}" (${created.assetCode}) to inventory.`,
        ipAddress: ip,
        metadata: { serialNumber: created.serialNumber, condition: created.condition },
      });

      return NextResponse.json({ ok: true, asset: created });
    }

    if (action === "ASSIGN_ASSET") {
      const { assetId, userId, conditionAtIssue, remarks, assignedDate } = body as {
        assetId: number;
        userId: number;
        conditionAtIssue?: string;
        remarks?: string;
        assignedDate?: string;
      };

      const [asset] = await db
        .select()
        .from(officeAssets)
        .where(eq(officeAssets.id, Number(assetId)))
        .limit(1);
      const [staff] = await db
        .select()
        .from(users)
        .where(eq(users.id, Number(userId)))
        .limit(1);

      if (!asset || !staff) {
        return NextResponse.json({ error: "Asset or Staff not found." }, { status: 404 });
      }
      if (asset.status === "ASSIGNED") {
        return NextResponse.json(
          { error: "This asset is already assigned. Return it first." },
          { status: 400 }
        );
      }

      const issueDate = assignedDate || getLocalDateAndTime().dateStr;
      const cond = conditionAtIssue?.trim() || asset.condition;

      await db
        .update(officeAssets)
        .set({
          status: "ASSIGNED",
          currentHolderId: staff.id,
          condition: cond,
        })
        .where(eq(officeAssets.id, asset.id));

      await db.insert(assetAssignments).values({
        assetId: asset.id,
        userId: staff.id,
        assignedDate: issueDate,
        assignedBy: sessionUser.id,
        conditionAtIssue: cond,
        remarks: remarks?.trim() || null,
      });

      await logAudit({
        actorUserId: sessionUser.id,
        targetUserId: staff.id,
        category: "ASSET",
        severity: "INFO",
        actionTitle: "Asset Assigned to Staff",
        message: `Assigned "${asset.name}" (${asset.assetCode}) to ${staff.name} (${staff.staffCode}).`,
        ipAddress: ip,
        metadata: { assetCode: asset.assetCode, conditionAtIssue: cond, remarks },
      });

      return NextResponse.json({ ok: true });
    }

    if (action === "RETURN_ASSET") {
      const { assetId, conditionAtReturn, nextStatus, remarks } = body as {
        assetId: number;
        conditionAtReturn?: string;
        nextStatus?: "AVAILABLE" | "MAINTENANCE" | "RETIRED";
        remarks?: string;
      };

      const [asset] = await db
        .select()
        .from(officeAssets)
        .where(eq(officeAssets.id, Number(assetId)))
        .limit(1);

      if (!asset) {
        return NextResponse.json({ error: "Asset not found" }, { status: 404 });
      }

      const prevHolderId = asset.currentHolderId;
      const retDate = getLocalDateAndTime().dateStr;
      const cond = conditionAtReturn?.trim() || asset.condition;
      const statusAfter = nextStatus || "AVAILABLE";

      await db
        .update(officeAssets)
        .set({
          status: statusAfter,
          currentHolderId: null,
          condition: cond,
        })
        .where(eq(officeAssets.id, asset.id));

      await db
        .update(assetAssignments)
        .set({
          returnedDate: retDate,
          conditionAtReturn: cond,
          remarks: remarks?.trim() || null,
        })
        .where(
          and(
            eq(assetAssignments.assetId, asset.id),
            isNull(assetAssignments.returnedDate)
          )
        );

      await logAudit({
        actorUserId: sessionUser.id,
        targetUserId: prevHolderId,
        category: "ASSET",
        severity: cond.toLowerCase().includes("damage") ? "WARNING" : "INFO",
        actionTitle: "Asset Returned to Inventory",
        message: `"${asset.name}" (${asset.assetCode}) returned in "${cond}" condition -> Status: ${statusAfter}.`,
        ipAddress: ip,
      });

      return NextResponse.json({ ok: true });
    }

    if (action === "UPDATE_ASSET_STATUS") {
      const { assetId, status, condition, notes } = body as {
        assetId: number;
        status: "AVAILABLE" | "MAINTENANCE" | "RETIRED";
        condition?: string;
        notes?: string;
      };

      await db
        .update(officeAssets)
        .set({
          status,
          condition: condition?.trim() || "Good",
          notes: notes?.trim() || null,
        })
        .where(eq(officeAssets.id, Number(assetId)));

      await logAudit({
        actorUserId: sessionUser.id,
        category: "ASSET",
        severity: "INFO",
        actionTitle: "Asset Status Updated",
        message: `Updated asset #${assetId} status to ${status}.`,
        ipAddress: ip,
      });

      return NextResponse.json({ ok: true });
    }

    if (action === "DELETE_ASSET") {
      const { assetId } = body as { assetId: number };
      const [existing] = await db
        .select()
        .from(officeAssets)
        .where(eq(officeAssets.id, Number(assetId)))
        .limit(1);

      if (existing) {
        if (existing.status === "ASSIGNED") {
          return NextResponse.json(
            { error: "Please return this asset from the staff member before deleting it." },
            { status: 400 }
          );
        }
        await db.delete(officeAssets).where(eq(officeAssets.id, existing.id));
        await logAudit({
          actorUserId: sessionUser.id,
          category: "ASSET",
          severity: "WARNING",
          actionTitle: "Office Asset Deleted",
          message: `Admin "${sessionUser.name}" removed asset "${existing.name}" (${existing.assetCode}).`,
          ipAddress: ip,
        });
      }

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Asset operation failed" },
      { status: 500 }
    );
  }
}
