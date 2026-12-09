import { NextResponse } from "next/server";
import { clearSessionCookie, getCurrentUser } from "@/lib/auth";
import { getRequestIp } from "@/lib/ip";
import { logAudit } from "@/lib/audit";

export async function POST() {
  const user = await getCurrentUser();
  const ip = await getRequestIp();

  if (user) {
    await logAudit({
      actorUserId: user.id,
      category: "AUTH",
      severity: "INFO",
      actionTitle: "User Signed Out",
      message: `${user.name} (${user.staffCode}) signed out.`,
      ipAddress: ip,
    });
  }

  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
