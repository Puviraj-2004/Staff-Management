import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getAppConfig, saveAppConfig, type AppConfig } from "@/lib/settings";
import { getRequestIp } from "@/lib/ip";
import { logAudit } from "@/lib/audit";
import { sendSystemEmail } from "@/lib/mail";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const config = await getAppConfig();
  const currentIp = await getRequestIp();
  return NextResponse.json({ config, currentIp });
}

export async function PUT(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const clientIp = await getRequestIp();
  try {
    const incoming = (await req.json()) as AppConfig;
    const prevConfig = await getAppConfig();

    const updated = await saveAppConfig({
      ...prevConfig,
      ...incoming,
      shift: {
        ...prevConfig.shift,
        ...(incoming.shift ?? {}),
        requiredNetMinutes: Number(incoming.shift?.requiredNetMinutes) || 420,
        graceLateMinutes: Number(incoming.shift?.graceLateMinutes) || 0,
      },
      breaks: (incoming.breaks ?? prevConfig.breaks).map((b) => ({
        code: b.code.trim().toUpperCase().replace(/\s+/g, "_"),
        label: b.label.trim(),
        allowedMinutes: Math.max(1, Number(b.allowedMinutes) || 15),
      })),
      leavePolicy: {
        ...prevConfig.leavePolicy,
        ...(incoming.leavePolicy ?? {}),
        advanceNoticeDays: Math.max(0, Number(incoming.leavePolicy?.advanceNoticeDays ?? 2)),
      },
      smtp: {
        ...prevConfig.smtp,
        ...(incoming.smtp ?? {}),
        port: Number(incoming.smtp?.port) || 587,
      },
    });

    await logAudit({
      actorUserId: user.id,
      category: "SETTINGS",
      severity: "WARNING",
      actionTitle: "Master System Configuration Updated",
      message: `Admin "${user.name}" updated system settings (Shift: ${updated.shift.checkInTime}–${updated.shift.minCheckoutTime}, Net Work: ${updated.shift.requiredNetMinutes}m, Office IPs: ${updated.officeIps.length}).`,
      ipAddress: clientIp,
      metadata: {
        previousShift: prevConfig.shift,
        updatedShift: updated.shift,
        officeIps: updated.officeIps,
        breaks: updated.breaks,
        enforceWifiIp: updated.enforceWifiIp,
        leavePolicy: updated.leavePolicy,
      },
    });

    return NextResponse.json({ ok: true, config: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save settings" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as {
    action: "TEST_EMAIL";
    testRecipient?: string;
  };

  if (body.action === "TEST_EMAIL") {
    const to = body.testRecipient?.trim() || user.email;
    const res = await sendSystemEmail({
      to,
      subject: "SMTP Test — Inspire Associates Management",
      text: `Success! Your SMTP configuration in Inspire Associates Management is working properly.`,
      html: `<div dir="ltr">Success! Your SMTP configuration in Inspire Associates Management is working properly.</div>`,
      actorUserId: user.id,
      contextLabel: "Admin SMTP Test",
    });
    if (!res.sent) {
      return NextResponse.json({ error: res.error || "Test email failed" }, { status: 400 });
    }
    return NextResponse.json({ ok: true, message: `Test email sent to ${to}` });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
