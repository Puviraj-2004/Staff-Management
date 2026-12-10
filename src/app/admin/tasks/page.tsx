"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Calendar,
  Check,
  ClipboardList,
  Clock,
  FolderKanban,
  Kanban,
  List,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useActionLock } from "@/lib/useActionLock";

interface StaffSummary {
  id: number;
  name: string;
  staffCode: string;
  designation: string;
}

interface ProjectItem {
  id: number;
  code: string;
  name: string;
  clientName: string | null;
  status: "ACTIVE" | "ON_HOLD" | "COMPLETED";
  assignedStaffIds: number[];
  assignedStaff?: StaffSummary[];
  totalTasks: number;
  completedTasks: number;
  totalMinutes: number;
}

interface AdminTaskRow {
  id: number;
  userId: number;
  assignedBy: number | null;
  projectId: number | null;
  date: string;
  deadline: string | null;
  priority: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  title: string;
  description: string | null;
  category: string | null;
  status: "TODO" | "IN_PROGRESS" | "COMPLETED" | "BLOCKED";
  timeSpentMinutes: number;
  staff: StaffSummary | null;
  assigner: { id: number; name: string; role: "ADMIN" | "STAFF" } | null;
  project: ProjectItem | null;
}

const KANBAN_COLUMNS: {
  key: AdminTaskRow["status"];
  label: string;
}[] = [
  { key: "TODO", label: "To Do" },
  { key: "IN_PROGRESS", label: "In Progress" },
  { key: "COMPLETED", label: "Completed" },
  { key: "BLOCKED", label: "Blocked" },
];

