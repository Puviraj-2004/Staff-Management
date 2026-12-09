import crypto from "node:crypto";
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import {
  getCurrentUser,
  createSessionToken,
  setSessionCookie,
  invalidateUserSessionCache,
} from "@/lib/auth";
import { getRequestIp } from "@/lib/ip";
import { logAudit } from "@/lib/audit";
import { sendSystemEmail } from "@/lib/mail";

export async function POST(req: Request) {
  const ip = await getRequestIp();
  try {
    const body = (await req.json()) as {
      step: "REQUEST" | "CONFIRM" | "CHANGE_SELF";
      email?: string;
      otp?: string;
      newPassword?: string;
      currentPassword?: string;
    };

    const db = getDb();

    if (body.step === "CHANGE_SELF") {
      const sessionUser = await getCurrentUser();
      if (!sessionUser) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      if (!body.currentPassword || !body.newPassword || body.newPassword.length < 6) {
        return NextResponse.json(
          { error: "Current password and new password (min 6 chars) are required." },
          { status: 400 }
        );
      }

      const [u] = await db.select().from(users).where(eq(users.id, sessionUser.id)).limit(1);
      const ok = await bcrypt.compare(body.currentPassword, u.passwordHash);
      if (!ok) {
        return NextResponse.json({ error: "Current password is incorrect." }, { status: 400 });
      }

      const nextVersion = u.sessionVersion + 1;
      const passwordHash = await bcrypt.hash(body.newPassword, 10);
      await db
        .update(users)
        .set({ passwordHash, sessionVersion: nextVersion })
        .where(eq(users.id, u.id));
      invalidateUserSessionCache(u.id);

      const freshToken = await createSessionToken({
        userId: u.id,
        role: u.role,
        sessionVersion: nextVersion,
      });
      await setSessionCookie(freshToken);

      await logAudit({
        actorUserId: u.id,
        category: "AUTH",
        severity: "INFO",
        actionTitle: "Password Changed by User",
        message: `${u.name} updated their account password.`,
        ipAddress: ip,
      });

      return NextResponse.json({ ok: true });
    }

    if (body.step === "REQUEST") {
      const email = body.email?.trim().toLowerCase();
      if (!email) {
        return NextResponse.json({ error: "Email address is required." }, { status: 400 });
      }

      const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
      if (rows.length === 0) {
        // Generic message to prevent user enumeration
        return NextResponse.json({
          ok: true,
          message: "If this email exists, a 6-digit reset code has been sent.",
        });
      }

      const target = rows[0];
      const otp = String(crypto.randomInt(100000, 999999));
      const otpHash = await bcrypt.hash(otp, 8);
      const expires = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

      await db
        .update(users)
        .set({ resetOtpHash: otpHash, resetOtpExpiresAt: expires })
        .where(eq(users.id, target.id));

      const mailRes = await sendSystemEmail({
        to: target.email,
        subject: "Password Reset Code — Inspire Associates Management",
        text: `Hello ${target.name},\n\nYour 6-digit password reset code is: ${otp}\nValid for 15 minutes.\n\nIf you did not request this, please ignore this email.`,
        html: `
          <div style="font-family:sans-serif;max-width:480px;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
            <h2 style="margin-top:0;color:#0f172a;">Password Reset Request</h2>
            <p>Hello <strong>${target.name}</strong>,</p>
            <p>Use the 6-digit verification code below to reset your password (valid for 15 minutes):</p>
            <div style="font-size:28px;font-weight:700;letter-spacing:6px;padding:14px 20px;background:#f1f5f9;border-radius:8px;text-align:center;color:#0f172a;">
              ${otp}
            </div>
            <p style="font-size:12px;color:#64748b;margin-top:16px;">Requested from IP: ${ip}</p>
          </div>
        `,
        targetUserId: target.id,
        contextLabel: "Password Reset OTP",
      });

      await logAudit({
        targetUserId: target.id,
        category: "AUTH",
        severity: "WARNING",
        actionTitle: "Password Reset Code Requested",
        message: `Password reset OTP generated for ${target.name} (${target.email}). Mail sent: ${mailRes.sent}.`,
        ipAddress: ip,
      });

      if (!mailRes.sent) {
        return NextResponse.json(
          {
            error:
              "SMTP Mail is not configured yet in Admin Settings. Please ask your Admin to reset your password directly from the Staff Directory.",
          },
          { status: 503 }
        );
      }

      return NextResponse.json({
        ok: true,
        message: "A 6-digit reset code has been sent to your email.",
      });
    }

    if (body.step === "CONFIRM") {
      const email = body.email?.trim().toLowerCase();
      const otp = body.otp?.trim();
      const newPassword = body.newPassword;

      if (!email || !otp || !newPassword || newPassword.length < 6) {
        return NextResponse.json(
          { error: "Email, 6-digit OTP, and new password (min 6 chars) are required." },
          { status: 400 }
        );
      }

      const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
      const target = rows[0];
      if (!target || !target.resetOtpHash || !target.resetOtpExpiresAt) {
        return NextResponse.json({ error: "Invalid or expired reset code." }, { status: 400 });
      }

      if (new Date() > new Date(target.resetOtpExpiresAt)) {
        return NextResponse.json(
          { error: "Reset code has expired. Please request a new code." },
          { status: 400 }
        );
      }

      const validOtp = await bcrypt.compare(otp, target.resetOtpHash);
      if (!validOtp) {
        await logAudit({
          targetUserId: target.id,
          category: "AUTH",
          severity: "WARNING",
          actionTitle: "Invalid Password Reset OTP",
          message: `Invalid OTP entered for ${target.email}.`,
          ipAddress: ip,
        });
        return NextResponse.json({ error: "Incorrect 6-digit code." }, { status: 400 });
      }

      const passwordHash = await bcrypt.hash(newPassword, 10);
      await db
        .update(users)
        .set({
          passwordHash,
          sessionVersion: target.sessionVersion + 1,
          resetOtpHash: null,
          resetOtpExpiresAt: null,
        })
        .where(eq(users.id, target.id));
      invalidateUserSessionCache(target.id);

      await logAudit({
        actorUserId: target.id,
        targetUserId: target.id,
        category: "AUTH",
        severity: "INFO",
        actionTitle: "Password Reset Completed via OTP",
        message: `${target.name} (${target.email}) reset their password successfully.`,
        ipAddress: ip,
      });

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Invalid action step" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Password reset failed" },
      { status: 500 }
    );
  }
}
