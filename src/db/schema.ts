import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  date,
  timestamp,
  jsonb,
  AnyPgColumn,
} from "drizzle-orm/pg-core";

// 1. Master System Settings (100% Zero-.env Admin Controlled)
export const systemSettings = pgTable("system_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 2. Users (Admin & Staff with DOB, Email, Mobile, Work Tree Manager Ref)
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  staffCode: text("staff_code").unique().notNull(),
  name: text("name").notNull(),
  dob: date("dob"),
  email: text("email").unique().notNull(),
  mobileNumber: text("mobile_number").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").$type<"ADMIN" | "STAFF">().default("STAFF").notNull(),
  designation: text("designation").notNull(),
  department: text("department").default("General").notNull(),
  joiningDate: date("joining_date").notNull(),
  managerId: integer("manager_id").references((): AnyPgColumn => users.id, {
    onDelete: "set null",
  }),
  defaultWfh: boolean("default_wfh").default(false).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  sessionVersion: integer("session_version").default(1).notNull(),
  resetOtpHash: text("reset_otp_hash"),
  resetOtpExpiresAt: timestamp("reset_otp_expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 3. Staff Work Tree & Past Experience Lines
export const staffExperiences = pgTable("staff_experiences", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  type: text("type").$type<"INTERNAL_ROLE" | "PAST_COMPANY">().notNull(),
  organizationName: text("organization_name").notNull(),
  roleTitle: text("role_title").notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date"),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 4. Daily Attendance Logs + Missed Check-Out Regularization Fields
export const attendanceLogs = pgTable("attendance_logs", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  date: date("date").notNull(),
  mode: text("mode").$type<"OFFICE" | "WFH">().default("OFFICE").notNull(),
  checkInTime: timestamp("check_in_time", { withTimezone: true }).notNull(),
  checkInIp: text("check_in_ip").notNull(),
  checkOutTime: timestamp("check_out_time", { withTimezone: true }),
  checkOutIp: text("check_out_ip"),
  requiredNetMinutes: integer("required_net_minutes").default(420).notNull(),
  minCheckoutTime: text("min_checkout_time").default("16:30").notNull(),
  totalBreakMinutes: integer("total_break_minutes").default(0).notNull(),
  netWorkedMinutes: integer("net_worked_minutes").default(0).notNull(),
  hasBreakAlert: boolean("has_break_alert").default(false).notNull(),
  earlyExitFlag: boolean("early_exit_flag").default(false).notNull(),
  earlyExitReason: text("early_exit_reason"),
  dailyWorkSummary: text("daily_work_summary"),
  // Missed Check-Out Regularization
  regularizationStatus: text("regularization_status")
    .$type<"NONE" | "PENDING" | "APPROVED" | "REJECTED">()
    .default("NONE")
    .notNull(),
  requestedCheckoutTime: text("requested_checkout_time"),
  regularizationReason: text("regularization_reason"),
  regularizationAdminRemarks: text("regularization_admin_remarks"),
});

// 5. Separate Break Logs
export const breakLogs = pgTable("break_logs", {
  id: serial("id").primaryKey(),
  attendanceId: integer("attendance_id")
    .references(() => attendanceLogs.id, { onDelete: "cascade" })
    .notNull(),
  breakType: text("break_type").notNull(),
  allowedMinutes: integer("allowed_minutes").notNull(),
  startTime: timestamp("start_time", { withTimezone: true }).notNull(),
  endTime: timestamp("end_time", { withTimezone: true }),
  actualMinutes: integer("actual_minutes").default(0).notNull(),
  varianceMinutes: integer("variance_minutes").default(0).notNull(),
  exceededAlert: boolean("exceeded_alert").default(false).notNull(),
});

// 6. Admin-Managed Running Projects + Assigned Staff Mapping
export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  code: text("code").unique().notNull(),
  name: text("name").notNull(),
  clientName: text("client_name"),
  status: text("status")
    .$type<"ACTIVE" | "ON_HOLD" | "COMPLETED">()
    .default("ACTIVE")
    .notNull(),
  assignedStaffIds: jsonb("assigned_staff_ids").$type<number[]>().default([]).notNull(),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 7. Staff Own Tasks + Admin-to-Staff Assigned Tasks + Kanban Fields
export const tasks = pgTable("tasks", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  assignedBy: integer("assigned_by").references(() => users.id, { onDelete: "set null" }),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "set null" }),
  date: date("date").notNull(),
  deadline: date("deadline"),
  priority: text("priority")
    .$type<"LOW" | "NORMAL" | "HIGH" | "URGENT">()
    .default("NORMAL")
    .notNull(),
  title: text("title").notNull(),
  description: text("description"),
  category: text("category").default("General"),
  status: text("status")
    .$type<"TODO" | "IN_PROGRESS" | "COMPLETED" | "BLOCKED">()
    .default("TODO")
    .notNull(),
  timeSpentMinutes: integer("time_spent_minutes").default(0).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// 8. Leave, Half-Day & Short Permission (1h-2h) Requests
export type LeaveRequestType = "PLANNED" | "SICK_EMERGENCY" | "HALF_DAY" | "PERMISSION";
export type LeaveDurationCategory =
  | "FULL_DAY"
  | "HALF_DAY_FIRST"
  | "HALF_DAY_SECOND"
  | "PERMISSION_1H"
  | "PERMISSION_2H";

export const leaveRequests = pgTable("leave_requests", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  leaveType: text("leave_type").$type<LeaveRequestType>().notNull(),
  durationCategory: text("duration_category")
    .$type<LeaveDurationCategory>()
    .default("FULL_DAY")
    .notNull(),
  permissionMinutes: integer("permission_minutes").default(0).notNull(),
  permissionWindow: text("permission_window"),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  totalDays: integer("total_days").notNull(),
  subject: text("subject").notNull(),
  letterBody: text("letter_body").notNull(),
  status: text("status")
    .$type<"PENDING" | "APPROVED" | "REJECTED">()
    .default("PENDING")
    .notNull(),
  adminRemarks: text("admin_remarks"),
  reviewedBy: integer("reviewed_by").references(() => users.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 9. Office Holiday Calendar
export const officeHolidays = pgTable("office_holidays", {
  id: serial("id").primaryKey(),
  date: date("date").unique().notNull(),
  title: text("title").notNull(),
  type: text("type").$type<"PUBLIC" | "COMPANY">().default("PUBLIC").notNull(),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 10. Staff WFH Requests -> Admin 1-Click Approval
export const wfhRequests = pgTable("wfh_requests", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  date: date("date").notNull(),
  reason: text("reason").notNull(),
  status: text("status")
    .$type<"PENDING" | "APPROVED" | "REJECTED">()
    .default("PENDING")
    .notNull(),
  adminRemarks: text("admin_remarks"),
  reviewedBy: integer("reviewed_by").references(() => users.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 11. (Personal Vault removed)

// 12. Office Asset Inventory
export const officeAssets = pgTable("office_assets", {
  id: serial("id").primaryKey(),
  assetCode: text("asset_code").unique().notNull(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  serialNumber: text("serial_number"),
  condition: text("condition").default("Good").notNull(),
  status: text("status")
    .$type<"AVAILABLE" | "ASSIGNED" | "MAINTENANCE" | "RETIRED">()
    .default("AVAILABLE")
    .notNull(),
  currentHolderId: integer("current_holder_id").references(() => users.id, {
    onDelete: "set null",
  }),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 13. Office Asset Handover / Return History
export const assetAssignments = pgTable("asset_assignments", {
  id: serial("id").primaryKey(),
  assetId: integer("asset_id")
    .references(() => officeAssets.id, { onDelete: "cascade" })
    .notNull(),
  userId: integer("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  assignedDate: date("assigned_date").notNull(),
  assignedBy: integer("assigned_by").references(() => users.id, {
    onDelete: "set null",
  }),
  conditionAtIssue: text("condition_at_issue").notNull(),
  returnedDate: date("returned_date"),
  conditionAtReturn: text("condition_at_return"),
  remarks: text("remarks"),
});

// 14. 360° Master Admin Activity & Audit Logs
export const auditLogs = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  actorUserId: integer("actor_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  targetUserId: integer("target_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  category: text("category")
    .$type<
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
      | "MAIL"
    >()
    .notNull(),
  severity: text("severity").$type<"INFO" | "WARNING" | "CRITICAL">().default("INFO").notNull(),
  actionTitle: text("action_title").notNull(),
  message: text("message").notNull(),
  ipAddress: text("ip_address"),
  metadata: jsonb("metadata"),
});