function fmtHours(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

function priorityBadge(p: AdminTaskRow["priority"]) {
  if (p === "URGENT") return "bg-[#1b2a80] text-white";
  if (p === "HIGH") return "bg-[#0058cc] text-white";
  if (p === "LOW") return "bg-slate-200/80 text-slate-600";
  return "brand-pill-soft";
}

export default function AdminProjectsAndKanbanPage() {
  const { runLocked, isLocked } = useActionLock();

  const [tasks, setTasks] = useState<AdminTaskRow[]>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [staffList, setStaffList] = useState<StaffSummary[]>([]);

  const [viewMode, setViewMode] = useState<"KANBAN" | "TABLE">("KANBAN");
  const [filterUserId, setFilterUserId] = useState("ALL");
  const [filterProjectId, setFilterProjectId] = useState("ALL");
  const [filterDate, setFilterDate] = useState("");
  const [loading, setLoading] = useState(true);

  const assignDialogRef = useRef<HTMLDialogElement>(null);
  const projectsDialogRef = useRef<HTMLDialogElement>(null);

  // Assign Task Form
  const [targetUserId, setTargetUserId] = useState("");
  const [assignProjectId, setAssignProjectId] = useState("");
  const [assignTitle, setAssignTitle] = useState("");
  const [assignDesc, setAssignDesc] = useState("");
  const [assignPriority, setAssignPriority] = useState<AdminTaskRow["priority"]>("NORMAL");
  const [assignDeadline, setAssignDeadline] = useState("");

  // Create Running Project Form + Staff Mapping
  const [projName, setProjName] = useState("");
  const [projClient, setProjClient] = useState("");
  const [projAssignedIds, setProjAssignedIds] = useState<number[]>([]);
  const [projError, setProjError] = useState("");

  // Inline Edit Team Mapping for Existing Project
  const [editingTeamProjectId, setEditingTeamProjectId] = useState<number | null>(null);
  const [editingTeamStaffIds, setEditingTeamStaffIds] = useState<number[]>([]);

  // Confirm Deletion States
  const [confirmDeleteTask, setConfirmDeleteTask] = useState<AdminTaskRow | null>(null);
  const [confirmDeleteProject, setConfirmDeleteProject] = useState<ProjectItem | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        all: "1",
        userId: filterUserId,
        projectId: filterProjectId,
      });
      if (filterDate) params.set("date", filterDate);

      const res = await fetch(`/api/tasks?${params.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (data.tasks) setTasks(data.tasks);
      if (data.projects) setProjects(data.projects);
      if (data.staffList) {
        setStaffList(data.staffList);
        setTargetUserId((prev) =>
          prev || (data.staffList[0]?.id ? String(data.staffList[0].id) : "")
        );
      }
    } finally {
      setLoading(false);
    }
  }, [filterUserId, filterProjectId, filterDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function toggleIdInList(list: number[], id: number): number[] {
    return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  }

  async function handleAssignTask(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!assignTitle.trim() || !targetUserId) return;

    await runLocked("ASSIGN_TASK", async () => {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_TASK",
          targetUserId: Number(targetUserId),
          projectId: assignProjectId ? Number(assignProjectId) : null,
          title: assignTitle,
          description: assignDesc,
          priority: assignPriority,
          deadline: assignDeadline || null,
          status: "TODO",
        }),
      });
      if (res.ok) {
        setAssignTitle("");
        setAssignDesc("");
        setAssignDeadline("");
        setAssignPriority("NORMAL");
        assignDialogRef.current?.close();
        await loadData();
      }
    });
  }

  async function moveTaskStatus(task: AdminTaskRow, nextStatus: AdminTaskRow["status"]) {
    if (task.status === nextStatus) return;
    await runLocked(`MOVE_${task.id}`, async () => {
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t))
      );
      await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_TASK",
          id: task.id,
          status: nextStatus,
        }),
      });
    });
  }

  async function executeDeleteTask() {
    if (!confirmDeleteTask) return;
    const id = confirmDeleteTask.id;
    await runLocked(`DEL_TASK_${id}`, async () => {
      setTasks((prev) => prev.filter((t) => t.id !== id));
      setConfirmDeleteTask(null);
      await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DELETE_TASK", id }),
      });
      await loadData();
    });
  }

  async function handleCreateProject(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!projName.trim()) return;
    await runLocked("CREATE_PROJECT", async () => {
      setProjError("");
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_PROJECT",
          name: projName,
          clientName: projClient,
          assignedStaffIds: projAssignedIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setProjError(data.error || "Failed to create project.");
        return;
      }
      setProjName("");
      setProjClient("");
      setProjAssignedIds([]);
      await loadData();
    });
  }

  async function saveProjectTeam(projectId: number) {
    await runLocked(`PRJ_TEAM_${projectId}`, async () => {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_PROJECT",
          id: projectId,
          assignedStaffIds: editingTeamStaffIds,
        }),
      });
      if (res.ok) {
        setEditingTeamProjectId(null);
        await loadData();
      }
    });
  }

  async function toggleProjectStatus(proj: ProjectItem, status: ProjectItem["status"]) {
    await runLocked(`PRJ_ST_${proj.id}`, async () => {
      await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_PROJECT",
          id: proj.id,
          status,
        }),
      });
      await loadData();
    });
  }

  async function executeDeleteProject() {
    if (!confirmDeleteProject) return;
    const id = confirmDeleteProject.id;
    await runLocked(`DEL_PRJ_${id}`, async () => {
      setConfirmDeleteProject(null);
      await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DELETE_PROJECT", id }),
      });
      await loadData();
    });
  }

  const runningProjects = projects.filter((p) => p.status === "ACTIVE");

  return (
    <div className="space-y-6">
      <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1b2a80] flex items-center gap-2 tracking-tight">
            <ClipboardList className="w-6 h-6 text-[#0058cc]" />
            Projects, Staff Mapping &amp; Kanban
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Assign specific staff to projects (only assigned staff see them on mobile), monitor total
            project hours, and manage Kanban tasks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => projectsDialogRef.current?.showModal()}
            className="inline-flex items-center gap-1.5 rounded-xl brand-pill-soft px-3.5 py-2 text-xs font-semibold hover:opacity-90"
          >
            <FolderKanban className="w-4 h-4 text-[#0058cc]" />
            Projects &amp; Staff Mapping ({runningProjects.length})
          </button>

          <button
            type="button"
            onClick={() => assignDialogRef.current?.showModal()}
            className="brand-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
          >
            <UserPlus className="w-4 h-4" />
            Assign Task to Staff
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={loadData}
            className="inline-flex items-center gap-1.5 rounded-xl glass-card px-3.5 py-2 text-xs font-semibold text-[#1b2a80] hover:bg-white/90 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#0058cc] ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </header>

      {/* Project-Wise Hours & Assigned Team Summary */}
      {projects.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#1b2a80]">
              Project Hours &amp; Team Summary
            </h2>
            {filterProjectId !== "ALL" && (
              <button
                type="button"
                onClick={() => setFilterProjectId("ALL")}
                className="text-xs font-semibold text-[#0058cc] hover:underline"
              >
                Show All Projects
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {projects.map((p) => {
              const selected = filterProjectId === String(p.id);
              const assignedCount = p.assignedStaffIds?.length ?? 0;

              return (
                <div
                  key={p.id}
                  onClick={() =>
                    setFilterProjectId(selected ? "ALL" : String(p.id))
                  }
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setFilterProjectId(selected ? "ALL" : String(p.id));
                    }
                  }}
                  className={`rounded-2xl p-4 space-y-2.5 cursor-pointer transition-all ${
                    selected
                      ? "brand-btn text-white"
                      : "glass-card hover:bg-white/85"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span
                        className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md ${
                          selected
                            ? "bg-white/20 text-white"
                            : "brand-pill-soft"
                        }`}
                      >
                        {p.code} • {p.status}
                      </span>
                      <h3
                        className={`font-bold text-sm mt-1.5 truncate ${
                          selected ? "text-white" : "text-slate-900"
                        }`}
                      >
                        {p.name}
                      </h3>
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`text-base font-bold tabular-nums ${
                          selected ? "text-white" : "text-[#1b2a80]"
                        }`}
                      >
                        {fmtHours(p.totalMinutes)}
                      </div>
                      <div
                        className={`text-[10px] ${
                          selected ? "text-white/80" : "text-slate-400"
                        }`}
                      >
                        Logged Hours
                      </div>
                    </div>
                  </div>

                  <div
                    className={`flex items-center justify-between text-[11px] pt-2 border-t ${
                      selected
                        ? "border-white/20 text-white/90"
                        : "border-slate-200/60 text-slate-500"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      {assignedCount} Assigned Staff
                    </span>
                    <span className="tabular-nums font-medium">
                      {p.completedTasks}/{p.totalTasks} Done
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Filters + View Switcher */}
      <div className="glass-card rounded-2xl p-4 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <search className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
          <div className="space-y-1">
            <label htmlFor="flt-staff" className="block text-xs font-semibold text-slate-700">
              Staff Member
            </label>
            <select
              id="flt-staff"
              value={filterUserId}
              onChange={(e) => setFilterUserId(e.target.value)}
              className="w-full rounded-xl border border-slate-200/90 px-3 py-2 text-sm bg-white/85"
            >
              <option value="ALL">All Staff</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.staffCode})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="flt-proj" className="block text-xs font-semibold text-slate-700">
              Running Project
            </label>
            <select
              id="flt-proj"
              value={filterProjectId}
              onChange={(e) => setFilterProjectId(e.target.value)}
              className="w-full rounded-xl border border-slate-200/90 px-3 py-2 text-sm bg-white/85"
            >
              <option value="ALL">All Projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.status})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="flt-date" className="block text-xs font-semibold text-slate-700">
              Created Date
            </label>
            <input
              id="flt-date"
              type="date"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200/90 bg-white/85 px-3 py-2 text-sm"
            />
          </div>
        </search>

        <div className="inline-flex rounded-xl glass-subtle p-1 gap-1 self-start">
          <button
            type="button"
            onClick={() => setViewMode("KANBAN")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              viewMode === "KANBAN" ? "brand-btn text-white" : "text-slate-600"
            }`}
          >
            <Kanban className="w-3.5 h-3.5" />
            Kanban
          </button>
          <button
            type="button"
            onClick={() => setViewMode("TABLE")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              viewMode === "TABLE" ? "brand-btn text-white" : "text-slate-600"
            }`}
          >
            <List className="w-3.5 h-3.5" />
            Table
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 p-8 text-sm text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-[#0058cc]" />
          Loading tasks &amp; Kanban board...
        </div>
      ) : viewMode === "KANBAN" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {KANBAN_COLUMNS.map((col) => {
            const colTasks = tasks.filter((t) => t.status === col.key);
            return (
              <section
                key={col.key}
                className="glass-subtle rounded-2xl p-3 space-y-3 min-h-64"
              >
                <div className="flex items-center justify-between px-3 py-2 rounded-xl glass-card text-xs font-bold text-[#1b2a80]">
                  <span>{col.label}</span>
                  <span className="brand-pill-soft px-2 py-0.5 rounded-full tabular-nums">
                    {colTasks.length}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {colTasks.length === 0 ? (
                    <p className="text-center text-xs text-slate-400 py-6">No tasks</p>
                  ) : (
                    colTasks.map((t) => {
                      const assignedByAdmin =
                        t.assigner && t.assigner.id !== t.userId;

                      return (
                        <article
                          key={t.id}
                          className="glass-card rounded-2xl p-3.5 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${priorityBadge(
                                  t.priority
                                )}`}
                              >
                                {t.priority}
                              </span>
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-white/80 text-slate-700 border border-slate-200/70">
                                {t.project?.name || t.category || "General"}
                              </span>
                            </div>

                            <button
                              type="button"
                              aria-label={`Delete task ${t.title}`}
                              onClick={() => setConfirmDeleteTask(t)}
                              className="text-slate-400 hover:text-[#1b2a80] p-0.5"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <h3 className="font-bold text-sm text-slate-900 leading-snug">
                            {t.title}
                          </h3>

                          {t.description && (
                            <p className="text-xs text-slate-500 line-clamp-3">{t.description}</p>
                          )}

                          <div className="text-[11px] text-slate-600 space-y-1 pt-1.5 border-t border-slate-200/60">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-slate-800">
                                {t.staff?.name || `Staff #${t.userId}`}
                              </span>
                              <span className="inline-flex items-center gap-1 text-[#0058cc] font-semibold tabular-nums">
                                <Clock className="w-3 h-3" />
                                {t.timeSpentMinutes}m
                              </span>
                            </div>

                            {assignedByAdmin && (
                              <div className="text-[#0058cc] font-medium">
                                Assigned by {t.assigner?.name}
                              </div>
                            )}

                            {t.deadline && (
                              <div className="inline-flex items-center gap-1 brand-pill-soft px-2 py-0.5 rounded-md font-semibold">
                                <Calendar className="w-3 h-3" />
                                Due: {t.deadline}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-1 pt-1">
                            {KANBAN_COLUMNS.filter((c) => c.key !== t.status).map((dest) => (
                              <button
                                key={dest.key}
                                type="button"
                                disabled={isLocked(`MOVE_${t.id}`)}
                                onClick={() => moveTaskStatus(t, dest.key)}
                                className="text-[10px] font-semibold px-2 py-1 rounded-lg glass-subtle text-[#1b2a80] hover:bg-white/90 disabled:opacity-40"
                              >
                                → {dest.label}
                              </button>
                            ))}
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label="Staff tasks table"
          className="table-region glass-card rounded-2xl"
        >
          <table className="w-full text-left border-collapse text-sm">
            <thead className="sticky top-0 z-10 bg-white/85 backdrop-blur-md border-b border-slate-200/80 text-slate-600 text-xs uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4 font-bold">Staff</th>
                <th className="py-3 px-4 font-bold">Project</th>
                <th className="py-3 px-4 font-bold">Task &amp; Priority</th>
                <th className="py-3 px-4 font-bold">Hours</th>
                <th className="py-3 px-4 font-bold">Deadline</th>
                <th className="py-3 px-4 font-bold">Status</th>
                <th className="py-3 px-4 font-bold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60">
              {tasks.map((t) => (
                <tr key={t.id} className="hover:bg-white/60">
                  <td className="py-3 px-4 whitespace-nowrap text-xs">
                    <div className="font-bold text-slate-900">{t.staff?.name}</div>
                    <div className="text-slate-500 font-mono">{t.staff?.staffCode}</div>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-xs font-semibold text-[#1b2a80]">
                    {t.project?.name || t.category || "General"}
                  </td>
                  <td className="py-3 px-4 min-w-64">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${priorityBadge(
                          t.priority
                        )}`}
                      >
                        {t.priority}
                      </span>
                      <span className="font-bold text-slate-900">{t.title}</span>
                    </div>
                    {t.description && (
                      <div className="text-xs text-slate-500 mt-0.5">{t.description}</div>
                    )}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-xs font-semibold text-[#0058cc] tabular-nums">
                    {t.timeSpentMinutes}m
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-xs font-mono text-slate-600">
                    {t.deadline || "—"}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-xs font-bold text-[#1b2a80]">
                    {t.status}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      aria-label={`Delete ${t.title}`}
                      onClick={() => setConfirmDeleteTask(t)}
                      className="p-1.5 text-slate-400 hover:text-[#1b2a80]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal 1: Assign Task to Staff */}
      <dialog
        ref={assignDialogRef}
        aria-labelledby="assign-task-title"
        className="w-full max-w-lg rounded-3xl border border-white/90 p-0 shadow-2xl"
      >
        <div className="p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200/70 pb-3">
            <h2 id="assign-task-title" className="text-lg font-bold text-[#1b2a80]">
              Assign Task to Staff
            </h2>
            <button
              type="button"
              aria-label="Close modal"
              onClick={() => assignDialogRef.current?.close()}
              className="p-1 text-slate-400 hover:text-[#1b2a80]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form method="post" onSubmit={handleAssignTask} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="as-staff" className="block text-xs font-semibold text-slate-700">
                  Assign To Staff *
                </label>
                <select
                  id="as-staff"
                  required
                  value={targetUserId}
                  onChange={(e) => setTargetUserId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
                >
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.staffCode})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="as-proj" className="block text-xs font-semibold text-slate-700">
                  Running Project
                </label>
                <select
                  id="as-proj"
                  value={assignProjectId}
                  onChange={(e) => setAssignProjectId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
                >
                  <option value="">General / Internal</option>
                  {runningProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="as-title" className="block text-xs font-semibold text-slate-700">
                Task Title *
              </label>
              <input
                id="as-title"
                type="text"
                required
                placeholder="e.g. Complete Q4 client GST reconciliation"
                value={assignTitle}
                onChange={(e) => setAssignTitle(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="as-prio" className="block text-xs font-semibold text-slate-700">
                  Priority Level
                </label>
                <select
                  id="as-prio"
                  value={assignPriority}
                  onChange={(e) =>
                    setAssignPriority(e.target.value as AdminTaskRow["priority"])
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
                >
                  <option value="LOW">Low</option>
                  <option value="NORMAL">Normal</option>
                  <option value="HIGH">High</option>
                  <option value="URGENT">Urgent</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="as-due" className="block text-xs font-semibold text-slate-700">
                  Deadline Date
                </label>
                <input
                  id="as-due"
                  type="date"
                  value={assignDeadline}
                  onChange={(e) => setAssignDeadline(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="as-desc" className="block text-xs font-semibold text-slate-700">
                Instructions / Details
              </label>
              <textarea
                id="as-desc"
                rows={3}
                placeholder="Provide clear deliverables or checklist..."
                value={assignDesc}
                onChange={(e) => setAssignDesc(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200/70">
              <button
                type="button"
                onClick={() => assignDialogRef.current?.close()}
                className="rounded-xl glass-subtle px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isLocked("ASSIGN_TASK")}
                className="brand-btn rounded-xl px-5 py-2 text-xs font-semibold disabled:opacity-50"
              >
                {isLocked("ASSIGN_TASK") ? "Assigning..." : "Assign Task"}
              </button>
            </div>
          </form>
        </div>
      </dialog>

      {/* Modal 2: Running Projects & Staff Mapping Manager */}
      <dialog
        ref={projectsDialogRef}
        aria-labelledby="running-projects-title"
        className="w-full max-w-2xl rounded-3xl border border-white/90 p-0 shadow-2xl"
      >
        <div className="p-6 space-y-5 max-h-[85vh] overflow-y-auto">
          <div className="flex items-center justify-between border-b border-slate-200/70 pb-3">
            <div>
              <h2 id="running-projects-title" className="text-lg font-bold text-[#1b2a80]">
                Projects &amp; Staff Mapping
              </h2>
              <p className="text-xs text-slate-500">
                Assign specific staff to each project — staff will only see projects assigned to
                them when creating tasks on mobile.
              </p>
            </div>
            <button
              type="button"
              aria-label="Close modal"
              onClick={() => projectsDialogRef.current?.close()}
              className="p-1 text-slate-400 hover:text-[#1b2a80]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Create New Project with Staff Selection */}
          <form
            method="post"
            onSubmit={handleCreateProject}
            className="glass-subtle p-4 rounded-2xl space-y-3"
          >
            <div className="text-xs font-bold uppercase tracking-wider text-[#1b2a80]">
              Create New Running Project
            </div>

            {projError && (
              <div
                role="alert"
                className="rounded-xl bg-white/90 border-l-4 border-l-[#1b2a80] px-3 py-2 text-xs font-medium text-[#1b2a80]"
              >
                {projError}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                aria-label="Project Name"
                type="text"
                required
                placeholder="Project Name (e.g. GST Audit 2026)"
                value={projName}
                onChange={(e) => setProjName(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm flex-1"
              />
              <input
                aria-label="Client Name"
                type="text"
                placeholder="Client (Optional)"
                value={projClient}
                onChange={(e) => setProjClient(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm sm:w-48"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">
                  Assign Staff Members ({projAssignedIds.length} selected)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setProjAssignedIds(staffList.map((s) => s.id))}
                    className="text-[11px] font-semibold text-[#0058cc] hover:underline"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setProjAssignedIds([])}
                    className="text-[11px] font-semibold text-slate-500 hover:underline"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-1">
                {staffList.map((s) => {
                  const checked = projAssignedIds.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() =>
                        setProjAssignedIds((prev) => toggleIdInList(prev, s.id))
                      }
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                        checked
                          ? "brand-btn text-white"
                          : "bg-white border border-slate-200 text-slate-700 hover:border-[#0058cc]"
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" />}
                      <span>{s.name}</span>
                      <span className="opacity-70 font-mono text-[10px]">{s.staffCode}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isLocked("CREATE_PROJECT")}
                className="brand-btn inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                Create Project &amp; Assign Team
              </button>
            </div>
          </form>

          {/* Existing Projects List with Inline Staff Assignment Editor */}
          <div className="space-y-2.5">
            {projects.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-4">
                No running projects added yet.
              </p>
            ) : (
              projects.map((p) => {
                const isEditingTeam = editingTeamProjectId === p.id;
                const assignedNames =
                  p.assignedStaff && p.assignedStaff.length > 0
                    ? p.assignedStaff.map((u) => u.name).join(", ")
                    : "No staff assigned yet";

                return (
                  <div
                    key={p.id}
                    className="rounded-2xl border border-slate-200/90 bg-white/85 p-3.5 text-xs space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900 text-sm">
                          {p.name}{" "}
                          <span className="font-mono text-xs font-normal text-slate-500">
                            ({p.code})
                          </span>
                        </div>
                        <div className="text-slate-500 mt-0.5">
                          {p.clientName ? `Client: ${p.clientName} • ` : ""}
                          Total Logged: <strong className="text-[#1b2a80]">{fmtHours(p.totalMinutes)}</strong>
                        </div>
                        <div className="text-[11px] text-[#0058cc] font-medium mt-1">
                          Team ({p.assignedStaffIds?.length ?? 0}): {assignedNames}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-start sm:self-center">
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditingTeam) {
                              setEditingTeamProjectId(null);
                            } else {
                              setEditingTeamProjectId(p.id);
                              setEditingTeamStaffIds(p.assignedStaffIds ?? []);
                            }
                          }}
                          className="brand-pill-soft px-2.5 py-1.5 rounded-xl text-xs font-semibold"
                        >
                          <Users className="w-3.5 h-3.5 inline mr-1" />
                          {isEditingTeam ? "Close" : "Assign Staff"}
                        </button>

                        <select
                          aria-label={`Status for ${p.name}`}
                          value={p.status}
                          onChange={(e) =>
                            toggleProjectStatus(p, e.target.value as ProjectItem["status"])
                          }
                          className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs bg-white font-semibold text-[#1b2a80]"
                        >
                          <option value="ACTIVE">ACTIVE</option>
                          <option value="ON_HOLD">ON HOLD</option>
                          <option value="COMPLETED">COMPLETED</option>
                        </select>

                        <button
                          type="button"
                          aria-label={`Delete project ${p.name}`}
                          onClick={() => setConfirmDeleteProject(p)}
                          className="p-1.5 text-slate-400 hover:text-[#1b2a80]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {isEditingTeam && (
                      <div className="pt-2.5 border-t border-slate-200/70 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-700">
                            Select Staff Assigned to {p.name}:
                          </span>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setEditingTeamStaffIds(staffList.map((s) => s.id))
                              }
                              className="text-[11px] font-semibold text-[#0058cc]"
                            >
                              Select All
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingTeamStaffIds([])}
                              className="text-[11px] font-semibold text-slate-500"
                            >
                              Clear
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {staffList.map((s) => {
                            const checked = editingTeamStaffIds.includes(s.id);
                            return (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() =>
                                  setEditingTeamStaffIds((prev) =>
                                    toggleIdInList(prev, s.id)
                                  )
                                }
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold ${
                                  checked
                                    ? "brand-btn text-white"
                                    : "bg-slate-100 text-slate-700"
                                }`}
                              >
                                {checked && <Check className="w-3 h-3" />}
                                <span>{s.name}</span>
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="button"
                            disabled={isLocked(`PRJ_TEAM_${p.id}`)}
                            onClick={() => saveProjectTeam(p.id)}
                            className="brand-btn rounded-xl px-4 py-1.5 text-xs font-semibold"
                          >
                            Save Assigned Staff
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </dialog>

      <ConfirmDialog
        open={confirmDeleteTask !== null}
        title="Delete Task?"
        description={`Are you sure you want to delete "${confirmDeleteTask?.title}"? This action cannot be undone.`}
        confirmLabel="Yes, Delete Task"
        onConfirm={executeDeleteTask}
        onCancel={() => setConfirmDeleteTask(null)}
      />

      <ConfirmDialog
        open={confirmDeleteProject !== null}
        title="Delete Running Project?"
        description={`Remove project "${confirmDeleteProject?.name}"? Existing tasks under this project will keep their history safely.`}
        confirmLabel="Yes, Remove Project"
        onConfirm={executeDeleteProject}
        onCancel={() => setConfirmDeleteProject(null)}
      />
    </div>
  );
}
