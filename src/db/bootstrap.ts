import fs from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import { invalidateDbClientCache, resolveDatabaseUrl } from "./index";

const LOCAL_BOOTSTRAP_FILE = path.join(process.cwd(), ".local-db.json");

export function saveLocalDatabaseUrl(databaseUrl: string): boolean {
  try {
    fs.writeFileSync(
      LOCAL_BOOTSTRAP_FILE,
      JSON.stringify({ databaseUrl: databaseUrl.trim(), updatedAt: new Date().toISOString() }, null, 2),
      "utf8"
    );
    invalidateDbClientCache();
    gBoot.__inspireSchemaVerifiedUrlV3 = null;
    return true;
  } catch {
    return false;
  }
}

const gBoot = globalThis as unknown as {
  __inspireSchemaVerifiedUrlV3?: string | null;
  __inspirePendingSchemaPromiseV3?: Promise<void> | null;
};

/**
 * Ensures all tables, v3 columns, and indexes exist — shared on globalThis
 * so it runs at most ONCE across all Next.js route bundles!
 */
export async function ensureSchemaOnce(): Promise<void> {
  const url = resolveDatabaseUrl();
  if (!url) return;
  if (gBoot.__inspireSchemaVerifiedUrlV3 === url) return;
  if (gBoot.__inspirePendingSchemaPromiseV3) return gBoot.__inspirePendingSchemaPromiseV3;

  gBoot.__inspirePendingSchemaPromiseV3 = ensureDatabaseSchema(url)
    .then(() => {
      gBoot.__inspireSchemaVerifiedUrlV3 = url;
    })
    .finally(() => {
      gBoot.__inspirePendingSchemaPromiseV3 = null;
    });

  return gBoot.__inspirePendingSchemaPromiseV3;
}

