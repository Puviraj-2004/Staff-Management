"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  ChevronDown,
  Kanban,
  List,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useActionLock } from "@/lib/useActionLock";

interface RunningProject {
  id: number;
  code: string;
  name: string;
}

interface TaskItem {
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
  assigner: { id: number; name: string; role: "ADMIN" | "STAFF" } | null;
  project: RunningProject | null;
}

const STATUS_OPTIONS: {
  value: TaskItem["status"];
  label: string;
}[] = [
  { value: "TODO", label: "To Do" },
  { value: "IN_PROGRESS", label: "Doing" },
  { value: "COMPLETED", label: "Done" },
  { value: "BLOCKED", label: "Blocked" },
];

export default function StaffTasksPage() {
  const { runLocked, isLocked } = useActionLock();
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [runningProjects, setRunningProjects] = useState<RunningProject[]>([]);
  const [viewMode, setViewMode] = useState<"LIST" | "KANBAN">("LIST");
  // Strictly closed by default per user requirement
  const [composerOpen, setComposerOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState("");
  const [description, setDescription] = useState("");
  const [timeSpent, setTimeSpent] = useState(30);

  const [taskToDelete, setTaskToDelete] = useState<TaskItem | null>(null);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/tasks", { cache: "no-store" });
      const data = await res.json();
      if (data.tasks) setTasks(data.tasks);
      if (data.runningProjects) setRunningProjects(data.runningProjects);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!title.trim()) return;

    await runLocked("CREATE_TASK", async () => {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_TASK",
          projectId: projectId ? Number(projectId) : null,
          title,
          description,
          status: "IN_PROGRESS",
          timeSpentMinutes: timeSpent,
        }),
      });
      if (res.ok) {
        setTitle("");
        setDescription("");
        setComposerOpen(false);
        await loadTasks();
      }
    });
  }

  async function updateStatus(task: TaskItem, nextStatus: TaskItem["status"]) {
    if (task.status === nextStatus) return;
    await runLocked(`ST_${task.id}`, async () => {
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

  async function updateTimeSpent(task: TaskItem, mins: number) {
    if (mins === task.timeSpentMinutes) return;
    await runLocked(`TM_${task.id}`, async () => {
      await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_TASK",
          id: task.id,
          timeSpentMinutes: mins,
        }),
      });
    });
  }

  async function executeDeleteTask() {
    if (!taskToDelete) return;
    const id = taskToDelete.id;
    await runLocked(`DEL_${id}`, async () => {
      setTasks((prev) => prev.filter((t) => t.id !== id));
      setTaskToDelete(null);
      await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DELETE_TASK", id }),
      });
    });
  }

  const renderTaskCard = (t: TaskItem) => {
    const isAdminAssigned = t.assigner && t.assigner.id !== t.userId;

    return (
      <article
        key={t.id}
        className={`glass-card rounded-2xl p-4 space-y-3 transition-all ${
          t.priority === "URGENT" ? "border-l-4 border-l-[#1b2a80]" : ""
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] px-2 py-0.5 rounded-lg brand-pill-soft font-semibold">
                {t.project?.name || t.category || "General / Internal"}
              </span>

              {t.priority !== "NORMAL" && (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-lg glass-subtle text-[#1b2a80]">
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[#00a6f2]"
                    aria-hidden="true"
                  />
                  {t.priority}
                </span>
              )}

              {isAdminAssigned && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-[#1b2a80] text-white">
                  Assigned by {t.assigner?.name}
                </span>
              )}
            </div>

            <h2
              className={`font-semibold text-sm mt-1.5 ${
                t.status === "COMPLETED"
                  ? "line-through text-slate-400"
                  : "text-slate-900"
              }`}
            >
              {t.title}
            </h2>

            {t.description && (
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">{t.description}</p>
            )}

            {t.deadline && (
              <div className="inline-flex items-center gap-1 text-[11px] font-medium brand-pill-soft px-2 py-0.5 rounded-lg mt-1.5 tabular-nums">
                <Calendar className="w-3 h-3 text-[#0058cc]" />
                Due: {t.deadline}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={isLocked(`DEL_${t.id}`)}
            aria-label={`Delete task ${t.title}`}
            onClick={() => setTaskToDelete(t)}
            className="p-1.5 text-slate-400 hover:text-[#1b2a80] hover:bg-white/80 rounded-xl shrink-0 disabled:opacity-40 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap pt-2.5 border-t border-slate-200/50">
          <div className="inline-flex rounded-xl glass-subtle p-0.5 gap-0.5 flex-wrap">
            {STATUS_OPTIONS.map((opt) => {
              const active = t.status === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={isLocked(`ST_${t.id}`)}
                  onClick={() => updateStatus(t, opt.value)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all duration-150 disabled:opacity-50 ${
                    active
                      ? "brand-btn text-white"
                      : "text-slate-600 hover:text-[#1b2a80]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 text-xs text-slate-500 tabular-nums">
            <input
              aria-label="Minutes spent"
              type="number"
              min={0}
              defaultValue={t.timeSpentMinutes}
              onBlur={(e) => updateTimeSpent(t, Number(e.target.value))}
              className="w-14 rounded-lg border border-slate-200 bg-white/80 px-2 py-1 text-xs text-center text-slate-900 focus:border-[#0058cc] focus:bg-white focus:outline-none"
            />
            <span className="text-[11px]">m</span>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 tracking-tight">
            Tasks & Kanban
          </h1>
          <p className="text-xs text-slate-500">
            Track assigned deliverables or log your own tasks.
          </p>
        </div>

        <div className="inline-flex rounded-xl glass-card p-0.5 gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode("LIST")}
            aria-label="List view"
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-all ${
              viewMode === "LIST" ? "brand-btn text-white" : "text-slate-600 hover:text-[#1b2a80]"
            }`}
          >
            <List className="w-3.5 h-3.5" />
            List
          </button>
          <button
            type="button"
            onClick={() => setViewMode("KANBAN")}
            aria-label="Kanban view"
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-all ${
              viewMode === "KANBAN" ? "brand-btn text-white" : "text-slate-600 hover:text-[#1b2a80]"
            }`}
          >
            <Kanban className="w-3.5 h-3.5" />
            Board
          </button>
        </div>
      </header>

      {/* Smooth Animated Collapsible New Task Composer — Default Closed */}
      <section className="glass-card rounded-2xl overflow-clip">
        <button
          type="button"
          aria-expanded={composerOpen}
          onClick={() => setComposerOpen((o) => !o)}
          className="w-full flex items-center justify-between px-4 py-3.5 text-xs font-semibold text-slate-900 hover:bg-white/50 transition-colors"
        >
          <span className="inline-flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-lg brand-btn flex items-center justify-center">
              <Plus className="w-3.5 h-3.5" />
            </span>
            <span>Create New Task</span>
          </span>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
              composerOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        <div className="collapse-panel" data-open={composerOpen}>
          <div className="collapse-inner border-t border-slate-200/50">
            <form method="post" onSubmit={handleCreate} className="p-4 space-y-3">
              <div className="space-y-1">
                <label htmlFor="tsk-title" className="block text-xs font-semibold text-slate-800">
                  Task Title *
                </label>
                <input
                  id="tsk-title"
                  type="text"
                  required
                  placeholder="What are you working on?"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-sm focus:border-[#0058cc] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="tsk-proj" className="block text-xs font-semibold text-slate-800">
                    Assigned Project ({runningProjects.length})
                  </label>
                  <select
                    id="tsk-proj"
                    value={projectId}
                    onChange={(e) => setProjectId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs bg-white/90 focus:border-[#0058cc] focus:outline-none"
                  >
                    <option value="">General / Internal</option>
                    {runningProjects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="tsk-mins" className="block text-xs font-semibold text-slate-800">
                    Est / Spent (Mins)
                  </label>
                  <input
                    id="tsk-mins"
                    type="number"
                    min={0}
                    value={timeSpent}
                    onChange={(e) => setTimeSpent(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-xs tabular-nums focus:border-[#0058cc] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="tsk-desc" className="block text-xs font-semibold text-slate-800">
                  Notes (Optional)
                </label>
                <textarea
                  id="tsk-desc"
                  rows={2}
                  placeholder="Deliverables or updates..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-xs focus:border-[#0058cc] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={isLocked("CREATE_TASK")}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl brand-btn font-semibold text-xs py-2.5 disabled:opacity-50"
              >
                {isLocked("CREATE_TASK") ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                Add Task
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Tasks Display */}
      {loading ? (
        <div className="flex items-center gap-2 text-xs text-slate-500 py-8 justify-center">
          <Loader2 className="w-4 h-4 animate-spin text-[#0058cc]" />
          Loading tasks...
        </div>
      ) : tasks.length === 0 ? (
        <div className="glass-card rounded-2xl p-8 text-center text-xs text-slate-500">
          No tasks logged yet. Tap &ldquo;Create New Task&rdquo; above to add one.
        </div>
      ) : viewMode === "LIST" ? (
        <div className="space-y-3">{tasks.map(renderTaskCard)}</div>
      ) : (
        <div className="space-y-4">
          {STATUS_OPTIONS.map((col) => {
            const colItems = tasks.filter((t) => t.status === col.value);
            return (
              <section
                key={col.value}
                className="rounded-2xl glass-subtle p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between px-1 text-xs font-semibold text-[#1b2a80]">
                  <span>{col.label}</span>
                  <span className="px-2 py-0.5 rounded-lg bg-white/80 text-[#0058cc] tabular-nums">
                    {colItems.length}
                  </span>
                </div>
                {colItems.length === 0 ? (
                  <p className="text-[11px] text-slate-400 text-center py-3">No items</p>
                ) : (
                  colItems.map(renderTaskCard)
                )}
              </section>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={taskToDelete !== null}
        title="Delete Task?"
        description={`Are you sure you want to delete "${taskToDelete?.title}"?`}
        confirmLabel="Delete Task"
        onConfirm={executeDeleteTask}
        onCancel={() => setTaskToDelete(null)}
      />
    </div>
  );
}
