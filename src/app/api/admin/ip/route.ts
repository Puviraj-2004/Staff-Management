import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getRequestIp } from "@/lib/ip";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const ip = await getRequestIp();
  return NextResponse.json({ ip });
}
