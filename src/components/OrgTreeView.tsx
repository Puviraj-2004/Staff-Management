"use client";

import { Award, Briefcase, Building2, Trash2 } from "lucide-react";

export interface OrgNodeUser {
  id: number;
  staffCode: string;
  name: string;
  designation: string;
  department: string;
  managerId: number | null;
}

export interface ExperienceItem {
  id: number;
  userId: number;
  type: "INTERNAL_ROLE" | "PAST_COMPANY";
  organizationName: string;
  roleTitle: string;
  startDate: string;
  endDate: string | null;
  description: string | null;
}

export function OrgTreeView({
  nodes,
  highlightUserId,
}: {
  nodes: OrgNodeUser[];
  highlightUserId?: number;
}) {
  const nodeIds = new Set(nodes.map((n) => n.id));
  const roots = nodes.filter((n) => !n.managerId || !nodeIds.has(n.managerId));

  const renderBranch = (node: OrgNodeUser, depth: number) => {
    const children = nodes.filter((n) => n.managerId === node.id);
    const isMe = node.id === highlightUserId;

    return (
      <div key={node.id} className="space-y-2">
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-sm transition-all ${
            isMe ? "brand-btn text-white" : "glass-subtle text-slate-900"
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold">{node.name}</span>
              <span
                className={`text-[11px] font-mono px-1.5 py-0.5 rounded ${
                  isMe ? "bg-white/20 text-white" : "brand-pill-soft"
                }`}
              >
                {node.staffCode}
              </span>
              {isMe && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white text-[#1b2a80]">
                  You
                </span>
              )}
            </div>
            <p className={`text-xs mt-0.5 ${isMe ? "text-white/85" : "text-slate-500"}`}>
              {node.designation}
            </p>
          </div>
          {depth === 0 && !isMe && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md brand-pill-soft shrink-0">
              Lead
            </span>
          )}
        </div>

        {children.length > 0 && (
          <div className="pl-4 ml-3 border-l border-[#0058cc]/25 space-y-2">
            {children.map((child) => renderBranch(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  if (nodes.length === 0) {
    return <p className="text-xs text-slate-500">No active staff in organization tree yet.</p>;
  }

  return <div className="space-y-2.5">{roots.map((r) => renderBranch(r, 0))}</div>;
}

export function ExperienceTimeline({
  experiences,
  canDelete,
  onDelete,
}: {
  experiences: ExperienceItem[];
  canDelete?: boolean;
  onDelete?: (id: number) => void;
}) {
  if (experiences.length === 0) {
    return (
      <p className="text-xs text-slate-500 italic">
        No experience or career progression lines recorded yet.
      </p>
    );
  }

  return (
    <ol className="relative border-l border-[#0058cc]/25 ml-3 space-y-4 py-1">
      {experiences.map((exp) => {
        const isInternal = exp.type === "INTERNAL_ROLE";
        return (
          <li key={exp.id} className="ml-5">
            <span
              aria-hidden="true"
              className={`absolute -left-2.5 flex h-5 w-5 items-center justify-center rounded-full ring-4 ring-white/80 ${
                isInternal
                  ? "bg-[#0058cc] text-white"
                  : "bg-slate-300 text-slate-700"
              }`}
            >
              {isInternal ? <Award className="w-3 h-3" /> : <Briefcase className="w-3 h-3" />}
            </span>

            <div className="rounded-2xl glass-subtle p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm text-slate-900">{exp.roleTitle}</span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md brand-pill-soft">
                      {isInternal ? "In-Office" : "Prior Company"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-1 tabular-nums">
                    <Building2 className="w-3.5 h-3.5 text-slate-400" />
                    <span>{exp.organizationName}</span>
                    <span>•</span>
                    <span>
                      {exp.startDate} → {exp.endDate || "Present"}
                    </span>
                  </div>
                </div>

                {canDelete && onDelete && (
                  <button
                    type="button"
                    onClick={() => onDelete(exp.id)}
                    aria-label={`Remove ${exp.roleTitle} entry`}
                    className="p-1.5 rounded-xl text-slate-400 hover:text-[#1b2a80] hover:bg-white/80 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              {exp.description && (
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">{exp.description}</p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
