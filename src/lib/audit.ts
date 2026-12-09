import { after } from "next/server";
import { getDb } from "@/db";
import { auditLogs } from "@/db/schema";

export type AuditCategory =
  | "AUTH"
  | "ATTENDANCE"
  | "BREAK"
  | "TASK"
  | "LEAVE"
  | "WFH"
  | "HOLIDAY"
  | "ASSET"
  | "STAFF"
  | "SETTINGS"
  | "MAIL";

export type AuditSeverity = "INFO" | "WARNING" | "CRITICAL";

/**
 * Schedules audit log persistence using Next.js `after()` so user-facing API responses
 * return immediately without waiting for an extra database round-trip!
 */
export async function logAudit(params: {
  actorUserId?: number | null;
  targetUserId?: number | null;
  category: AuditCategory;
  severity?: AuditSeverity;
  actionTitle: string;
  message: string;
  ipAddress?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const writeTask = async () => {
    try {
      const db = getDb();
      await db.insert(auditLogs).values({
        actorUserId: params.actorUserId ?? null,
        targetUserId: params.targetUserId ?? null,
        category: params.category,
        severity: params.severity ?? "INFO",
        actionTitle: params.actionTitle,
        message: params.message,
        ipAddress: params.ipAddress ?? null,
        metadata: params.metadata ?? null,
      });
    } catch {
      // Never crash background audit logger
    }
  };

  try {
    after(writeTask);
  } catch {
    // Fallback if called outside Next.js request scope
    await writeTask();
  }
}
