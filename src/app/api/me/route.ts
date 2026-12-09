import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { officeAssets, staffExperiences, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getAppConfig } from "@/lib/settings";

export async function GET() {
  const sessionUser = await getCurrentUser();
  if (!sessionUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  const config = await getAppConfig();

  const [myExperiences, myAssets, orgUsers] = await Promise.all([
    db
      .select()
      .from(staffExperiences)
      .where(eq(staffExperiences.userId, sessionUser.id))
      .orderBy(desc(staffExperiences.startDate)),
    db
      .select()
      .from(officeAssets)
      .where(eq(officeAssets.currentHolderId, sessionUser.id)),
    db
      .select({
        id: users.id,
        staffCode: users.staffCode,
        name: users.name,
        designation: users.designation,
        department: users.department,
        managerId: users.managerId,
        isActive: users.isActive,
      })
      .from(users),
  ]);

  return NextResponse.json({
    companyName: config.companyName,
    user: sessionUser,
    experiences: myExperiences,
    assets: myAssets,
    orgTreeUsers: orgUsers.filter((u) => u.isActive),
  });
}
