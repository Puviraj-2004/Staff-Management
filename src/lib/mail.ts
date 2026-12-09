import nodemailer from "nodemailer";
import { getAppConfig } from "./settings";
import { logAudit } from "./audit";

export async function sendSystemEmail(params: {
  to: string | string[];
  fromName?: string;
  replyTo?: string;
  messageId?: string;
  inReplyTo?: string;
  references?: string | string[];
  subject: string;
  html: string;
  text: string;
  actorUserId?: number | null;
  targetUserId?: number | null;
  contextLabel: string;
}): Promise<{ sent: boolean; error?: string }> {
  const config = await getAppConfig();
  const recipients = (Array.isArray(params.to) ? params.to : [params.to])
    .map((r) => r.trim())
    .filter(Boolean);

  if (recipients.length === 0) {
    await logAudit({
      actorUserId: params.actorUserId,
      targetUserId: params.targetUserId,
      category: "MAIL",
      severity: "WARNING",
      actionTitle: `${params.contextLabel} — Mail Skipped`,
      message: "No recipient email address configured.",
    });
    return { sent: false, error: "No recipient email configured" };
  }

  if (!config.smtp.host || !config.smtp.user || !config.smtp.pass) {
    await logAudit({
      actorUserId: params.actorUserId,
      targetUserId: params.targetUserId,
      category: "MAIL",
      severity: "WARNING",
      actionTitle: `${params.contextLabel} — SMTP Not Configured`,
      message: `Email to ${recipients.join(", ")} skipped because SMTP credentials are not configured in Admin Settings yet.`,
      metadata: { recipients, subject: params.subject },
    });
    return { sent: false, error: "SMTP not configured in Admin Settings" };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: Number(config.smtp.port) || 587,
      secure: Boolean(config.smtp.secure),
      auth: {
        user: config.smtp.user,
        pass: config.smtp.pass,
      },
    });

    const fromAddr = config.smtp.fromEmail || config.smtp.user;
    const displayName = (params.fromName || config.smtp.fromName || "").replace(/"/g, "").trim();
    const fromHeader = displayName
      ? `"${displayName}" <${fromAddr}>`
      : fromAddr;

    await transporter.sendMail({
      from: fromHeader,
      to: recipients.join(", "),
      replyTo: params.replyTo || undefined,
      messageId: params.messageId || undefined,
      inReplyTo: params.inReplyTo || undefined,
      references: params.references || undefined,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });

    await logAudit({
      actorUserId: params.actorUserId,
      targetUserId: params.targetUserId,
      category: "MAIL",
      severity: "INFO",
      actionTitle: `${params.contextLabel} — Email Sent`,
      message: `Email "${params.subject}" delivered to ${recipients.join(", ")}.`,
      metadata: { recipients, subject: params.subject },
    });

    return { sent: true };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Unknown SMTP error";
    await logAudit({
      actorUserId: params.actorUserId,
      targetUserId: params.targetUserId,
      category: "MAIL",
      severity: "CRITICAL",
      actionTitle: `${params.contextLabel} — Email Failed`,
      message: `Failed sending "${params.subject}" to ${recipients.join(", ")}: ${errMsg}`,
      metadata: { recipients, subject: params.subject, error: errMsg },
    });
    return { sent: false, error: errMsg };
  }
}
