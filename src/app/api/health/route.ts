import { NextResponse } from "next/server";
import { warmUpNeon } from "@/db";

export async function GET() {
  const status = await warmUpNeon();
  return NextResponse.json({
    app: "Inspire Associates Management",
    neonReady: status.ready,
    dbConfigured: status.configured,
    timestamp: new Date().toISOString(),
  });
}