export async function ensureDatabaseSchema(databaseUrl: string): Promise<void> {
  const sql = neon(databaseUrl);

  await sql`
    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      staff_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      dob DATE,
      email TEXT UNIQUE NOT NULL,
      mobile_number TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'STAFF',
      designation TEXT NOT NULL,
      department TEXT NOT NULL DEFAULT 'General',
      joining_date DATE NOT NULL,
      manager_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      default_wfh BOOLEAN NOT NULL DEFAULT FALSE,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      session_version INTEGER NOT NULL DEFAULT 1,
      reset_otp_hash TEXT,
      reset_otp_expires_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS staff_experiences (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      organization_name TEXT NOT NULL,
      role_title TEXT NOT NULL,
      start_date DATE NOT NULL,
      end_date DATE,
      description TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS attendance_logs (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date DATE NOT NULL,
      mode TEXT NOT NULL DEFAULT 'OFFICE',
      check_in_time TIMESTAMPTZ NOT NULL,
      check_in_ip TEXT NOT NULL,
      check_out_time TIMESTAMPTZ,
      check_out_ip TEXT,
      required_net_minutes INTEGER NOT NULL DEFAULT 420,
      min_checkout_time TEXT NOT NULL DEFAULT '16:30',
      total_break_minutes INTEGER NOT NULL DEFAULT 0,
      net_worked_minutes INTEGER NOT NULL DEFAULT 0,
      has_break_alert BOOLEAN NOT NULL DEFAULT FALSE,
      early_exit_flag BOOLEAN NOT NULL DEFAULT FALSE,
      early_exit_reason TEXT,
      daily_work_summary TEXT,
      regularization_status TEXT NOT NULL DEFAULT 'NONE',
      requested_checkout_time TEXT,
      regularization_reason TEXT,
      regularization_admin_remarks TEXT
    );
  `;

  await sql`ALTER TABLE attendance_logs ADD COLUMN IF NOT EXISTS regularization_status TEXT NOT NULL DEFAULT 'NONE';`;
  await sql`ALTER TABLE attendance_logs ADD COLUMN IF NOT EXISTS requested_checkout_time TEXT;`;
  await sql`ALTER TABLE attendance_logs ADD COLUMN IF NOT EXISTS regularization_reason TEXT;`;
  await sql`ALTER TABLE attendance_logs ADD COLUMN IF NOT EXISTS regularization_admin_remarks TEXT;`;

  await sql`
    CREATE TABLE IF NOT EXISTS break_logs (
      id SERIAL PRIMARY KEY,
      attendance_id INTEGER NOT NULL REFERENCES attendance_logs(id) ON DELETE CASCADE,
      break_type TEXT NOT NULL,
      allowed_minutes INTEGER NOT NULL,
      start_time TIMESTAMPTZ NOT NULL,
      end_time TIMESTAMPTZ,
      actual_minutes INTEGER NOT NULL DEFAULT 0,
      variance_minutes INTEGER NOT NULL DEFAULT 0,
      exceeded_alert BOOLEAN NOT NULL DEFAULT FALSE
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS projects (
      id SERIAL PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      client_name TEXT,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      assigned_staff_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;
  await sql`ALTER TABLE projects ADD COLUMN IF NOT EXISTS assigned_staff_ids JSONB NOT NULL DEFAULT '[]'::jsonb;`;

  await sql`
    CREATE TABLE IF NOT EXISTS tasks (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      assigned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
      date DATE NOT NULL,
      deadline DATE,
      priority TEXT NOT NULL DEFAULT 'NORMAL',
      title TEXT NOT NULL,
      description TEXT,
      category TEXT DEFAULT 'General',
      status TEXT NOT NULL DEFAULT 'TODO',
      time_spent_minutes INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;
  await sql`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS assigned_by INTEGER REFERENCES users(id) ON DELETE SET NULL;`;
  await sql`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL;`;
  await sql`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS deadline DATE;`;
  await sql`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'NORMAL';`;

  await sql`
    CREATE TABLE IF NOT EXISTS leave_requests (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      leave_type TEXT NOT NULL,
      duration_category TEXT NOT NULL DEFAULT 'FULL_DAY',
      permission_minutes INTEGER NOT NULL DEFAULT 0,
      permission_window TEXT,
      start_date DATE NOT NULL,
      end_date DATE NOT NULL,
      total_days INTEGER NOT NULL,
      subject TEXT NOT NULL,
      letter_body TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      admin_remarks TEXT,
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;
  await sql`ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS duration_category TEXT NOT NULL DEFAULT 'FULL_DAY';`;
  await sql`ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS permission_minutes INTEGER NOT NULL DEFAULT 0;`;
  await sql`ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS permission_window TEXT;`;

  await sql`
    CREATE TABLE IF NOT EXISTS office_holidays (
      id SERIAL PRIMARY KEY,
      date DATE UNIQUE NOT NULL,
      title TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'PUBLIC',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS wfh_requests (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date DATE NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      admin_remarks TEXT,
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS office_assets (
      id SERIAL PRIMARY KEY,
      asset_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      serial_number TEXT,
      condition TEXT NOT NULL DEFAULT 'Good',
      status TEXT NOT NULL DEFAULT 'AVAILABLE',
      current_holder_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS asset_assignments (
      id SERIAL PRIMARY KEY,
      asset_id INTEGER NOT NULL REFERENCES office_assets(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      assigned_date DATE NOT NULL,
      assigned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      condition_at_issue TEXT NOT NULL,
      returned_date DATE,
      condition_at_return TEXT,
      remarks TEXT
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id SERIAL PRIMARY KEY,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      target_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      category TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'INFO',
      action_title TEXT NOT NULL,
      message TEXT NOT NULL,
      ip_address TEXT,
      metadata JSONB
    );
  `;

  // Indexes for snappy <50ms lookups
  await sql`CREATE INDEX IF NOT EXISTS idx_att_user_date ON attendance_logs(user_id, date);`;
  await sql`CREATE INDEX IF NOT EXISTS idx_breaks_att ON break_logs(attendance_id);`;
  await sql`CREATE INDEX IF NOT EXISTS idx_tasks_user_date ON tasks(user_id, date);`;
  await sql`CREATE INDEX IF NOT EXISTS idx_wfh_user_date ON wfh_requests(user_id, date);`;
  await sql`CREATE INDEX IF NOT EXISTS idx_leave_user_dates ON leave_requests(user_id, start_date, end_date);`;
  await sql`CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);`;

  gBoot.__inspireSchemaVerifiedUrlV3 = databaseUrl;
}
